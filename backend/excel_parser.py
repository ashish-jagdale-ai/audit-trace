"""Deterministic Excel workbook parser and cross-footing auditor.

Uses openpyxl (reading both formulas and cached values) and pandas to build a
complete cell-coordinate index (`SheetName!CellRef -> value/formula`), evaluate
standard Excel formulas deterministically when cached values are absent, format
prompt-ready coordinate tables for Gemini, and execute a programmatic
Cross-Footing Audit over every subtotal and total row in the workbook.
"""

from __future__ import annotations

import ast
import operator
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple, Union

import openpyxl
import pandas as pd
from openpyxl.utils import column_index_from_string, get_column_letter

from backend import config
from backend.logger import log_function_call
from backend.schemas import ExcelCitation

_CELL_REF_RE = re.compile(
    r"(?:(?:'([^']+)'|([A-Za-z0-9_]+))!)?\$?([A-Z]{1,3})\$?(\d+)"
)
_RANGE_FUNC_RE = re.compile(
    r"\b(SUM|AVERAGE|MIN|MAX)\s*\(([^()]*)\)", flags=re.IGNORECASE
)
_SINGLE_ARG_FUNC_RE = re.compile(
    r"\b(ABS)\s*\(([^()]*)\)", flags=re.IGNORECASE
)
_TOTAL_LABEL_RE = re.compile(r"^\s*(sub[\s-]?total|total)\b", flags=re.IGNORECASE)
_SUM_SIMPLE_RANGE_RE = re.compile(
    r"^=\s*SUM\s*\(\s*\$?([A-Z]{1,3})\$?(\d+)\s*:\s*\$?([A-Z]{1,3})\$?(\d+)\s*\)\s*$",
    flags=re.IGNORECASE,
)

_BINARY_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
}
_UNARY_OPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}


@dataclass
class CellRecord:
    """Metadata and resolved value for a single Excel cell."""

    sheet: str
    cell: str
    coordinate: str
    row: int
    col: int
    value: Any
    formula: Optional[str]
    row_label: str
    col_header: str


@dataclass
class CrossFootingFinding:
    """Structured record of a single Excel subtotal/total cross-footing discrepancy."""

    sheet: str
    total_cell: str
    coordinate: str
    row_label: str
    col_header: str
    reported_value: float
    expected_value: float
    variance: float
    formula: Optional[str]
    summed_range: str
    expected_range: str
    omitted_cells: List[str] = field(default_factory=list)
    reason: str = ""


@dataclass
class CrossFootingAuditResult:
    """Complete deterministic output of the Excel Cross-Footing Audit."""

    passed: bool
    checked_totals: int
    discrepancies: List[CrossFootingFinding]
    python_code: str
    python_stdout: str
    excel_citations: List[ExcelCitation]


@dataclass
class ParsedWorkbook:
    """Complete parsed representation of an uploaded `.xlsx` workbook."""

    filename: str
    sheet_names: List[str]
    cell_index: Dict[str, CellRecord]
    tables: Dict[str, List[Dict[str, Any]]]
    cross_footing: CrossFootingAuditResult
    prompt_context: str


