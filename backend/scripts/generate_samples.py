"""Sample corporate filing packet generator for AuditTrace AI.

Generates two paired Indian corporate filing packets (multi-sheet `.xlsx` with
real Excel formulas via `openpyxl` + multi-page formatted `.pdf` narrative
reports via `reportlab`) inside `backend/samples/`:

1. Packet A — ApexNova Industrials Ltd (FY26) [Red-Flag Demo Case]:
   - Cash Conversion Red Flag: PAT +26.0% vs OCF -12.0% (OCF/PAT 0.63x)
   - Receivables Divergence Red Flag: Receivables +58.0% vs Revenue +14.0%
   - Footnote Reconciliation Red Flag: Note 14 discloses ₹185 Cr off-balance-sheet
     lease & guaranteed SPV obligations missing from BalanceSheet debt cells
   - Related-Party Exposure Red Flag: Promoter-group sales = 19.4% of revenue
   - Cross-Footing Audit Red Flag: Schedules!C11 uses faulty =SUM(C5:C9) omitting
     Schedules!C10 (₹64 Cr Misc & Legal Expenses)

2. Packet B — Veritas Precision Systems Ltd (FY26) [Clean Control Case]:
   - Fully reconciled across all 5 forensic checks (5/5 Pass) to prove
     AuditTrace AI avoids false positives.

Run with:
    python -m backend.scripts.generate_samples
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, List, Sequence, Tuple

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from backend import config
from backend.logger import log_function_call, logger

_PDF_FONT_REGULAR = "AuditSans"
_PDF_FONT_BOLD = "AuditSans-Bold"
_PDF_FONT_ITALIC = "AuditSans-Italic"
_UNICODE_FONTS_REGISTERED = False


def _register_unicode_fonts() -> None:
    """Register a Unicode TTF font family containing the Rupee glyph (U+20B9).

    Idempotently checks Linux (DejaVuSans) and Windows (DejaVuSans, Arial,
    Segoe UI, Calibri, Nirmala) system font paths, verifying glyph U+20B9 directly.
    """
    global _UNICODE_FONTS_REGISTERED
    if _UNICODE_FONTS_REGISTERED:
        return

    candidates = [
        # Linux / Cloud Run (fonts-dejavu-core)
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf"),
        ),
        # Windows system fonts
        (
            Path(r"C:\Windows\Fonts\DejaVuSans.ttf"),
            Path(r"C:\Windows\Fonts\DejaVuSans-Bold.ttf"),
            Path(r"C:\Windows\Fonts\DejaVuSans-Oblique.ttf"),
        ),
        (
            Path(r"C:\Windows\Fonts\arial.ttf"),
            Path(r"C:\Windows\Fonts\arialbd.ttf"),
            Path(r"C:\Windows\Fonts\ariali.ttf"),
        ),
        (
            Path(r"C:\Windows\Fonts\segoeui.ttf"),
            Path(r"C:\Windows\Fonts\segoeuib.ttf"),
            Path(r"C:\Windows\Fonts\segoeuii.ttf"),
        ),
        (
            Path(r"C:\Windows\Fonts\calibri.ttf"),
            Path(r"C:\Windows\Fonts\calibrib.ttf"),
            Path(r"C:\Windows\Fonts\calibrii.ttf"),
        ),
        (
            Path(r"C:\Windows\Fonts\Nirmala.ttf"),
            Path(r"C:\Windows\Fonts\NirmalaB.ttf"),
            Path(r"C:\Windows\Fonts\Nirmala.ttf"),
        ),
    ]

    for reg_path, bold_path, italic_path in candidates:
        if not reg_path.exists():
            continue
        try:
            reg_font = TTFont(_PDF_FONT_REGULAR, str(reg_path))
            if 0x20B9 not in reg_font.face.charToGlyph:
                continue
            pdfmetrics.registerFont(reg_font)
            b_src = bold_path if bold_path.exists() else reg_path
            i_src = italic_path if italic_path.exists() else reg_path
            pdfmetrics.registerFont(TTFont(_PDF_FONT_BOLD, str(b_src)))
            pdfmetrics.registerFont(TTFont(_PDF_FONT_ITALIC, str(i_src)))
            pdfmetrics.registerFontFamily(
                _PDF_FONT_REGULAR,
                normal=_PDF_FONT_REGULAR,
                bold=_PDF_FONT_BOLD,
                italic=_PDF_FONT_ITALIC,
                boldItalic=_PDF_FONT_BOLD,
            )
            _UNICODE_FONTS_REGISTERED = True
            logger.info("Registered Unicode PDF font with U+20B9 support: %s", reg_path)
            return
        except Exception as exc:
            logger.warning("Skipping PDF font candidate %s (%s).", reg_path, exc)

    raise RuntimeError(
        "No Unicode TrueType font containing the Rupee glyph (U+20B9) was found. "
        "Install fonts-dejavu-core (Linux) or ensure Arial/Segoe UI is available (Windows)."
    )

# Shared institutional Excel styles
_HEADER_FILL = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
_SECTION_FILL = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
_TOTAL_FILL = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")
_WHITE_FONT = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
_TITLE_FONT = Font(name="Calibri", size=13, bold=True, color="0F172A")
_SUBTITLE_FONT = Font(name="Calibri", size=9.5, italic=True, color="475569")
_BODY_FONT = Font(name="Calibri", size=10, color="0F172A")
_BOLD_FONT = Font(name="Calibri", size=10, bold=True, color="0F172A")
_THIN_SIDE = Side(style="thin", color="CBD5E1")
_DOUBLE_BOTTOM = Side(style="double", color="0F172A")
_THIN_BORDER = Border(bottom=_THIN_SIDE)
_TOTAL_BORDER = Border(top=Side(style="thin", color="0F172A"), bottom=_DOUBLE_BOTTOM)


def _style_sheet_frame(ws: Any, title: str, subtitle: str, headers: Sequence[str], col_widths: Sequence[float]) -> None:
    """Apply consistent corporate styling, title rows, header row, and column widths."""
    ws.views.sheetView[0].showGridLines = True
    ws.cell(row=1, column=1, value=title).font = _TITLE_FONT
    ws.cell(row=2, column=1, value=subtitle).font = _SUBTITLE_FONT
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(headers))
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(headers))

    for col_idx, header in enumerate(headers, start=1):
        cell = ws.cell(row=4, column=col_idx, value=header)
        cell.fill = _HEADER_FILL
        cell.font = _WHITE_FONT
        cell.alignment = Alignment(
            horizontal="left" if col_idx in (1, len(headers)) else "right",
            vertical="center",
        )
    ws.row_dimensions[4].height = 22

    for idx, width in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = width


def _write_row(
    ws: Any,
    row_idx: int,
    values: Sequence[Any],
    *,
    is_total: bool = False,
    is_section: bool = False,
    number_format: str = "#,##0.0",
) -> None:
    """Write a single formatted financial table row to an openpyxl worksheet."""
    for col_idx, val in enumerate(values, start=1):
        cell = ws.cell(row=row_idx, column=col_idx, value=val)
        if is_section:
            cell.fill = _SECTION_FILL
            cell.font = _BOLD_FONT
            cell.alignment = Alignment(horizontal="left", vertical="center")
        elif is_total:
            cell.fill = _TOTAL_FILL
            cell.font = _BOLD_FONT
            cell.border = _TOTAL_BORDER
        else:
            cell.font = _BODY_FONT
            cell.border = _THIN_BORDER

        if not is_section and col_idx in (2, 3):
            cell.alignment = Alignment(horizontal="right", vertical="center")
            if val not in (None, ""):
                cell.number_format = number_format
        elif not is_section:
            cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[row_idx].height = 19


def _build_pdf_styles() -> dict[str, ParagraphStyle]:
    """Create refined institutional typography styles using Unicode TTF fonts."""
    _register_unicode_fonts()
    base = getSampleStyleSheet()
    return {
        "brand": ParagraphStyle(
            "Brand",
            parent=base["Normal"],
            fontName=_PDF_FONT_BOLD,
            fontSize=9,
            textColor=colors.HexColor("#475569"),
            spaceAfter=4,
        ),
        "title": ParagraphStyle(
            "Title",
            parent=base["Heading1"],
            fontName=_PDF_FONT_BOLD,
            fontSize=20,
            leading=24,
            textColor=colors.HexColor("#0F172A"),
            spaceAfter=6,
        ),
        "subtitle": ParagraphStyle(
            "Subtitle",
            parent=base["Normal"],
            fontName=_PDF_FONT_REGULAR,
            fontSize=10.5,
            leading=14,
            textColor=colors.HexColor("#334155"),
            spaceAfter=14,
        ),
        "h2": ParagraphStyle(
            "H2",
            parent=base["Heading2"],
            fontName=_PDF_FONT_BOLD,
            fontSize=13,
            leading=17,
            textColor=colors.HexColor("#0F172A"),
            spaceBefore=12,
            spaceAfter=6,
        ),
        "h3": ParagraphStyle(
            "H3",
            parent=base["Heading3"],
            fontName=_PDF_FONT_BOLD,
            fontSize=10.5,
            leading=14,
            textColor=colors.HexColor("#1E293B"),
            spaceBefore=8,
            spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "Body",
            parent=base["Normal"],
            fontName=_PDF_FONT_REGULAR,
            fontSize=9.5,
            leading=14,
            textColor=colors.HexColor("#1E293B"),
            spaceAfter=7,
        ),
        "quote": ParagraphStyle(
            "Quote",
            parent=base["Normal"],
            fontName=_PDF_FONT_ITALIC,
            fontSize=9.2,
            leading=13.5,
            leftIndent=12,
            rightIndent=10,
            textColor=colors.HexColor("#0F172A"),
            backColor=colors.HexColor("#F8FAFC"),
            borderPadding=6,
            spaceBefore=4,
            spaceAfter=8,
        ),
    }


def _make_pdf_table(rows: Sequence[Sequence[str]], col_widths: Sequence[float]) -> Table:
    """Build a styled institutional financial summary table using Unicode TTF fonts."""
    _register_unicode_fonts()
    tbl = Table(list(rows), colWidths=list(col_widths), repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), _PDF_FONT_BOLD),
                ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                ("FONTNAME", (0, 1), (-1, -1), _PDF_FONT_REGULAR),
                ("FONTSIZE", (0, 1), (-1, -1), 8.5),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
                ("ALIGN", (0, 0), (0, -1), "LEFT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    return tbl


def _draw_page_footer(canvas: Any, doc: Any, company_label: str) -> None:
    """Render clean institutional running header/footer with page numbers."""
    _register_unicode_fonts()
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor("#CBD5E1"))
    canvas.setLineWidth(0.5)
    canvas.line(1.8 * cm, 1.4 * cm, A4[0] - 1.8 * cm, 1.4 * cm)
    canvas.setFont(_PDF_FONT_REGULAR, 8)
    canvas.setFillColor(colors.HexColor("#64748B"))
    canvas.drawString(1.8 * cm, 0.9 * cm, f"{company_label} · Annual Financial Report FY2025-26")
    canvas.drawRightString(A4[0] - 1.8 * cm, 0.9 * cm, f"Page {doc.page}")
    canvas.restoreState()


def generate_apexnova_packet(output_dir: Path) -> Tuple[Path, Path]:
    """Generate Packet A: ApexNova Industrials Ltd (FY26) with 5 verifiable red flags."""
    xlsx_path = output_dir / config.SAMPLE_PACKETS["apexnova_fy26"]["xlsx_filename"]
    pdf_path = output_dir / config.SAMPLE_PACKETS["apexnova_fy26"]["pdf_filename"]

    # --- Excel Workbook ---
    wb = openpyxl.Workbook()
    ws_pnl = wb.active
    ws_pnl.title = "PnL"
    _style_sheet_frame(
        ws_pnl,
        "ApexNova Industrials Ltd — Statement of Profit & Loss",
        "Standalone Audited / Reported Figures in ₹ Crore (Ind AS) · FY25 vs FY26",
        ["Line Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Reference"],
        [38, 16, 16, 26],
    )
    pnl_rows = [
        (5, ["Revenue from Operations", 2100.0, 2394.0, "Note 10"], False),
        (6, ["Other Income", 40.0, 46.0, "Note 11"], False),
        (7, ["Total Income", "=SUM(B5:B6)", "=SUM(C5:C6)", "Computed"], True),
        (8, ["Cost of Materials Consumed", 1180.0, 1320.0, "Note 12"], False),
        (9, ["Operating Expenses (Schedules)", "=Schedules!B11", "=Schedules!C11", "See Schedules!C11"], False),
        (10, ["Total Direct & Operating Costs", "=SUM(B8:B9)", "=SUM(C8:C9)", "Computed"], True),
        (11, ["EBITDA", "=B7-B10", "=C7-C10", "Operating Margin"], True),
        (12, ["Depreciation & Amortization", 42.0, 48.0, "Note 13"], False),
        (13, ["Finance Costs", 30.0, 37.0, "Note 14"], False),
        (14, ["Profit Before Tax (PBT)", "=B11-B12-B13", "=C11-C12-C13", "Computed"], True),
        (15, ["Tax Expense", 78.0, 110.0, "Note 17"], False),
        (16, ["Net Profit After Tax (PAT)", "=B14-B15", "=C14-C15", "YoY +26.0%"], True),
    ]
    for r, vals, is_tot in pnl_rows:
        _write_row(ws_pnl, r, vals, is_total=is_tot)

    ws_bs = wb.create_sheet("BalanceSheet")
    _style_sheet_frame(
        ws_bs,
        "ApexNova Industrials Ltd — Balance Sheet",
        "As at 31 March 2025 & 31 March 2026 · Figures in ₹ Crore (Ind AS)",
        ["Balance Sheet Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Reference"],
        [38, 16, 16, 26],
    )
    bs_rows: List[Tuple[int, Sequence[Any], bool, bool]] = [
        (5, ["Property, Plant & Equipment (Net)", 940.0, 1020.0, "Note 4"], False, False),
        (6, ["Capital Work-in-Progress", 110.0, 145.0, "Note 4"], False, False),
        (7, ["Non-Current Investments & Others", 130.0, 160.0, "Note 5"], False, False),
        (8, ["Total Non-Current Assets", "=SUM(B5:B7)", "=SUM(C5:C7)", "Subtotal"], True, False),
        (10, ["Inventories", 260.0, 340.0, "Note 6"], False, False),
        (11, ["Trade Receivables", 400.0, 632.0, "Note 7 (+58.0% YoY)"], False, False),
        (12, ["Cash & Cash Equivalents", 190.0, 118.0, "Matches CashFlow"], False, False),
        (13, ["Other Current Assets", 120.0, 145.0, "Note 8"], False, False),
        (14, ["Total Current Assets", "=SUM(B10:B13)", "=SUM(C10:C13)", "Subtotal"], True, False),
        (15, ["Total Assets", "=B8+B14", "=C8+C14", "Balances w/ E&L"], True, False),
        (17, ["Share Capital", 150.0, 150.0, "Note 9"], False, False),
        (18, ["Reserves & Surplus", 830.0, 1095.0, "Retained Earnings"], False, False),
        (19, ["Total Equity", "=SUM(B17:B18)", "=SUM(C17:C18)", "Subtotal"], True, False),
        (20, ["Long-Term Borrowings", 310.0, 340.0, "Note 14 (On-BS only)"], False, False),
        (21, ["Short-Term Borrowings", 120.0, 135.0, "Note 14 (On-BS only)"], False, False),
        (22, ["Trade Payables", 490.0, 540.0, "Note 15"], False, False),
        (23, ["Other Current Liabilities & Provisions", 250.0, 300.0, "Note 16"], False, False),
        (24, ["Total Liabilities", "=SUM(B20:B23)", "=SUM(C20:C23)", "Subtotal"], True, False),
        (25, ["Total Equity & Liabilities", "=B19+B24", "=C19+C24", "Exact Tie-Out"], True, False),
    ]
    for r, vals, is_tot, is_sec in bs_rows:
        _write_row(ws_bs, r, vals, is_total=is_tot, is_section=is_sec)

    ws_cf = wb.create_sheet("CashFlow")
    _style_sheet_frame(
        ws_cf,
        "ApexNova Industrials Ltd — Cash Flow Statement",
        "Indirect Method · Figures in ₹ Crore (Ind AS) · FY25 vs FY26",
        ["Cash Flow Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Reference"],
        [38, 16, 16, 26],
    )
    cf_rows = [
        (5, ["Profit Before Tax (PBT)", "=PnL!B14", "=PnL!C14", "Linked from PnL"], False),
        (6, ["Depreciation & Finance Cost Adj.", 72.0, 85.0, "Non-cash add-back"], False),
        (7, ["Working Capital Changes", -97.0, -202.0, "Receivables drag"], False),
        (8, ["Direct Taxes Paid", -78.0, -110.0, "Cash outflow"], False),
        (9, ["Operating Cash Flow (OCF)", "=SUM(B5:B8)", "=SUM(C5:C8)", "YoY -12.0%"], True),
        (10, ["Capital Expenditure (CapEx)", -140.0, -185.0, "Plant expansion"], False),
        (11, ["Other Investing Activities", -20.0, -35.0, "Associates & deposits"], False),
        (12, ["Net Cash from Investing", "=SUM(B10:B11)", "=SUM(C10:C11)", "Subtotal"], True),
        (13, ["Net Proceeds from Borrowings", 15.0, 45.0, "Debt drawdowns"], False),
        (14, ["Interest & Dividend Paid", -60.0, -95.0, "Cash outflow"], False),
        (15, ["Net Cash from Financing", "=SUM(B13:B14)", "=SUM(C13:C14)", "Subtotal"], True),
        (16, ["Net Change in Cash", "=B9+B12+B15", "=C9+C12+C15", "Matches BS Cash"], True),
    ]
    for r, vals, is_tot in cf_rows:
        _write_row(ws_cf, r, vals, is_total=is_tot)

    ws_sch = wb.create_sheet("Schedules")
    _style_sheet_frame(
        ws_sch,
        "ApexNova Industrials Ltd — Supporting Schedules",
        "Operating Expenses Breakdown & Ind AS 24 Related-Party Disclosures · ₹ Crore",
        ["Schedule Line Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Basis / Relationship"],
        [40, 16, 16, 30],
    )
    _write_row(ws_sch, 5, ["Employee Benefit Expenses", 210.0, 228.0, "Direct payroll"])
    _write_row(ws_sch, 6, ["Power, Fuel & Utilities", 135.0, 146.0, "Manufacturing plants"])
    _write_row(ws_sch, 7, ["Freight & Logistics", 92.0, 102.0, "Outbound distribution"])
    _write_row(ws_sch, 8, ["Repairs & Maintenance", 48.0, 54.0, "Plant upkeep"])
    _write_row(ws_sch, 9, ["Selling & Distribution", 45.0, 80.0, "Channel incentives"])
    _write_row(ws_sch, 10, ["Miscellaneous & Legal Expenses", 30.0, 64.0, "Advisory & disputes"])
    # Intentional cross-footing anomaly: C11 sums C5:C9 and OMITS C10 (64.0 Cr)
    _write_row(
        ws_sch,
        11,
        ["Total Operating Expenses", "=SUM(B5:B10)", "=SUM(C5:C9)", "Feeds PnL Row 9"],
        is_total=True,
    )
    _write_row(
        ws_sch,
        13,
        ["Related-Party Transactions Schedule (Ind AS 24)", None, None, None],
        is_section=True,
    )
    _write_row(
        ws_sch,
        14,
        ["Counterparty Entity", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Relationship"],
        is_section=True,
    )
    _write_row(
        ws_sch,
        15,
        ["ApexNova Promoter Holdings Pvt Ltd", 168.0, 342.0, "Promoter Group Entity"],
    )
    _write_row(
        ws_sch,
        16,
        ["NovaTech Allied Ventures LLP", 74.0, 122.4, "KMP-Controlled Entity"],
    )
    _write_row(
        ws_sch,
        17,
        ["Total Related-Party Sales", "=SUM(B15:B16)", "=SUM(C15:C16)", "19.4% of FY26 Revenue"],
        is_total=True,
    )

    wb.save(xlsx_path)

    # --- Multi-page Narrative PDF ---
    styles = _build_pdf_styles()
    doc = SimpleDocTemplate(
        str(pdf_path),
        pagesize=A4,
        leftMargin=1.8 * cm,
        rightMargin=1.8 * cm,
        topMargin=1.8 * cm,
        bottomMargin=2.0 * cm,
        title="ApexNova Industrials Ltd — Annual Financial Report FY26",
    )
    story: List[Any] = []

    # Page 1: Executive Highlights
    story.append(Paragraph("BSE / NSE FILING · CIN: L29199MH2012PLC234811", styles["brand"]))
    story.append(Paragraph("ApexNova Industrials Ltd", styles["title"]))
    story.append(Paragraph("Annual Financial Report & Management Discussion — FY2025-26 (All figures in ₹ Crore)", styles["subtitle"]))
    story.append(Paragraph("Executive Summary & Headline Performance", styles["h2"]))
    story.append(Paragraph(
        "ApexNova Industrials Ltd delivered strong headline profitability in FY26, with "
        "Revenue from Operations rising 14.0% YoY from ₹2,100.0 Cr to ₹2,394.0 Cr and "
        "reported Net Profit After Tax (PAT) expanding 26.0% YoY from ₹250.0 Cr to ₹315.0 Cr. "
        "Management attributes the margin expansion to higher-value EPC turnkey orders executed "
        "across western and southern industrial corridors.",
        styles["body"],
    ))
    story.append(_make_pdf_table(
        [
            ["Key Financial Metric (₹ Cr)", "FY25", "FY26", "YoY Change"],
            ["Revenue from Operations", "2,100.0", "2,394.0", "+14.0%"],
            ["EBITDA (Reported)", "400.0", "510.0", "+27.5%"],
            ["Net Profit After Tax (PAT)", "250.0", "315.0", "+26.0%"],
            ["Operating Cash Flow (OCF)", "225.0", "198.0", "-12.0%"],
            ["Trade Receivables (Closing)", "400.0", "632.0", "+58.0%"],
            ["Total Reported Borrowings (On-BS)", "430.0", "475.0", "+10.5%"],
        ],
        [7.4 * cm, 3.0 * cm, 3.0 * cm, 3.4 * cm],
    ))
    story.append(Spacer(1, 10))
    story.append(Paragraph(
        "Note to Shareholders: Operating Expenses feeding the Statement of Profit & Loss "
        "are compiled from the Supporting Operating Expense Schedule (Excel tab 'Schedules'). "
        "Detailed debt commitments, lease obligations, and Ind AS 24 related-party disclosures "
        "are presented in Notes 14 and 18 of this report.",
        styles["body"],
    ))
    story.append(PageBreak())

    # Page 2: MD&A — Working Capital & Cash Flow
    story.append(Paragraph("Management Discussion & Analysis — Working Capital & Cash Flow", styles["h2"]))
    story.append(Paragraph("Receivables & Days Sales Outstanding (DSO)", styles["h3"]))
    story.append(Paragraph(
        "During the second half of FY26, ApexNova extended 90-to-120-day credit terms to "
        "select infrastructure distributors and affiliate channel partners to accelerate quarter-end "
        "dispatches. Consequently, closing Trade Receivables surged by 58.0% YoY to ₹632.0 Cr "
        "(FY25: ₹400.0 Cr), substantially outpacing the 14.0% growth in Revenue from Operations.",
        styles["body"],
    ))
    story.append(Paragraph(
        "\"Extended credit periods granted on Q4 turnkey billings drove a ₹232.0 Cr expansion "
        "in trade receivables during FY26, increasing Days Sales Outstanding from 69.5 days in "
        "FY25 to 96.4 days in FY26.\"",
        styles["quote"],
    ))
    story.append(Paragraph("Operating Cash Flow Divergence", styles["h3"]))
    story.append(Paragraph(
        "While reported Net Profit After Tax rose 26.0% to ₹315.0 Cr, Net Operating Cash Flow "
        "declined 12.0% YoY from ₹225.0 Cr in FY25 to ₹198.0 Cr in FY26, reflecting a negative "
        "working capital swing of ₹202.0 Cr (FY25: -₹97.0 Cr). The resulting OCF/PAT cash "
        "conversion ratio dropped from 0.90x in FY25 to 0.63x in FY26. Closing cash balances "
        "fell from ₹190.0 Cr to ₹118.0 Cr after ₹185.0 Cr of capital expenditure.",
        styles["body"],
    ))
    story.append(Paragraph("Operating Expense Note", styles["h3"]))
    story.append(Paragraph(
        "Operating expenses include Employee Benefit Expenses, Power & Fuel, Freight & Logistics, "
        "Repairs & Maintenance, Selling & Distribution, and Miscellaneous & Legal Expenses "
        "(₹64.0 Cr in FY26 vs ₹30.0 Cr in FY25, elevated due to ongoing arbitration retainers "
        "and regulatory advisory fees). Analysts should reconcile the PnL line item against "
        "the full Supporting Schedules tab.",
        styles["body"],
    ))
    story.append(PageBreak())

    # Page 3: Note 14 — Borrowings, Leases & Off-Balance-Sheet Obligations
    story.append(Paragraph("Notes to Standalone Financial Statements", styles["h2"]))
    story.append(Paragraph("Note 14 — Borrowings, Leases & Off-Balance-Sheet Obligations", styles["h3"]))
    story.append(Paragraph(
        "On-balance-sheet borrowings reported on the Balance Sheet as at 31 March 2026 total "
        "₹475.0 Cr, comprising Long-Term Borrowings of ₹340.0 Cr (FY25: ₹310.0 Cr) and "
        "Short-Term Borrowings of ₹135.0 Cr (FY25: ₹120.0 Cr). Against Total Equity of "
        "₹1,245.0 Cr, reported Debt-to-Equity stands at 0.38x.",
        styles["body"],
    ))
    story.append(Paragraph(
        "\"In addition to on-balance-sheet borrowings of ₹475.0 Cr, the Company carries "
        "₹185.0 Cr of off-balance-sheet obligations as at 31 March 2026 that have NOT yet been "
        "recognized within Balance Sheet debt lines: (a) ₹125.0 Cr of present-value Ind AS 116 "
        "warehouse and plant lease obligations entered under sale-and-leaseback arrangements, "
        "and (b) ₹60.0 Cr of corporate-guaranteed debt raised by ApexNova Infrastructure SPV "
        "Ltd with unconditional recourse to the Company.\"",
        styles["quote"],
    ))
    story.append(_make_pdf_table(
        [
            ["Debt & Obligation Component", "FY26 (₹ Cr)", "Recognition Status"],
            ["Long-Term Borrowings (BalanceSheet!C20)", "340.0", "On Balance Sheet"],
            ["Short-Term Borrowings (BalanceSheet!C21)", "135.0", "On Balance Sheet"],
            ["Ind AS 116 Lease Obligations (Note 14a)", "125.0", "Off Balance Sheet"],
            ["Guaranteed SPV Borrowings (Note 14b)", "60.0", "Off Balance Sheet"],
            ["Total Economic Debt Exposure", "660.0", "Adjusted Basis"],
        ],
        [8.4 * cm, 3.6 * cm, 4.8 * cm],
    ))
    story.append(Spacer(1, 10))
    story.append(Paragraph("Contingent Liabilities & Commitments", styles["h3"]))
    story.append(Paragraph(
        "Performance bank guarantees issued to EPC customers amount to ₹94.0 Cr (non-funded), "
        "and disputed indirect tax demands under appeal total ₹18.5 Cr. Management expects no "
        "material cash outflow from tax appeals.",
        styles["body"],
    ))
    story.append(PageBreak())

    # Page 4: Note 18 — Related-Party Disclosures (Ind AS 24)
    story.append(Paragraph("Note 18 — Related-Party Transactions (Ind AS 24)", styles["h2"]))
    story.append(Paragraph(
        "During FY26, ApexNova Industrials Ltd executed substantial revenue-generating "
        "transactions with entities controlled by the Promoter Group and Key Management "
        "Personnel (KMP). The Audit Committee approved omnibus limits for these sales; "
        "however, independent minority-shareholder benchmarking reports have not been annexed "
        "for FY26 renewals.",
        styles["body"],
    ))
    story.append(Paragraph(
        "\"Total related-party sales during FY26 aggregated ₹464.4 Cr (FY25: ₹242.0 Cr), "
        "representing 19.4% of total Revenue from Operations (₹2,394.0 Cr): ₹342.0 Cr to "
        "ApexNova Promoter Holdings Pvt Ltd (Promoter Group Entity) and ₹122.4 Cr to "
        "NovaTech Allied Ventures LLP (entity controlled by Key Management Personnel).\"",
        styles["quote"],
    ))
    story.append(_make_pdf_table(
        [
            ["Related Party Name", "Relationship", "FY25 (₹ Cr)", "FY26 (₹ Cr)"],
            ["ApexNova Promoter Holdings Pvt Ltd", "Promoter Group", "168.0", "342.0"],
            ["NovaTech Allied Ventures LLP", "KMP-Controlled", "74.0", "122.4"],
            ["Total Related-Party Sales", "Ind AS 24 Total", "242.0", "464.4"],
        ],
        [6.8 * cm, 3.8 * cm, 3.1 * cm, 3.1 * cm],
    ))
    story.append(Spacer(1, 10))
    story.append(Paragraph(
        "As at 31 March 2026, ₹218.0 Cr (34.5%) of closing Trade Receivables remained "
        "outstanding from these two related parties, up from ₹64.0 Cr in FY25.",
        styles["body"],
    ))
    story.append(Paragraph("Auditor Emphasis of Matter (Excerpt)", styles["h3"]))
    story.append(Paragraph(
        "\"Without qualifying our opinion, we draw attention to Note 14 regarding off-balance-sheet "
        "lease and SPV guarantee obligations totaling ₹185.0 Cr, and to Note 18 regarding the "
        "92% YoY increase in related-party revenue concentration.\"",
        styles["quote"],
    ))

    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_page_footer(c, d, "ApexNova Industrials Ltd"),
        onLaterPages=lambda c, d: _draw_page_footer(c, d, "ApexNova Industrials Ltd"),
    )
    return xlsx_path, pdf_path


def generate_veritas_packet(output_dir: Path) -> Tuple[Path, Path]:
    """Generate Packet B: Veritas Precision Systems Ltd (FY26) clean control case."""
    xlsx_path = output_dir / config.SAMPLE_PACKETS["veritas_fy26"]["xlsx_filename"]
    pdf_path = output_dir / config.SAMPLE_PACKETS["veritas_fy26"]["pdf_filename"]

    # --- Excel Workbook ---
    wb = openpyxl.Workbook()
    ws_pnl = wb.active
    ws_pnl.title = "PnL"
    _style_sheet_frame(
        ws_pnl,
        "Veritas Precision Systems Ltd — Statement of Profit & Loss",
        "Standalone Audited Figures in ₹ Crore (Ind AS) · FY25 vs FY26",
        ["Line Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Reference"],
        [38, 16, 16, 26],
    )
    pnl_rows = [
        (5, ["Revenue from Operations", 1800.0, 2016.0, "Note 10 (+12.0% YoY)"], False),
        (6, ["Other Income", 30.0, 34.0, "Note 11"], False),
        (7, ["Total Income", "=SUM(B5:B6)", "=SUM(C5:C6)", "Computed"], True),
        (8, ["Cost of Materials Consumed", 980.0, 1085.0, "Note 12"], False),
        (9, ["Operating Expenses (Schedules)", "=Schedules!B10", "=Schedules!C10", "See Schedules!C10"], False),
        (10, ["Total Direct & Operating Costs", "=SUM(B8:B9)", "=SUM(C8:C9)", "Computed"], True),
        (11, ["EBITDA", "=B7-B10", "=C7-C10", "Operating Margin"], True),
        (12, ["Depreciation & Amortization", 52.0, 58.0, "Note 13"], False),
        (13, ["Finance Costs", 24.0, 26.0, "Note 14"], False),
        (14, ["Profit Before Tax (PBT)", "=B11-B12-B13", "=C11-C12-C13", "Computed"], True),
        (15, ["Tax Expense", 74.0, 92.2, "Note 17"], False),
        (16, ["Net Profit After Tax (PAT)", "=B14-B15", "=C14-C15", "YoY +14.0%"], True),
    ]
    for r, vals, is_tot in pnl_rows:
        _write_row(ws_pnl, r, vals, is_total=is_tot)

    ws_bs = wb.create_sheet("BalanceSheet")
    _style_sheet_frame(
        ws_bs,
        "Veritas Precision Systems Ltd — Balance Sheet",
        "As at 31 March 2025 & 31 March 2026 · Figures in ₹ Crore (Ind AS)",
        ["Balance Sheet Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Reference"],
        [38, 16, 16, 26],
    )
    bs_rows = [
        (5, ["Property, Plant & Equipment (Net)", 820.0, 905.0, "Note 4"], False),
        (6, ["Capital Work-in-Progress", 60.0, 75.0, "Note 4"], False),
        (7, ["Non-Current Investments & Others", 85.0, 95.0, "Note 5"], False),
        (8, ["Total Non-Current Assets", "=SUM(B5:B7)", "=SUM(C5:C7)", "Subtotal"], True),
        (10, ["Inventories", 210.0, 230.0, "Note 6"], False),
        (11, ["Trade Receivables", 290.0, 319.0, "Note 7 (+10.0% YoY)"], False),
        (12, ["Cash & Cash Equivalents", 220.0, 285.6, "Matches CashFlow"], False),
        (13, ["Other Current Assets", 95.0, 105.4, "Note 8"], False),
        (14, ["Total Current Assets", "=SUM(B10:B13)", "=SUM(C10:C13)", "Subtotal"], True),
        (15, ["Total Assets", "=B8+B14", "=C8+C14", "Balances w/ E&L"], True),
        (17, ["Share Capital", 120.0, 120.0, "Note 9"], False),
        (18, ["Reserves & Surplus", 860.0, 1060.8, "Retained Earnings"], False),
        (19, ["Total Equity", "=SUM(B17:B18)", "=SUM(C17:C18)", "Subtotal"], True),
        (20, ["Long-Term Borrowings", 210.0, 195.0, "Note 14"], False),
        (21, ["Lease Liabilities (Ind AS 116)", 42.0, 45.0, "Note 14 (Reconciled)"], False),
        (22, ["Short-Term Borrowings", 60.0, 50.0, "Note 14"], False),
        (23, ["Trade Payables", 338.0, 384.2, "Note 15"], False),
        (24, ["Other Current Liabilities & Provisions", 150.0, 160.0, "Note 16"], False),
        (25, ["Total Liabilities", "=SUM(B20:B24)", "=SUM(C20:C24)", "Subtotal"], True),
        (26, ["Total Equity & Liabilities", "=B19+B25", "=C19+C25", "Exact Tie-Out"], True),
    ]
    for r, vals, is_tot in bs_rows:
        _write_row(ws_bs, r, vals, is_total=is_tot)

    ws_cf = wb.create_sheet("CashFlow")
    _style_sheet_frame(
        ws_cf,
        "Veritas Precision Systems Ltd — Cash Flow Statement",
        "Indirect Method · Figures in ₹ Crore (Ind AS) · FY25 vs FY26",
        ["Cash Flow Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Reference"],
        [38, 16, 16, 26],
    )
    cf_rows = [
        (5, ["Profit Before Tax (PBT)", "=PnL!B14", "=PnL!C14", "Linked from PnL"], False),
        (6, ["Depreciation & Finance Cost Adj.", 76.0, 84.0, "Non-cash add-back"], False),
        (7, ["Working Capital Changes", -61.0, -62.2, "Disciplined WC"], False),
        (8, ["Direct Taxes Paid", -74.0, -92.2, "Cash outflow"], False),
        (9, ["Operating Cash Flow (OCF)", "=SUM(B5:B8)", "=SUM(C5:C8)", "YoY +16.0%"], True),
        (10, ["Capital Expenditure (CapEx)", -115.0, -135.0, "Automation line"], False),
        (11, ["Other Investing Activities", -15.0, -12.0, "Treasury deposits"], False),
        (12, ["Net Cash from Investing", "=SUM(B10:B11)", "=SUM(C10:C11)", "Subtotal"], True),
        (13, ["Net Repayment of Borrowings", -20.0, -22.0, "Deleveraging"], False),
        (14, ["Interest & Dividend Paid", -45.0, -38.0, "Cash outflow"], False),
        (15, ["Net Cash from Financing", "=SUM(B13:B14)", "=SUM(C13:C14)", "Subtotal"], True),
        (16, ["Net Change in Cash", "=B9+B12+B15", "=C9+C12+C15", "Matches BS Cash"], True),
    ]
    for r, vals, is_tot in cf_rows:
        _write_row(ws_cf, r, vals, is_total=is_tot)

    ws_sch = wb.create_sheet("Schedules")
    _style_sheet_frame(
        ws_sch,
        "Veritas Precision Systems Ltd — Supporting Schedules",
        "Operating Expenses Breakdown & Ind AS 24 Related-Party Disclosures · ₹ Crore",
        ["Schedule Line Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Basis / Relationship"],
        [40, 16, 16, 30],
    )
    _write_row(ws_sch, 5, ["Employee Benefit Expenses", 190.0, 212.0, "Direct & engineering"])
    _write_row(ws_sch, 6, ["Power, Fuel & Utilities", 110.0, 124.0, "Precision machining"])
    _write_row(ws_sch, 7, ["Freight & Logistics", 78.0, 88.0, "Export & domestic"])
    _write_row(ws_sch, 8, ["Repairs & Maintenance", 54.0, 60.0, "Preventive upkeep"])
    _write_row(ws_sch, 9, ["Selling & Admin Expenses", 48.0, 54.0, "Commercial & audit"])
    _write_row(
        ws_sch,
        10,
        ["Total Operating Expenses", "=SUM(B5:B9)", "=SUM(C5:C9)", "Feeds PnL Row 9"],
        is_total=True,
    )
    _write_row(
        ws_sch,
        12,
        ["Related-Party Transactions Schedule (Ind AS 24)", None, None, None],
        is_section=True,
    )
    _write_row(
        ws_sch,
        13,
        ["Counterparty Entity", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Relationship"],
        is_section=True,
    )
    _write_row(
        ws_sch,
        14,
        ["Veritas Tooling Components Pvt Ltd", 20.5, 22.4, "Joint Venture"],
    )
    _write_row(
        ws_sch,
        15,
        ["Precision Calibration Labs LLP", 14.0, 15.9, "Associate Entity"],
    )
    _write_row(
        ws_sch,
        16,
        ["Total Related-Party Sales", "=SUM(B14:B15)", "=SUM(C14:C15)", "1.9% of FY26 Revenue"],
        is_total=True,
    )

    wb.save(xlsx_path)

    # --- Multi-page Narrative PDF ---
    styles = _build_pdf_styles()
    doc = SimpleDocTemplate(
        str(pdf_path),
        pagesize=A4,
        leftMargin=1.8 * cm,
        rightMargin=1.8 * cm,
        topMargin=1.8 * cm,
        bottomMargin=2.0 * cm,
        title="Veritas Precision Systems Ltd — Annual Financial Report FY26",
    )
    story: List[Any] = []

    # Page 1
    story.append(Paragraph("BSE / NSE FILING · CIN: L28990PN2010PLC198422", styles["brand"]))
    story.append(Paragraph("Veritas Precision Systems Ltd", styles["title"]))
    story.append(Paragraph("Annual Financial Report & Management Discussion — FY2025-26 (All figures in ₹ Crore)", styles["subtitle"]))
    story.append(Paragraph("Executive Summary & Headline Performance", styles["h2"]))
    story.append(Paragraph(
        "Veritas Precision Systems Ltd delivered balanced, cash-backed growth during FY26. "
        "Revenue from Operations increased 12.0% YoY to ₹2,016.0 Cr (FY25: ₹1,800.0 Cr), "
        "Net Profit After Tax grew 14.0% YoY to ₹250.8 Cr (FY25: ₹220.0 Cr), and Operating "
        "Cash Flow grew 16.0% YoY to ₹272.6 Cr (FY25: ₹235.0 Cr), achieving a 1.09x OCF/PAT "
        "cash conversion ratio.",
        styles["body"],
    ))
    story.append(_make_pdf_table(
        [
            ["Key Financial Metric (₹ Cr)", "FY25", "FY26", "YoY Change"],
            ["Revenue from Operations", "1,800.0", "2,016.0", "+12.0%"],
            ["EBITDA", "370.0", "427.0", "+15.4%"],
            ["Net Profit After Tax (PAT)", "220.0", "250.8", "+14.0%"],
            ["Operating Cash Flow (OCF)", "235.0", "272.6", "+16.0%"],
            ["Trade Receivables (Closing)", "290.0", "319.0", "+10.0%"],
            ["Total Debt incl. Ind AS 116 Leases", "312.0", "290.0", "-7.1%"],
        ],
        [7.4 * cm, 3.0 * cm, 3.0 * cm, 3.4 * cm],
    ))
    story.append(PageBreak())

    # Page 2
    story.append(Paragraph("Management Discussion & Analysis — Working Capital & Cash Flow", styles["h2"]))
    story.append(Paragraph("Receivables Discipline & DSO Improvement", styles["h3"]))
    story.append(Paragraph(
        "Automated invoice reconciliation and strict credit limits kept Trade Receivables "
        "growth at 10.0% YoY (₹290.0 Cr to ₹319.0 Cr), trailing Revenue growth of 12.0%. "
        "Days Sales Outstanding improved from 58.8 days in FY25 to 57.8 days in FY26.",
        styles["body"],
    ))
    story.append(Paragraph(
        "\"Operating Cash Flow of ₹272.6 Cr exceeded reported PAT of ₹250.8 Cr (1.09x ratio), "
        "funding ₹135.0 Cr in automation CapEx and ₹22.0 Cr in net debt repayment while lifting "
        "closing cash balances to ₹285.6 Cr.\"",
        styles["quote"],
    ))
    story.append(Paragraph("Operating Expense Reconciliation", styles["h3"]))
    story.append(Paragraph(
        "All five operating expense line items on the Supporting Schedules sheet foot cleanly "
        "to ₹480.0 Cr (FY25) and ₹538.0 Cr (FY26) with zero unallocated or omitted items.",
        styles["body"],
    ))
    story.append(PageBreak())

    # Page 3: Note 14 — Fully Reconciled Debt & Leases
    story.append(Paragraph("Notes to Standalone Financial Statements", styles["h2"]))
    story.append(Paragraph("Note 14 — Borrowings & Ind AS 116 Lease Liabilities", styles["h3"]))
    story.append(Paragraph(
        "\"All Ind AS 116 lease liabilities amounting to ₹45.0 Cr as at 31 March 2026 "
        "(FY25: ₹42.0 Cr) are fully recognized on the Balance Sheet under BalanceSheet!C21. "
        "Combined with Long-Term Borrowings of ₹195.0 Cr and Short-Term Borrowings of ₹50.0 Cr, "
        "total economic debt equals ₹290.0 Cr with ZERO off-balance-sheet debt or SPV "
        "borrowings outstanding.\"",
        styles["quote"],
    ))
    story.append(_make_pdf_table(
        [
            ["Debt & Lease Component", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Status"],
            ["Long-Term Borrowings (C20)", "210.0", "195.0", "On Balance Sheet"],
            ["Ind AS 116 Lease Liabilities (C21)", "42.0", "45.0", "On Balance Sheet"],
            ["Short-Term Borrowings (C22)", "60.0", "50.0", "On Balance Sheet"],
            ["Off-Balance-Sheet Obligations", "0.0", "0.0", "Fully Reconciled"],
            ["Total Debt Exposure", "312.0", "290.0", "Exact Match"],
        ],
        [7.4 * cm, 2.8 * cm, 2.8 * cm, 3.8 * cm],
    ))
    story.append(Spacer(1, 10))
    story.append(Paragraph("Contingent Liabilities", styles["h3"]))
    story.append(Paragraph(
        "Routine performance guarantees stand at ₹12.0 Cr with no disputed tax litigation "
        "exceeding materiality thresholds.",
        styles["body"],
    ))
    story.append(PageBreak())

    # Page 4: Note 18 — Low Related-Party Exposure
    story.append(Paragraph("Note 18 — Related-Party Transactions (Ind AS 24)", styles["h2"]))
    story.append(Paragraph(
        "All related-party transactions are conducted at arm's length with independent "
        "benchmarking reviewed quarterly by the Audit Committee.",
        styles["body"],
    ))
    story.append(Paragraph(
        "\"Total related-party sales during FY26 aggregated ₹38.3 Cr (FY25: ₹34.5 Cr), "
        "representing 1.9% of total Revenue from Operations (₹2,016.0 Cr): ₹22.4 Cr to "
        "Veritas Tooling Components Pvt Ltd (Joint Venture) and ₹15.9 Cr to Precision "
        "Calibration Labs LLP (Associate Entity).\"",
        styles["quote"],
    ))
    story.append(_make_pdf_table(
        [
            ["Related Party Name", "Relationship", "FY25 (₹ Cr)", "FY26 (₹ Cr)"],
            ["Veritas Tooling Components Pvt Ltd", "Joint Venture", "20.5", "22.4"],
            ["Precision Calibration Labs LLP", "Associate Entity", "14.0", "15.9"],
            ["Total Related-Party Sales", "Ind AS 24 Total", "34.5", "38.3"],
        ],
        [6.8 * cm, 3.8 * cm, 3.1 * cm, 3.1 * cm],
    ))
    story.append(Spacer(1, 10))
    story.append(Paragraph("Independent Auditor Report (Excerpt)", styles["h3"]))
    story.append(Paragraph(
        "\"In our opinion, the accompanying financial statements present a true and fair view "
        "in conformity with Ind AS, with no Emphasis of Matter paragraphs or unreconciled "
        "off-balance-sheet obligations.\"",
        styles["quote"],
    ))

    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_page_footer(c, d, "Veritas Precision Systems Ltd"),
        onLaterPages=lambda c, d: _draw_page_footer(c, d, "Veritas Precision Systems Ltd"),
    )
    return xlsx_path, pdf_path


def _build_infosys_packet(output_dir: Path) -> Tuple[Path, Path]:
    """Generate Infosys 9M FY26 real clean consolidated Ind AS evidence packet."""
    meta = config.SAMPLE_PACKETS["infosys_9m_fy26"]
    xlsx_path = output_dir / meta["xlsx_filename"]
    pdf_path = output_dir / meta["pdf_filename"]

    wb = openpyxl.Workbook()
    ws_pnl = wb.active
    ws_pnl.title = "PnL"
    _style_sheet_frame(
        ws_pnl,
        "Infosys Limited — Consolidated Statement of Profit & Loss",
        "Condensed Ind AS · Figures in ₹ Crore · 9M FY25 vs 9M FY26",
        ["Line Item", "9M FY25 (₹ Cr)", "9M FY26 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_pnl, 5, ["Revenue from Operations", 122064, 132248, "YoY +8.34%"], number_format="#,##0")
    _write_row(ws_pnl, 6, ["Other Income", 2400, 2600, "Treasury yield"], number_format="#,##0")
    _write_row(ws_pnl, 7, ["Profit Before Tax (PBT)", 27500, 29439, "Ind AS consolidated"], number_format="#,##0")
    _write_row(ws_pnl, 8, ["Tax Expense", 7800, 8500, "Effective tax"], number_format="#,##0")
    _write_row(ws_pnl, 9, ["Profit for the Period (PAT)", "=B7-B8", "=C7-C8", "PAT 20,939 Cr"], is_total=True, number_format="#,##0")

    ws_cf = wb.create_sheet("CashFlow")
    _style_sheet_frame(
        ws_cf,
        "Infosys Limited — Condensed Consolidated Cash Flow",
        "Figures in ₹ Crore · 9M FY25 vs 9M FY26",
        ["Cash Flow Item", "9M FY25 (₹ Cr)", "9M FY26 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_cf, 5, ["PBT & Non-Cash Operating Adjustments", 29800, 33938, "Depreciation & lease adj."], number_format="#,##0")
    _write_row(ws_cf, 6, ["Working Capital Changes & Taxes Paid", -7600, -8500, "Direct taxes & WC"], number_format="#,##0")
    _write_row(ws_cf, 7, ["Net Cash from Operating Activities (OCF)", "=SUM(B5:B6)", "=SUM(C5:C6)", "OCF/PAT 1.21x"], is_total=True, number_format="#,##0")

    ws_bs = wb.create_sheet("BalanceSheet")
    _style_sheet_frame(
        ws_bs,
        "Infosys Limited — Condensed Consolidated Balance Sheet",
        "Figures in ₹ Crore · Dec-2024 vs Dec-2025 (9M FY26)",
        ["Balance Sheet Item", "Dec-2024 (₹ Cr)", "Dec-2025 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_bs, 5, ["Property, Plant, Equipment & ROU Assets", 24500, 25800, "Ind AS 16 / 116"], number_format="#,##0")
    _write_row(ws_bs, 6, ["Goodwill & Intangible Assets", 9200, 9500, "Acquisitions"], number_format="#,##0")
    _write_row(ws_bs, 7, ["Other Non-Current Assets", 18900, 20400, "Investments & tax"], number_format="#,##0")
    _write_row(ws_bs, 8, ["Total Non-Current Assets", "=SUM(B5:B7)", "=SUM(C5:C7)", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 9, ["Cash, Bank & Liquid Investments", 28000, 31000, "Liquidity pool"], number_format="#,##0")
    _write_row(ws_bs, 10, ["Trade Receivables", 33358, 36131, "YoY +8.31%"], number_format="#,##0")
    _write_row(ws_bs, 11, ["Other Current Assets & Unbilled", 19500, 20553, "Contract assets"], number_format="#,##0")
    _write_row(ws_bs, 12, ["Total Current Assets", "=SUM(B9:B11)", "=SUM(C9:C11)", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 13, ["Total Assets", "=B8+B12", "=C8+C12", "Exact footing"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 15, ["Share Capital & Reserves", 86200, 91850, "Consolidated equity"], number_format="#,##0")
    _write_row(ws_bs, 16, ["Total Equity", "=B15", "=C15", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 18, ["Borrowings", 0, 0, "Debt-free (Note 2.11)"], number_format="#,##0")
    _write_row(ws_bs, 19, ["Lease Liabilities (Ind AS 116)", 8250, 8796, "Matches Note 2.11"], number_format="#,##0")
    _write_row(ws_bs, 20, ["Trade Payables & Other Liabilities", 39008, 42738, "Operating payables"], number_format="#,##0")
    _write_row(ws_bs, 21, ["Total Liabilities", "=SUM(B18:B20)", "=SUM(C18:C20)", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 22, ["Total Equity & Liabilities", "=B16+B21", "=C16+C21", "Balances exactly"], is_total=True, number_format="#,##0")

    ws_sch = wb.create_sheet("Schedules")
    _style_sheet_frame(
        ws_sch,
        "Infosys Limited — Supporting Disclosure Schedule",
        "Ind AS 24 Related-Party Disclosures · Figures in ₹ Crore",
        ["Disclosure Line Item", "9M FY25 (₹ Cr)", "9M FY26 (₹ Cr)", "Reference"],
        [40, 16, 16, 26],
    )
    _write_row(ws_sch, 5, ["Non-Executive Director Sitting Fees", 8, 9, "Governance"], number_format="#,##0")
    _write_row(ws_sch, 6, ["KMP Compensation (Ind AS 24)", 96, 104, "0.08% of Revenue"], is_total=True, number_format="#,##0")
    wb.save(xlsx_path)

    styles = _build_pdf_styles()
    doc = SimpleDocTemplate(str(pdf_path), pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.8 * cm, bottomMargin=2.0 * cm, title="Infosys Limited — 9M FY26 Verified Evidence Packet")
    story: List[Any] = [
        Paragraph("CONSOLIDATED IND AS FILING · VERIFIED REAL PACKET", styles["brand"]),
        Paragraph("Infosys Limited", styles["title"]),
        Paragraph("Condensed Consolidated Financial Results — 9M FY26 (Ended Dec 31, 2025 · ₹ Crore)", styles["subtitle"]),
        Paragraph("Condensed Consolidated Balance Sheet", styles["h2"]),
        Paragraph("Total Assets as at December 31, 2025 aggregated ₹1,43,384 Cr, reconciling exactly with the sum of underlying non-current and current asset lines (₹0 Cr gap).", styles["quote"]),
        _make_pdf_table([
            ["Balance Sheet Line (₹ Cr)", "Dec-2024", "Dec-2025"],
            ["Total Non-Current Assets", "52,600", "55,700"],
            ["Trade Receivables", "33,358", "36,131"],
            ["Total Current Assets", "80,858", "87,684"],
            ["Total Assets", "1,33,458", "1,43,384"],
            ["Borrowings / Lease Liabilities", "0 / 8,250", "0 / 8,796"],
        ], [8.6 * cm, 4.1 * cm, 4.1 * cm]),
        PageBreak(),
        Paragraph("Condensed Consolidated Cash Flow Statement", styles["h2"]),
        Paragraph("Net cash generated from operating activities for the nine months ended December 31, 2025 stood at ₹25,438 Cr against consolidated PAT of ₹20,939 Cr (1.21x cash conversion).", styles["quote"]),
        Paragraph("Working Capital Commentary", styles["h3"]),
        Paragraph("Trade receivables stood at ₹36,131 Cr as of December 2025 compared to ₹33,358 Cr as of December 2024 (+8.31% YoY), tracking revenue growth of +8.34% YoY (₹1,32,248 Cr vs ₹1,22,064 Cr).", styles["quote"]),
        PageBreak(),
        Paragraph("Note 2.11 — Borrowings & Ind AS 116 Leases", styles["h2"]),
        Paragraph("Total borrowings remained Nil (₹0 Cr). Total Ind AS 116 lease liabilities of ₹8,796 Cr disclosed in Note 2.11 match the Balance Sheet carrying amount of ₹8,796 Cr exactly (0.00% variance).", styles["quote"]),
        PageBreak(),
        Paragraph("Note 2.21 — Related-Party Disclosures (Ind AS 24)", styles["h2"]),
        Paragraph("Compensation paid to Key Management Personnel during 9M FY26 totaled ₹104 Cr, representing 0.08% of consolidated revenue of ₹1,32,248 Cr.", styles["quote"]),
    ]
    doc.build(story, onFirstPage=lambda c, d: _draw_page_footer(c, d, "Infosys Limited"), onLaterPages=lambda c, d: _draw_page_footer(c, d, "Infosys Limited"))
    return xlsx_path, pdf_path


def _build_reliance_packet(output_dir: Path) -> Tuple[Path, Path]:
    """Generate Reliance H1 FY27 real interim stress-test evidence packet."""
    meta = config.SAMPLE_PACKETS["reliance_h1_fy27"]
    xlsx_path = output_dir / meta["xlsx_filename"]
    pdf_path = output_dir / meta["pdf_filename"]

    wb = openpyxl.Workbook()
    ws_pnl = wb.active
    ws_pnl.title = "PnL"
    _style_sheet_frame(
        ws_pnl,
        "Reliance Industries Limited — Consolidated P&L (H1 FY27)",
        "Interim Consolidated Results · Figures in ₹ Crore · H1 FY26 vs H1 FY27",
        ["Line Item", "H1 FY26 (₹ Cr)", "H1 FY27 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_pnl, 5, ["Revenue from Operations", 507558, 644711, "YoY +27.02%"], number_format="#,##0")
    _write_row(ws_pnl, 6, ["Other Income", 8200, 9100, "Treasury & investments"], number_format="#,##0")
    _write_row(ws_pnl, 7, ["Profit Before Tax (PBT)", 59800, 71246, "Consolidated"], number_format="#,##0")
    _write_row(ws_pnl, 8, ["Tax Expense", 15200, 18500, "Current & deferred"], number_format="#,##0")
    _write_row(ws_pnl, 9, ["Profit After Tax (PAT)", "=B7-B8", "=C7-C8", "PAT 52,746 Cr"], is_total=True, number_format="#,##0")

    ws_cf = wb.create_sheet("CashFlow")
    _style_sheet_frame(
        ws_cf,
        "Reliance Industries Limited — Consolidated Cash Flow (H1 FY27)",
        "Figures in ₹ Crore · H1 FY26 vs H1 FY27",
        ["Cash Flow Item", "H1 FY26 (₹ Cr)", "H1 FY27 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_cf, 5, ["PBT & Non-Cash Adjustments", 92500, 111555, "EBITDA proxy"], number_format="#,##0")
    _write_row(ws_cf, 6, ["Working Capital & Taxes Paid", -14200, -18500, "Cash taxes & WC"], number_format="#,##0")
    _write_row(ws_cf, 7, ["Operating Cash Flow (OCF)", "=SUM(B5:B6)", "=SUM(C5:C6)", "OCF/PAT 1.76x"], is_total=True, number_format="#,##0")

    ws_bs = wb.create_sheet("BalanceSheet")
    _style_sheet_frame(
        ws_bs,
        "Reliance Industries Limited — Consolidated Balance Sheet",
        "Figures in ₹ Crore · Sep-2025 vs Sep-2026 (H1 FY27)",
        ["Balance Sheet Item", "Sep-2025 (₹ Cr)", "Sep-2026 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_bs, 5, ["Property, Plant & Equipment", 940000, 1020000, "O2C, Jio, Retail"], number_format="#,##0")
    _write_row(ws_bs, 6, ["Capital Work-in-Progress", 260000, 280000, "New Energy"], number_format="#,##0")
    _write_row(ws_bs, 7, ["Intangibles & Other Non-Current", 385000, 410000, "Spectrum & goodwill"], number_format="#,##0")
    _write_row(ws_bs, 8, ["Total Non-Current Assets", "=SUM(B5:B7)", "=SUM(C5:C7)", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 9, ["Cash & Marketable Securities", 198000, 225469, "Liquid treasury"], number_format="#,##0")
    _write_row(ws_bs, 10, ["Trade Receivables", 44903, 59564, "YoY +32.65%"], number_format="#,##0")
    _write_row(ws_bs, 11, ["Inventories & Other Current Assets", 248000, 280000, "Working capital"], number_format="#,##0")
    _write_row(ws_bs, 12, ["Total Current Assets", "=SUM(B9:B11)", "=SUM(C9:C11)", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 13, ["Total Assets", "=B8+B12", "=C8+C12", "Exact footing"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 15, ["Share Capital & Reserves", 930000, 1000000, "Total Equity"], number_format="#,##0")
    _write_row(ws_bs, 16, ["Total Equity", "=B15", "=C15", "D/E denominator"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 18, ["Borrowings (On-BS)", 320000, 340000, "D/E 0.340x excl. leases"], number_format="#,##0")
    _write_row(ws_bs, 19, ["Ind AS 116 Lease Liabilities", 16500, 18000, "D/E 0.358x incl. leases"], number_format="#,##0")
    _write_row(ws_bs, 20, ["Trade Payables & Other Liabilities", 809403, 917033, "Operating liabilities"], number_format="#,##0")
    _write_row(ws_bs, 21, ["Total Liabilities", "=SUM(B18:B20)", "=SUM(C18:C20)", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 22, ["Total Equity & Liabilities", "=B16+B21", "=C16+C21", "Balances exactly"], is_total=True, number_format="#,##0")

    wb.save(xlsx_path)

    styles = _build_pdf_styles()
    doc = SimpleDocTemplate(str(pdf_path), pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.8 * cm, bottomMargin=2.0 * cm, title="Reliance Industries Limited — H1 FY27 Stress-Test Packet")
    story: List[Any] = [
        Paragraph("CONSOLIDATED INTERIM FILING · STRESS-TEST PACKET", styles["brand"]),
        Paragraph("Reliance Industries Limited", styles["title"]),
        Paragraph("Unaudited Consolidated Financial Results — H1 FY27 (₹ Crore)", styles["subtitle"]),
        Paragraph("Consolidated Balance Sheet", styles["h2"]),
        Paragraph("Total Assets as at H1 FY27 equaled ₹22,75,033 Cr, footing exactly to the sum of underlying Balance Sheet asset categories (₹0 Cr gap).", styles["quote"]),
        _make_pdf_table([
            ["Metric (₹ Cr)", "Sep-2025 / H1 FY26", "Sep-2026 / H1 FY27"],
            ["Revenue from Operations", "5,07,558", "6,44,711"],
            ["Profit After Tax (PAT)", "44,600", "52,746"],
            ["Operating Cash Flow (OCF)", "78,300", "93,055"],
            ["Trade Receivables", "44,903", "59,564"],
            ["Total Assets", "20,75,903", "22,75,033"],
        ], [8.0 * cm, 4.4 * cm, 4.4 * cm]),
        PageBreak(),
        Paragraph("Consolidated Cash Flow Highlights (H1 FY27)", styles["h2"]),
        Paragraph("Operating cash flow reached ₹93,055 Cr during H1 FY27 against consolidated PAT of ₹52,746 Cr, reflecting a 1.76x cash conversion ratio.", styles["quote"]),
        Paragraph("Working Capital & Revenue Summary", styles["h3"]),
        Paragraph("Trade receivables stood at ₹59,564 Cr (Sep-2025: ₹44,903 Cr, +32.65% YoY) while Revenue from Operations rose to ₹6,44,711 Cr (H1 FY26: ₹5,07,558 Cr, +27.02% YoY), a +5.63 pts divergence.", styles["quote"]),
        PageBreak(),
        Paragraph("Note 7 — Borrowings, Leases & Interim Disclosure Scope", styles["h2"]),
        Paragraph("On-balance-sheet borrowings stand at ₹3,40,000 Cr and Ind AS 116 lease liabilities stand at ₹18,000 Cr against Total Equity of ₹10,00,000 Cr (D/E 0.340x excl. leases; 0.358x incl. leases). A complete annual debt & off-balance-sheet guarantee footnote table is not included in this interim quarterly filing.", styles["quote"]),
        PageBreak(),
        Paragraph("Note 9 — Interim Disclosure Exclusions", styles["h2"]),
        Paragraph("Full Ind AS 24 related-party transaction totals are published only in the audited Annual Report and are not included in this interim H1 filing.", styles["quote"]),
    ]
    doc.build(story, onFirstPage=lambda c, d: _draw_page_footer(c, d, "Reliance Industries Limited"), onLaterPages=lambda c, d: _draw_page_footer(c, d, "Reliance Industries Limited"))
    return xlsx_path, pdf_path


def _build_sample_planted_error_packet(output_dir: Path) -> Tuple[Path, Path]:
    """Generate Sample (Planted ₹250 Cr Error) calibrated mixed-verdict packet."""
    meta = config.SAMPLE_PACKETS["sample_planted_error"]
    xlsx_path = output_dir / meta["xlsx_filename"]
    pdf_path = output_dir / meta["pdf_filename"]

    wb = openpyxl.Workbook()
    ws_pnl = wb.active
    ws_pnl.title = "PnL"
    _style_sheet_frame(
        ws_pnl,
        "Meridian Industrial Demo Ltd — Statement of Profit & Loss",
        "Calibrated Benchmark Packet · Figures in ₹ Crore · FY25 vs FY26",
        ["Line Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_pnl, 5, ["Revenue from Operations", 10000, 11000, "YoY +10.0%"], number_format="#,##0")
    _write_row(ws_pnl, 6, ["Other Income", 200, 240, "Interest"], number_format="#,##0")
    _write_row(ws_pnl, 7, ["Profit Before Tax (PBT)", 1200, 1350, "Computed"], number_format="#,##0")
    _write_row(ws_pnl, 8, ["Tax Expense", 300, 350, "Current tax"], number_format="#,##0")
    _write_row(ws_pnl, 9, ["Profit After Tax (PAT)", "=B7-B8", "=C7-C8", "PAT 1,000 Cr"], is_total=True, number_format="#,##0")

    ws_cf = wb.create_sheet("CashFlow")
    _style_sheet_frame(
        ws_cf,
        "Meridian Industrial Demo Ltd — Cash Flow Statement",
        "Calibrated Benchmark Packet · Figures in ₹ Crore · FY25 vs FY26",
        ["Cash Flow Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_cf, 5, ["PBT & Non-Cash Adjustments", 1320, 1400, "Depreciation"], number_format="#,##0")
    _write_row(ws_cf, 6, ["Working Capital & Taxes Paid", -520, -850, "Receivables drag"], number_format="#,##0")
    _write_row(ws_cf, 7, ["Operating Cash Flow (OCF)", "=SUM(B5:B6)", "=SUM(C5:C6)", "OCF/PAT 0.55x (Watch)"], is_total=True, number_format="#,##0")

    ws_bs = wb.create_sheet("BalanceSheet")
    _style_sheet_frame(
        ws_bs,
        "Meridian Industrial Demo Ltd — Balance Sheet (Planted ₹250 Cr Error)",
        "Figures in ₹ Crore · FY25 vs FY26 (Total Assets FY26 hardcoded +₹250 Cr)",
        ["Balance Sheet Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Note / Ref"],
        [40, 16, 16, 26],
    )
    _write_row(ws_bs, 5, ["Property, Plant & Equipment", 5800, 6200, "Net block"], number_format="#,##0")
    _write_row(ws_bs, 6, ["Capital Work-in-Progress", 1600, 1800, "Projects"], number_format="#,##0")
    _write_row(ws_bs, 7, ["Other Non-Current Assets", 1400, 1500, "Long-term advances"], number_format="#,##0")
    _write_row(ws_bs, 8, ["Total Non-Current Assets", "=SUM(B5:B7)", "=SUM(C5:C7)", "Sum = 9,500 Cr"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 9, ["Cash & Bank Balances", 1700, 1680, "Liquid cash"], number_format="#,##0")
    _write_row(ws_bs, 10, ["Trade Receivables", 2000, 2720, "YoY +36.0%"], number_format="#,##0")
    _write_row(ws_bs, 11, ["Inventories & Other Current", 1100, 1100, "Working capital"], number_format="#,##0")
    _write_row(ws_bs, 12, ["Total Current Assets", "=SUM(B9:B11)", "=SUM(C9:C11)", "Sum = 5,500 Cr"], is_total=True, number_format="#,##0")
    # Intentional planted cross-footing discrepancy: C13 hardcoded to 15,250 vs true 15,000
    _write_row(ws_bs, 13, ["Total Assets", "=B8+B12", 15250, "Planted +250 Cr error"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 15, ["Share Capital & Reserves", 6800, 7500, "Total Equity"], number_format="#,##0")
    _write_row(ws_bs, 16, ["Total Equity", "=B15", "=C15", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 18, ["Balance Sheet Debt", 2300, 2400, "vs Note 14 ₹2,425 Cr"], number_format="#,##0")
    _write_row(ws_bs, 19, ["Trade Payables & Provisions", 4500, 5100, "Current liabilities"], number_format="#,##0")
    _write_row(ws_bs, 20, ["Total Liabilities", "=SUM(B18:B19)", "=SUM(C18:C19)", "Subtotal"], is_total=True, number_format="#,##0")
    _write_row(ws_bs, 21, ["Total Equity & Liabilities", "=B16+B20", "=C16+C20", "True sum = 15,000 Cr"], is_total=True, number_format="#,##0")

    ws_sch = wb.create_sheet("Schedules")
    _style_sheet_frame(
        ws_sch,
        "Meridian Industrial Demo Ltd — Related-Party Schedule",
        "Ind AS 24 Disclosures · Figures in ₹ Crore",
        ["Disclosure Line Item", "FY25 (₹ Cr)", "FY26 (₹ Cr)", "Reference"],
        [40, 16, 16, 26],
    )
    _write_row(ws_sch, 5, ["Routine Associate Sales", 580, 660, "Arm's length"], number_format="#,##0")
    _write_row(ws_sch, 6, ["Related-Party Transactions Total", "=B5", "=C5", "6.0% of Revenue"], is_total=True, number_format="#,##0")
    wb.save(xlsx_path)

    styles = _build_pdf_styles()
    doc = SimpleDocTemplate(str(pdf_path), pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.8 * cm, bottomMargin=2.0 * cm, title="Sample (Planted ₹250 Cr Error) Evidence Packet")
    story: List[Any] = [
        Paragraph("CALIBRATED FORENSIC BENCHMARK · PLANTED ERROR PACKET", styles["brand"]),
        Paragraph("Meridian Industrial Demo Ltd", styles["title"]),
        Paragraph("Annual Filing FY26 — Planted ₹250 Cr Total Assets Discrepancy (₹ Crore)", styles["subtitle"]),
        Paragraph("Balance Sheet (Reported Summary)", styles["h2"]),
        Paragraph("Reported Total Assets printed as ₹15,250 Cr vs underlying component sum of ₹15,000 Cr (Non-Current Assets ₹9,500 Cr + Current Assets ₹5,500 Cr), a ₹250 Cr gap.", styles["quote"]),
        _make_pdf_table([
            ["Line Item (₹ Cr)", "FY25", "FY26"],
            ["Total Non-Current Assets", "8,800", "9,500"],
            ["Total Current Assets", "4,800", "5,500"],
            ["Computed Asset Sum", "13,600", "15,000"],
            ["Reported Total Assets (Planted Error)", "13,600", "15,250"],
        ], [8.6 * cm, 4.1 * cm, 4.1 * cm]),
        PageBreak(),
        Paragraph("Cash Flow Highlights", styles["h2"]),
        Paragraph("Operating cash flow of ₹550 Cr lagged net profit after tax of ₹1,000 Cr in FY26, producing a 0.55x cash conversion ratio.", styles["quote"]),
        Paragraph("Receivables Aging Note", styles["h3"]),
        Paragraph("Trade receivables rose +36.0% YoY from ₹2,000 Cr to ₹2,720 Cr while revenue increased +10.0% YoY from ₹10,000 Cr to ₹11,000 Cr (+26.0 pts divergence).", styles["quote"]),
        PageBreak(),
        Paragraph("Note 14 — Debt Reconciliation", styles["h2"]),
        Paragraph("Total debt including ancillary lease commitments disclosed in Note 14 amounts to ₹2,425 Cr versus ₹2,400 Cr reported on the Balance Sheet (₹25 Cr / 1.042% variance).", styles["quote"]),
        PageBreak(),
        Paragraph("Note 18 — Related-Party Transactions", styles["h2"]),
        Paragraph("Total related-party transactions for FY26 amounted to ₹660 Cr, or 6.0% of revenue (₹11,000 Cr).", styles["quote"]),
    ]
    doc.build(story, onFirstPage=lambda c, d: _draw_page_footer(c, d, "Meridian Industrial Demo Ltd"), onLaterPages=lambda c, d: _draw_page_footer(c, d, "Meridian Industrial Demo Ltd"))
    return xlsx_path, pdf_path


@log_function_call
def generate_all_samples(output_dir: Path | None = None) -> List[Path]:
    """Generate 3 primary verified packets in `backend/data/` and 2 secondary in `backend/samples/`."""
    import json
    from backend.checks import run_verified_packet_checks

    samples_target = output_dir or config.SAMPLES_DIR
    data_target = config.DATA_DIR
    samples_target.mkdir(parents=True, exist_ok=True)
    data_target.mkdir(parents=True, exist_ok=True)

    # Secondary extra packets (preserved in backend/samples/)
    apex_xlsx, apex_pdf = generate_apexnova_packet(samples_target)
    veritas_xlsx, veritas_pdf = generate_veritas_packet(samples_target)

    # Primary verified packets (created in backend/data/)
    infy_xlsx, infy_pdf = _build_infosys_packet(data_target)
    ril_xlsx, ril_pdf = _build_reliance_packet(data_target)
    sample_xlsx, sample_pdf = _build_sample_planted_error_packet(data_target)

    # Persist machine-readable manifest of verified packet expected verdicts
    manifest = {}
    for sid in ("infosys_9m_fy26", "reliance_h1_fy27", "sample_planted_error", "apexnova_fy26", "veritas_fy26"):
        payload = run_verified_packet_checks(sid)
        manifest[sid] = {
            "company_name": payload.company_name,
            "overall_verdict": payload.executive_summary.overall_verdict,
            "counts": {
                "pass": payload.executive_summary.pass_count,
                "watch": payload.executive_summary.watch_count,
                "red_flag": payload.executive_summary.red_flag_count,
                "needs_source": payload.executive_summary.needs_source_count,
            },
            "checks": {c.check_id: {"status": c.status, "headline": c.headline_metric} for c in payload.checks},
        }
    manifest_path = data_target / "verified_packets.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    created = [
        infy_xlsx, infy_pdf,
        ril_xlsx, ril_pdf,
        sample_xlsx, sample_pdf,
        apex_xlsx, apex_pdf,
        veritas_xlsx, veritas_pdf,
        manifest_path,
    ]
    for p in created:
        logger.info("Generated packet file: %s (%d bytes)", p, p.stat().st_size)
    return created


if __name__ == "__main__":
    generate_all_samples()