def _safe_eval_arithmetic(expr: str) -> float:
    """Safely evaluate a basic arithmetic expression via Python's AST module."""
    tree = ast.parse(expr.strip(), mode="eval")

    def _eval_node(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return _eval_node(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPS:
            left = _eval_node(node.left)
            right = _eval_node(node.right)
            if isinstance(node.op, ast.Div) and right == 0:
                return 0.0
            return float(_BINARY_OPS[type(node.op)](left, right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
            return float(_UNARY_OPS[type(node.op)](_eval_node(node.operand)))
        raise ValueError(f"Unsupported AST expression node: {type(node).__name__}")

    return _eval_node(tree)


def _is_number(val: Any) -> bool:
    """Return True for ints/floats excluding booleans."""
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def _format_num(val: Any) -> str:
    """Format numeric values cleanly while leaving strings untouched."""
    if val is None:
        return ""
    if _is_number(val):
        num = float(val)
        if abs(num - round(num)) < 1e-9:
            return f"{int(round(num)):,}"
        return f"{num:,.2f}"
    return str(val).strip()


def _expand_range_values(
    range_token: str,
    default_sheet: str,
    resolve_cell: Any,
) -> List[float]:
    """Expand an Excel cell or range token (e.g., `C5:C10` or `PnL!C5:C6`) into floats."""
    token = range_token.strip()
    if ":" in token:
        left_part, right_part = token.split(":", 1)
        m_left = _CELL_REF_RE.fullmatch(left_part.strip())
        m_right = _CELL_REF_RE.fullmatch(right_part.strip())
        if not m_left or not m_right:
            return []
        target_sheet = m_left.group(1) or m_left.group(2) or default_sheet
        c1 = column_index_from_string(m_left.group(3))
        r1 = int(m_left.group(4))
        c2 = column_index_from_string(m_right.group(3))
        r2 = int(m_right.group(4))
        values: List[float] = []
        for r in range(min(r1, r2), max(r1, r2) + 1):
            for c in range(min(c1, c2), max(c1, c2) + 1):
                val = resolve_cell(target_sheet, r, c)
                if _is_number(val):
                    values.append(float(val))
        return values

    m_single = _CELL_REF_RE.fullmatch(token)
    if m_single:
        target_sheet = m_single.group(1) or m_single.group(2) or default_sheet
        c = column_index_from_string(m_single.group(3))
        r = int(m_single.group(4))
        val = resolve_cell(target_sheet, r, c)
        return [float(val)] if _is_number(val) else []

    try:
        return [float(token)]
    except ValueError:
        return []


def _evaluate_excel_formula(
    formula: str,
    default_sheet: str,
    sheets_raw: Dict[str, Any],
    sheets_cached: Dict[str, Any],
    memo: Dict[Tuple[str, int, int], Any],
    visiting: Set[Tuple[str, int, int]],
) -> Optional[float]:
    """Deterministically evaluate standard Excel formulas when cached values are missing.

    Supports SUM, AVERAGE, MIN, MAX, ABS, cross-sheet cell references, and
    basic arithmetic expressions without using unsafe `eval()`.
    """
    if not isinstance(formula, str) or not formula.startswith("="):
        return None

    expr = formula[1:].strip()

    def _resolve_cell(sheet_name: str, row: int, col: int) -> Any:
        key = (sheet_name, row, col)
        if key in memo:
            return memo[key]
        if sheet_name not in sheets_raw or key in visiting:
            return None
        cached_val = sheets_cached[sheet_name].cell(row=row, column=col).value
        raw_val = sheets_raw[sheet_name].cell(row=row, column=col).value
        if _is_number(cached_val):
            memo[key] = float(cached_val)
            return memo[key]
        if _is_number(raw_val):
            memo[key] = float(raw_val)
            return memo[key]
        if isinstance(raw_val, str) and raw_val.startswith("="):
            visiting.add(key)
            try:
                computed = _evaluate_excel_formula(
                    raw_val, sheet_name, sheets_raw, sheets_cached, memo, visiting
                )
            finally:
                visiting.discard(key)
            memo[key] = computed
            return computed
        memo[key] = raw_val
        return raw_val

    def _replace_range_func(match: re.Match[str]) -> str:
        func_name = match.group(1).upper()
        args_str = match.group(2)
        nums: List[float] = []
        for arg in args_str.split(","):
            arg = arg.strip()
            if not arg:
                continue
            nums.extend(_expand_range_values(arg, default_sheet, _resolve_cell))
        if not nums:
            return "0.0"
        if func_name == "SUM":
            return repr(sum(nums))
        if func_name == "AVERAGE":
            return repr(sum(nums) / len(nums))
        if func_name == "MIN":
            return repr(min(nums))
        if func_name == "MAX":
            return repr(max(nums))
        return "0.0"

    def _replace_abs(match: re.Match[str]) -> str:
        inner = match.group(2).strip()
        resolved = _substitute_refs(inner)
        try:
            return repr(abs(_safe_eval_arithmetic(resolved)))
        except Exception:
            return "0.0"

    def _substitute_refs(text: str) -> str:
        def _sub(match: re.Match[str]) -> str:
            target_sheet = match.group(1) or match.group(2) or default_sheet
            col_idx = column_index_from_string(match.group(3))
            row_idx = int(match.group(4))
            val = _resolve_cell(target_sheet, row_idx, col_idx)
            if _is_number(val):
                return f"({float(val)!r})"
            return "0.0"

        return _CELL_REF_RE.sub(_sub, text)

    # Iteratively collapse nested aggregate functions
    for _ in range(6):
        updated = _RANGE_FUNC_RE.sub(_replace_range_func, expr)
        updated = _SINGLE_ARG_FUNC_RE.sub(_replace_abs, updated)
        if updated == expr:
            break
        expr = updated

    expr = _substitute_refs(expr)
    try:
        return round(_safe_eval_arithmetic(expr), 6)
    except Exception:
        return None


def _find_header_row(ws: Any) -> int:
    """Identify the most likely column header row (containing 2+ text cells)."""
    max_scan = min(ws.max_row or 1, 8)
    for r in range(1, max_scan + 1):
        non_empty = [
            ws.cell(row=r, column=c).value
            for c in range(1, (ws.max_column or 1) + 1)
            if ws.cell(row=r, column=c).value not in (None, "")
        ]
        str_count = sum(
            1 for v in non_empty if isinstance(v, str) and not v.startswith("=")
        )
        if str_count >= 2:
            return r
    return 1


def _detect_row_label(ws: Any, row: int, label_col: int = 1) -> str:
    """Return the descriptive line-item label for a given row."""
    val = ws.cell(row=row, column=label_col).value
    if isinstance(val, str) and val.strip():
        return val.strip()
    for c in range(1, min((ws.max_column or 1) + 1, 4)):
        alt = ws.cell(row=row, column=c).value
        if isinstance(alt, str) and alt.strip() and not alt.startswith("="):
            return alt.strip()
    return f"Row {row}"


def run_deterministic_cross_footing(
    cell_index: Dict[str, CellRecord],
    sheet_names: Sequence[str],
) -> CrossFootingAuditResult:
    """Programmatically verify Excel subtotal and total rows against line items.

    Checks:
    1. Every vertical `=SUM(colStart:colEnd)` formula against the exact sum of
       cells inside the formula range AND any contiguous numeric line-item rows
       accidentally left between `end_row` and the subtotal row itself.
    2. Plain numeric `Total ...` / `Subtotal ...` rows against the contiguous
       numeric block immediately above them (stopping at blank rows, section
       headers, or prior total rows).
    """
    tolerance = float(config.FORENSIC_THRESHOLDS["cross_footing_audit"]["tolerance"])
    checked_totals = 0
    discrepancies: List[CrossFootingFinding] = []
    citations: List[ExcelCitation] = []
    stdout_lines: List[str] = [
        f"Cross-Footing Audit tolerance: ±{tolerance:.2f}",
        "Scanning sheets for =SUM(...) formulas and Total/Subtotal rows...",
    ]

    # Organize records per sheet for quick coordinate lookup
    by_sheet: Dict[str, Dict[Tuple[int, int], CellRecord]] = {s: {} for s in sheet_names}
    max_dims: Dict[str, Tuple[int, int]] = {s: (0, 0) for s in sheet_names}
    for rec in cell_index.values():
        by_sheet.setdefault(rec.sheet, {})[(rec.row, rec.col)] = rec
        mr, mc = max_dims.get(rec.sheet, (0, 0))
        max_dims[rec.sheet] = (max(mr, rec.row), max(mc, rec.col))

    def _is_section_boundary(rec: Optional[CellRecord]) -> bool:
        if rec is None or rec.value in (None, ""):
            return True
        if not _is_number(rec.value):
            return True
        if rec.formula and _SUM_SIMPLE_RANGE_RE.fullmatch(rec.formula.strip()):
            return True
        if _TOTAL_LABEL_RE.match(rec.row_label):
            return True
        return False

    for sheet in sheet_names:
        grid = by_sheet.get(sheet, {})
        max_row, max_col = max_dims.get(sheet, (0, 0))
        for r in range(1, max_row + 1):
            for c in range(2, max_col + 1):
                rec = grid.get((r, c))
                if rec is None or not _is_number(rec.value):
                    continue

                reported = float(rec.value)
                formula = rec.formula.strip() if rec.formula else None

                # Case 1: Vertical =SUM(ColStart:ColEnd) formula
                if formula:
                    m_sum = _SUM_SIMPLE_RANGE_RE.fullmatch(formula)
                    if not m_sum:
                        continue
                    c_start = column_index_from_string(m_sum.group(1))
                    r_start = int(m_sum.group(2))
                    c_end = column_index_from_string(m_sum.group(3))
                    r_end = int(m_sum.group(4))
                    if c_start != c_end or c_start != c or r_end >= r:
                        continue

                    checked_totals += 1
                    col_letter = get_column_letter(c)
                    formula_vals: List[float] = []
                    for rr in range(min(r_start, r_end), max(r_start, r_end) + 1):
                        item = grid.get((rr, c))
                        if item and _is_number(item.value):
                            formula_vals.append(float(item.value))
                    formula_sum = round(sum(formula_vals), 4)

                    # Detect contiguous numeric line items omitted between r_end and r
                    omitted_cells: List[str] = []
                    omitted_vals: List[float] = []
                    expected_end_row = max(r_start, r_end)
                    for rr in range(max(r_start, r_end) + 1, r):
                        cand = grid.get((rr, c))
                        if _is_section_boundary(cand):
                            break
                        if cand and _is_number(cand.value):
                            omitted_cells.append(cand.coordinate)
                            omitted_vals.append(float(cand.value))
                            expected_end_row = rr

                    expected_sum = round(formula_sum + sum(omitted_vals), 4)
                    variance = round(reported - expected_sum, 4)
                    summed_range = f"{sheet}!{col_letter}{min(r_start, r_end)}:{col_letter}{max(r_start, r_end)}"
                    expected_range = f"{sheet}!{col_letter}{min(r_start, r_end)}:{col_letter}{expected_end_row}"

                    if abs(variance) > tolerance:
                        reason = (
                            f"Formula {formula} omits contiguous line item(s) "
                            f"{', '.join(omitted_cells)}."
                            if omitted_cells
                            else f"Reported cell value ({reported:.2f}) does not equal "
                            f"re-computed sum ({expected_sum:.2f}) of {summed_range}."
                        )
                        discrepancies.append(
                            CrossFootingFinding(
                                sheet=sheet,
                                total_cell=rec.cell,
                                coordinate=rec.coordinate,
                                row_label=rec.row_label,
                                col_header=rec.col_header,
                                reported_value=round(reported, 2),
                                expected_value=round(expected_sum, 2),
                                variance=round(variance, 2),
                                formula=formula,
                                summed_range=summed_range,
                                expected_range=expected_range,
                                omitted_cells=omitted_cells,
                                reason=reason,
                            )
                        )
                        citations.append(
                            ExcelCitation(
                                sheet=sheet,
                                cell=rec.cell,
                                coordinate=rec.coordinate,
                                label=f"{rec.row_label} ({rec.col_header})",
                                value=_format_num(reported),
                                formula=formula,
                            )
                        )
                        for omitted_coord in omitted_cells:
                            o_rec = cell_index.get(omitted_coord)
                            if o_rec:
                                citations.append(
                                    ExcelCitation(
                                        sheet=o_rec.sheet,
                                        cell=o_rec.cell,
                                        coordinate=o_rec.coordinate,
                                        label=f"{o_rec.row_label} ({o_rec.col_header}) [OMITTED]",
                                        value=_format_num(o_rec.value),
                                        formula=o_rec.formula,
                                    )
                                )
                        stdout_lines.append(
                            f"[RED_FLAG] {rec.coordinate} ({rec.row_label} | {rec.col_header}): "
                            f"reported={reported:.2f}, expected={expected_sum:.2f}, "
                            f"variance={variance:+.2f} | formula={formula} | omitted={omitted_cells}"
                        )
                    else:
                        stdout_lines.append(
                            f"[PASS] {rec.coordinate} ({rec.row_label} | {rec.col_header}): "
                            f"reported={reported:.2f} == sum({expected_range})={expected_sum:.2f}"
                        )
                    continue

                # Case 2: Non-formula hardcoded Total/Subtotal row
                if _TOTAL_LABEL_RE.match(rec.row_label):
                    block_rows: List[int] = []
                    block_vals: List[float] = []
                    for rr in range(r - 1, 0, -1):
                        cand = grid.get((rr, c))
                        if _is_section_boundary(cand):
                            break
                        if cand and _is_number(cand.value):
                            block_rows.append(rr)
                            block_vals.append(float(cand.value))
                    if len(block_vals) < 2:
                        continue
                    checked_totals += 1
                    col_letter = get_column_letter(c)
                    start_r, end_r = min(block_rows), max(block_rows)
                    expected_sum = round(sum(block_vals), 4)
                    variance = round(reported - expected_sum, 4)
                    expected_range = f"{sheet}!{col_letter}{start_r}:{col_letter}{end_r}"

                    if abs(variance) > tolerance:
                        discrepancies.append(
                            CrossFootingFinding(
                                sheet=sheet,
                                total_cell=rec.cell,
                                coordinate=rec.coordinate,
                                row_label=rec.row_label,
                                col_header=rec.col_header,
                                reported_value=round(reported, 2),
                                expected_value=round(expected_sum, 2),
                                variance=round(variance, 2),
                                formula=None,
                                summed_range="hardcoded",
                                expected_range=expected_range,
                                omitted_cells=[],
                                reason=(
                                    f"Hardcoded total ({reported:.2f}) differs from sum "
                                    f"of contiguous line items {expected_range} ({expected_sum:.2f})."
                                ),
                            )
                        )
                        citations.append(
                            ExcelCitation(
                                sheet=sheet,
                                cell=rec.cell,
                                coordinate=rec.coordinate,
                                label=f"{rec.row_label} ({rec.col_header})",
                                value=_format_num(reported),
                                formula=None,
                            )
                        )
                        stdout_lines.append(
                            f"[RED_FLAG] {rec.coordinate} ({rec.row_label} | {rec.col_header}): "
                            f"hardcoded={reported:.2f}, expected={expected_sum:.2f}, "
                            f"variance={variance:+.2f} over {expected_range}"
                        )
                    else:
                        stdout_lines.append(
                            f"[PASS] {rec.coordinate} ({rec.row_label} | {rec.col_header}): "
                            f"hardcoded={reported:.2f} == sum({expected_range})={expected_sum:.2f}"
                        )

    passed = len(discrepancies) == 0
    stdout_lines.append(
        f"SUMMARY: checked_totals={checked_totals}, discrepancies={len(discrepancies)}, "
        f"status={'PASS' if passed else 'RED_FLAG'}"
    )

    python_code = (
        "# Deterministic Cross-Footing Audit executed via openpyxl cell graph\n"
        "tolerance = 0.01\n"
        "discrepancies = []\n"
        "for sheet in workbook.sheetnames:\n"
        "    for cell in subtotal_and_sum_cells(sheet):\n"
        "        reported = resolve_numeric_value(cell)\n"
        "        expected = sum_contiguous_section_items_above(cell)\n"
        "        variance = round(reported - expected, 4)\n"
        "        if abs(variance) > tolerance:\n"
        "            discrepancies.append((cell.coordinate, reported, expected, variance))\n"
        "print(f'checked={checked_totals}, discrepancies={len(discrepancies)}')"
    )

    return CrossFootingAuditResult(
        passed=passed,
        checked_totals=checked_totals,
        discrepancies=discrepancies,
        python_code=python_code,
        python_stdout="\n".join(stdout_lines),
        excel_citations=citations,
    )


@log_function_call
def parse_excel_workbook(file_path: Union[str, Path]) -> ParsedWorkbook:
    """Parse an Excel workbook into cell-coordinate index, tables, and cross-footing audit.

    Loads the workbook twice via openpyxl (`data_only=False` for formulas,
    `data_only=True` for cached values), resolves uncached formulas cleanly,
    extracts tabular views using pandas, and runs deterministic cross-footing.
    """
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Excel workbook not found: {path}")

    wb_formulas = openpyxl.load_workbook(path, data_only=False)
    wb_values = openpyxl.load_workbook(path, data_only=True)

    sheets_raw = {name: wb_formulas[name] for name in wb_formulas.sheetnames}
    sheets_cached = {name: wb_values[name] for name in wb_values.sheetnames}
    memo: Dict[Tuple[str, int, int], Any] = {}
    visiting: Set[Tuple[str, int, int]] = set()

    cell_index: Dict[str, CellRecord] = {}
    tables: Dict[str, List[Dict[str, Any]]] = {}
    prompt_sections: List[str] = [f"EXCEL WORKBOOK: {path.name}"]

    for sheet_name in wb_formulas.sheetnames:
        ws_f = sheets_raw[sheet_name]
        ws_v = sheets_cached[sheet_name]
        max_row = ws_f.max_row or 0
        max_col = ws_f.max_column or 0
        header_row = _find_header_row(ws_f)

        col_headers: Dict[int, str] = {}
        for c in range(1, max_col + 1):
            hdr_val = ws_f.cell(row=header_row, column=c).value
            if hdr_val not in (None, ""):
                col_headers[c] = str(hdr_val).strip()
            else:
                col_headers[c] = f"Col {get_column_letter(c)}"

        sheet_rows: List[Dict[str, Any]] = []
        prompt_sections.append(f"\n--- SHEET: {sheet_name} ---")
        header_desc = ", ".join(
            f"{get_column_letter(c)}={col_headers[c]}" for c in range(1, max_col + 1)
        )
        prompt_sections.append(f"Headers [Row {header_row}]: {header_desc}")

        for r in range(1, max_row + 1):
            row_label = _detect_row_label(ws_f, r)
            row_dict: Dict[str, Any] = {"__row__": r}
            row_tokens: List[str] = []
            row_has_data = False

            for c in range(1, max_col + 1):
                raw_val = ws_f.cell(row=r, column=c).value
                cached_val = ws_v.cell(row=r, column=c).value
                formula: Optional[str] = None

                if isinstance(raw_val, str) and raw_val.startswith("="):
                    formula = raw_val
                    if _is_number(cached_val):
                        resolved = float(cached_val)
                    else:
                        resolved = _evaluate_excel_formula(
                            raw_val, sheet_name, sheets_raw, sheets_cached, memo, visiting
                        )
                        if resolved is None:
                            resolved = cached_val
                else:
                    resolved = cached_val if cached_val is not None else raw_val

                if resolved not in (None, "") or formula:
                    row_has_data = True

                cell_ref = f"{get_column_letter(c)}{r}"
                coord = f"{sheet_name}!{cell_ref}"
                cell_index[coord] = CellRecord(
                    sheet=sheet_name,
                    cell=cell_ref,
                    coordinate=coord,
                    row=r,
                    col=c,
                    value=resolved,
                    formula=formula,
                    row_label=row_label,
                    col_header=col_headers.get(c, get_column_letter(c)),
                )
                row_dict[col_headers.get(c, cell_ref)] = resolved

                if resolved not in (None, "") or formula:
                    if formula:
                        row_tokens.append(
                            f"{cell_ref}={_format_num(resolved)} [{formula}]"
                        )
                    else:
                        row_tokens.append(f"{cell_ref}={_format_num(resolved)}")

            if row_has_data:
                sheet_rows.append(row_dict)
                if r != header_row:
                    prompt_sections.append(f"Row {r}: " + " | ".join(row_tokens))

        # Normalize sheet table via pandas for clean downstream serialization
        if sheet_rows:
            df = pd.DataFrame(sheet_rows)
            df = df.where(pd.notnull(df), None)
            tables[sheet_name] = df.to_dict(orient="records")
        else:
            tables[sheet_name] = []

    cross_footing = run_deterministic_cross_footing(
        cell_index=cell_index, sheet_names=wb_formulas.sheetnames
    )

    prompt_sections.append("\n--- DETERMINISTIC CROSS-FOOTING PRE-AUDIT ---")
    prompt_sections.append(cross_footing.python_stdout)

    wb_formulas.close()
    wb_values.close()

    return ParsedWorkbook(
        filename=path.name,
        sheet_names=list(wb_formulas.sheetnames),
        cell_index=cell_index,
        tables=tables,
        cross_footing=cross_footing,
        prompt_context="\n".join(prompt_sections),
    )


# Lightweight (path, mtime) cache so Proof Drawer Excel mini-grid loads in <5ms
_SLICE_WORKBOOK_CACHE: Dict[Tuple[str, float], ParsedWorkbook] = {}


def _get_cached_workbook(path: Path) -> ParsedWorkbook:
    """Return a cached ParsedWorkbook keyed by absolute path and mtime."""
    resolved = path.resolve()
    key = (str(resolved), resolved.stat().st_mtime)
    cached = _SLICE_WORKBOOK_CACHE.get(key)
    if cached is not None:
        return cached
    parsed = parse_excel_workbook(resolved)
    if len(_SLICE_WORKBOOK_CACHE) > 24:
        _SLICE_WORKBOOK_CACHE.clear()
    _SLICE_WORKBOOK_CACHE[key] = parsed
    return parsed


@log_function_call
def extract_workbook_slice(
    file_path: Union[str, Path],
    sheet_name: str,
    focus_cell: Optional[str] = None,
    radius: int = 3,
) -> Dict[str, Any]:
    """Return a compact spreadsheet window around `focus_cell` for the Proof Drawer mini-grid."""
    path = Path(file_path)
    wb = _get_cached_workbook(path)

    matched_sheet = next(
        (s for s in wb.sheet_names if s.lower() == sheet_name.lower()), None
    )
    if matched_sheet is None:
        raise KeyError(f"Worksheet '{sheet_name}' not found in {path.name}.")

    sheet_cells = [rec for rec in wb.cell_index.values() if rec.sheet == matched_sheet]
    if not sheet_cells:
        return {
            "sheet": matched_sheet,
            "focus_cell": focus_cell,
            "columns": [],
            "column_headers": {},
            "rows": [],
        }

    max_row = max(rec.row for rec in sheet_cells)
    max_col = max(rec.col for rec in sheet_cells)
    by_rc = {(rec.row, rec.col): rec for rec in sheet_cells}

    # Determine header row for column labels
    header_row = 4
    for r in range(1, min(max_row, 8) + 1):
        txt_count = sum(
            1
            for c in range(1, max_col + 1)
            if (rec := by_rc.get((r, c))) and isinstance(rec.value, str) and rec.value.strip()
        )
        if txt_count >= 2:
            header_row = r
            break

    columns = [get_column_letter(c) for c in range(1, max_col + 1)]
    column_headers = {
        get_column_letter(c): (
            str(by_rc[(header_row, c)].value).strip()
            if (header_row, c) in by_rc and by_rc[(header_row, c)].value not in (None, "")
            else get_column_letter(c)
        )
        for c in range(1, max_col + 1)
    }

    focus_row = header_row + 1
    normalized_focus: Optional[str] = None
    if focus_cell:
        m = re.fullmatch(r"\$?([A-Za-z]{1,3})\$?(\d+)", focus_cell.strip())
        if m:
            focus_row = int(m.group(2))
            normalized_focus = f"{m.group(1).upper()}{m.group(2)}"

    start_row = max(header_row + 1, focus_row - radius)
    end_row = min(max_row, focus_row + radius)

    rows_out: List[Dict[str, Any]] = []
    for r in range(start_row, end_row + 1):
        row_cells: List[Dict[str, Any]] = []
        has_any = False
        for c in range(1, max_col + 1):
            col_ltr = get_column_letter(c)
            rec = by_rc.get((r, c))
            if rec is None:
                row_cells.append(
                    {
                        "cell": f"{col_ltr}{r}",
                        "coordinate": f"{matched_sheet}!{col_ltr}{r}",
                        "display": "",
                        "formula": None,
                        "is_numeric": False,
                    }
                )
            else:
                disp = _format_num(rec.value)
                if disp or rec.formula:
                    has_any = True
                row_cells.append(
                    {
                        "cell": rec.cell,
                        "coordinate": rec.coordinate,
                        "display": disp,
                        "formula": rec.formula,
                        "is_numeric": _is_number(rec.value),
                    }
                )
        if has_any or r == focus_row:
            rows_out.append({"row_number": r, "cells": row_cells})

    return {
        "sheet": matched_sheet,
        "focus_cell": normalized_focus,
        "columns": columns,
        "column_headers": column_headers,
        "rows": rows_out,
    }
