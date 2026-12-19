# AuditTrace AI — System Architecture & Design

**AuditTrace AI** is a Neuro-Symbolic Financial Filing Verification Agent built for the Gemini 4 Sprints Pune hackathon (Finance theme). Analysts and investors upload a paired corporate filing packet—a narrative **PDF financial report** and a raw **Excel financial workbook (`.xlsx`)**—and receive five forensic verification checks backed by deterministic Python execution, exact Excel cell coordinates, and verbatim PDF page citations.

> **Golden Rule:** AI plans and maps claims; **deterministic Python computes every number**. No financial math is guessed in prose.

---

## 1. End-to-End Architecture

```mermaid
flowchart LR
    UI["React + Vite + Tailwind Frontend\n(Institutional Fintech Workspace)"]
    API["FastAPI Backend\n(/api/audit/stream · /api/followup)"]
    XLS["excel_parser.py\nopenpyxl + pandas + formula eval\nCell Index & Cross-Footing"]
    PDF["pdf_parser.py\npdfplumber / pypdf\n[Page N] & Disclosure Index"]
    S1["Stage 1: Gemini 4 Neon\nthinking_level='high'\ncode_execution sandbox (store=True)"]
    S2["Stage 2: Gemini 4 Hydrogen\nthinking_level='low'\nStrict JSON response_format"]
    S3["Stage 3: Stateful Follow-Up\nprevious_interaction_id\ncode_execution sandbox"]

    UI -- "PDF + .xlsx or sample_id" --> API
    API --> XLS
    API --> PDF
    XLS -- "Cell coordinates + pre-audit" --> S1
    PDF -- "Page-indexed footnotes" --> S1
    S1 -- "Python code, stdout, quotes,\ninteraction_id" --> S2
    S2 -- "Validated AuditReport JSON" --> API
    API -- "SSE: trace / report / done" --> UI
    UI -- "{ interaction_id, question }" --> API
    API --> S3
    S3 -- "FollowUpResponse + Python stdout" --> UI
```

### Why Neuro-Symbolic?
1. **Cell-Coordinate Grounding (`excel_parser.py`):** Every workbook cell is indexed as `SheetName!CellRef` with both its raw formula (`=SUM(C5:C9)`) and its evaluated numeric value. A deterministic formula evaluator resolves `SUM`, `AVERAGE`, cross-sheet references (`Schedules!C11`), and arithmetic so workbooks without Excel-cached formula values still compute accurately.
2. **Page-Indexed Footnote Grounding (`pdf_parser.py`):** Extracts text preserving explicit `[Page N]` markers and indexes key disclosure sections (Debt & Leases, Related-Party Transactions, Contingent Liabilities, Working Capital & Cash Flow).
3. **Sandboxed Python Execution (`gemini_agent.py`):** Uses the official `google-genai` **Interactions API** (`client.interactions.create`) with `tools=[{"type": "code_execution"}]` so every ratio, YoY delta, DSO spike, and Debt-to-Equity adjustment runs in deterministic Python.
4. **Structured Scorecard Synthesis:** Converts verified execution outputs into a strict Pydantic-validated `AuditReport` JSON schema via `gemini-4-hydrogen` (`thinking_level="low"`), while deterministically reconciling summary counts and guaranteeing deterministic cross-footing discrepancies are never dropped.
5. **Stateful Drill-Down:** Chains follow-up questions to Stage 1's `interaction.id` via `previous_interaction_id`, re-specifying interaction-scoped `tools`, `system_instruction`, and `generation_config`, so analysts can ask ad-hoc recalculations without re-uploading files.

---

## 2. Five Forensic Checks & Thresholds

All thresholds live centrally in `backend/config.py` (`FORENSIC_THRESHOLDS`).

| # | Check ID | What Deterministic Python Computes | Pass | Watch | Red Flag |
|---|----------|--------------------------------------|------|-------|----------|
| 1 | `cash_conversion` | PAT YoY %, OCF YoY %, OCF/PAT ratio | `OCF/PAT >= 0.85` and no severe divergence | `0.65 <= OCF/PAT < 0.85` or YoY gap > 15 pp | `OCF/PAT < 0.65` or PAT > 0% while OCF < 0% (paper profits) |
| 2 | `receivables_divergence` | Revenue YoY %, Trade Receivables YoY %, DSO (days) & YoY DSO delta | Receivables gap <= 10 pp and DSO spike <= 8 days | Gap 10–25 pp or DSO spike 8–18 days | Gap > 25 pp or DSO spike > 18 days |
| 3 | `footnote_reconciliation` | Reported Balance Sheet debt vs. PDF footnote debt/leases/contingent obligations | Unrecognized variance <= ₹5 Cr (or <= 2% of debt) | Variance ₹5–25 Cr or 2%–10% | Variance > ₹25 Cr or > 10% of reported debt |
| 4 | `related_party_exposure` | Total related-party sales/transactions ÷ Total Revenue × 100 | < 5.0% of revenue | 5.0%–10.0% of revenue | >= 10.0% of revenue |
| 5 | `cross_footing_audit` | Programmatic re-summation of every Excel `=SUM(...)` / `Total` / `Subtotal` row vs. contiguous line items above it | All variances <= ₹0.01 | N/A | Any discrepancy > ₹0.01 |

---

## 3. Repository Structure

```text
audit-trace/
├── .env.example                 # Template env vars (no secrets)
├── .gitignore                   # Protects .env, .venv, uploads, dist
├── Design.md                    # This architecture & contract doc
├── backend/
│   ├── __init__.py
│   ├── config.py                # Centralized models, thinking levels, thresholds, sample registry
│   ├── logger.py                # Structured INFO logger + base64/secret sanitizer + decorators
│   ├── schemas.py               # Pydantic v2 request/response & structured output schemas
│   ├── excel_parser.py          # openpyxl + pandas cell index, formula eval, cross-footing audit
│   ├── pdf_parser.py            # pdfplumber/pypdf page-indexed extractor & disclosure matcher
│   ├── gemini_agent.py          # google-genai Interactions API (3 stages + retry/fallback)
│   ├── main.py                  # FastAPI server, CORS, SSE streaming, follow-up endpoints
│   ├── requirements.txt         # Python dependencies (google-genai >= 3.8.0)
│   ├── scripts/
│   │   ├── __init__.py
│   │   └── generate_samples.py  # Generates ApexNova (anomalies) & Veritas (clean) packets
│   ├── samples/                 # Generated sample PDFs + .xlsx workbooks
│   └── tests/
│       └── test_backend.py      # Parser, schema, mocked Interactions API, and FastAPI tests
└── frontend/                    # (Step 3) React + TypeScript + Vite + Tailwind CSS dashboard
```

---

## 4. Backend API Contracts

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/health` | Service health, configured models, and whether `GEMINI_API_KEY` is configured (boolean only, never returns the key). |
| `GET` | `/api/samples` | Lists built-in demo filing packets (`apexnova_fy26`, `veritas_fy26`) with download links and suggested follow-up prompts. |
| `GET` | `/api/samples/{sample_id}/{file_type}` | Downloads the sample `pdf` or `xlsx` file. |
| `POST` | `/api/audit/stream` | Multipart form accepting either `sample_id` OR both `pdf_file` and `xlsx_file`. Streams Server-Sent Events (`text/event-stream`). |
| `POST` | `/api/followup` | Accepts JSON `{ "interaction_id": "...", "question": "..." }` and returns verified `FollowUpResponse` with fresh Python stdout and citations. |

### SSE Event Format (`POST /api/audit/stream`)
Each SSE frame uses `event: <type>` and `data: <json>`:
- `trace` — `AuditTraceStep`: `{ step_id, stage, label, status, detail, timestamp, duration_ms }`
- `report` — Complete `AuditReport`: `{ audit_id, interaction_id, company_name, fiscal_period, currency_unit, executive_summary, checks[5], trace_steps, ... }`
- `error` — `{ code, message, detail }`
- `done` — `{ audit_id, interaction_id }`

---

## 5. Observability, Retry & Fallback Design

- **Telemetry (`backend/logger.py`):** Logs all function calls (`@log_function_call` with sanitized arguments and duration) and every `client.interactions.create` call (stage, model, config, prompt char count, `interaction_id`, latency, token usage, step types, and truncated output preview) at `INFO` level. Recursively redacts any API keys and strips raw base64/binary inline blobs.
- **Retry & Exponential Backoff (`backend/gemini_agent.py`):** Retries transient status codes (`429`, `500`, `502`, `503`, `504`) up to `API_MAX_RETRIES` (default `4`) with exponential backoff and jitter.
- **Graceful Fallback:** If retries exhaust on the primary model (`gemini-4-neon` or `gemini-4-hydrogen`), falls back automatically to `FALLBACK_MODEL` (`gemini-helium`) and logs the fallback event at `WARNING` level.
- **Interactions API Compliance:** Uses `google-genai >= 3.8.0` and `client.interactions.create()` exclusively. Never passes deprecated SDK calls (`google-generativeai`, `generate_content`), deprecated models (`gemini-4-argon`, `gemini-2.5-*`), or unsupported sampling params (`temperature`, `top_p`, `top_k`, `thinking_budget`).

---

## 6. Sample Test Packets

Generated deterministically by `python -m backend.scripts.generate_samples`:

1. **ApexNova Industrials Ltd (FY26)** — *Red-Flag Demo Case (`apexnova_fy26`)*
   - Cash Conversion: PAT `+26.0%` (`₹250.0 → ₹315.0 Cr`) vs. OCF `-12.0%` (`₹225.0 → ₹198.0 Cr`), OCF/PAT `0.63x` → **Red Flag**
   - Receivables Divergence: Revenue `+14.0%` (`₹2,100.0 → ₹2,394.0 Cr`) vs. Receivables `+58.0%` (`₹400.0 → ₹632.0 Cr`), DSO `69.5 → 96.4 days` (`+26.8 days`) → **Red Flag**
   - Footnote Reconciliation: Balance Sheet debt `₹475.0 Cr` (D/E `0.38x`) vs. PDF Note 14 (Page 3) disclosing `₹185.0 Cr` off-balance-sheet liabilities (`₹125.0 Cr` Ind AS 116 lease obligations + `₹60.0 Cr` guaranteed SPV borrowing) → **Red Flag**
   - Related-Party Exposure: PDF Note 18 (Page 4) & `Schedules` disclose `₹464.4 Cr` related-party sales = `19.40%` of revenue → **Red Flag**
   - Cross-Footing Audit: `Schedules!C11` uses faulty formula `=SUM(C5:C9)` (`₹610.0 Cr`), omitting `Schedules!C10` (`₹64.0 Cr` Miscellaneous & Legal Expenses); true sum `₹674.0 Cr` (`-₹64.0 Cr` understatement) → **Red Flag**

2. **Veritas Precision Systems Ltd (FY26)** — *Clean Control Case (`veritas_fy26`)*
   - All five forensic checks reconcile cleanly with zero discrepancies (**5/5 Pass**), demonstrating that AuditTrace AI avoids false positives.

---

## 7. Frontend UI Architecture (`/frontend`)

Built with **React 19 + TypeScript + Vite + Tailwind CSS v4** (`lucide-react` icons), proxied to FastAPI via `/api` (300s proxy timeout for high-thinking SSE streams) and served directly from FastAPI in production Cloud Run containers when `frontend/dist` exists.

- **Aesthetic:** Institutional fintech editorial — warm off-white canvas (`#FAF9F6`), white surface cards (`#FFFFFF`) with hairline slate borders (`#E2E8F0`), deep slate typography (`#0F172A`), forensic emerald (`#047857`) for Pass, amber (`#B45309`) for Watch, crimson (`#B91C1C`) for Red Flag, paired with **Plus Jakarta Sans** + **JetBrains Mono** (`tabular-nums`).
- **Modular Components (`frontend/src/`):**
  1. `types/audit.ts` — Exact TypeScript mirrors of `backend/schemas.py`.
  2. `api/client.ts` — Typed REST client + chunk-safe SSE parser for `POST /api/audit/stream`.
  3. `components/Header.tsx` — Compact single-line header (`AuditTrace AI`, live model architecture label, API readiness indicator).
  4. `components/UploadAndSampleBar.tsx` — Dual PDF + `.xlsx` drag-and-drop upload zones, primary `Run forensic audit` CTA, 1-click `ApexNova FY26 (Anomalies)` & `Veritas FY26 (Clean)` demo triggers, and sample file downloads.
  5. `components/AgentTracePanel.tsx` — Collapsible live SSE execution timeline with timestamps, semantic status icons, and step durations.
  6. `components/ExecutiveSummaryStrip.tsx` — Overall verdict, tabular Pass/Watch/Red Flag counts, headline, key risks, and session `interaction_id`.
  7. `components/ScorecardGrid.tsx` — Responsive 5-check Forensic Scorecard Grid with `Inspect proof →` triggers.
  8. `components/ProofDrawer.tsx` — Slide-over verification drawer displaying syntax-styled Python code + Copy button + `stdout`, `Sheet!Cell` chips + value/formula table, and `Page N` verbatim PDF quotes.
  9. `components/FollowUpPanel.tsx` — Stateful drill-down Q&A anchored to `previous_interaction_id` (chains across turns) with 3 clickable suggested prompts, clean markdown rendering, inline Python code/stdout, and citation chips.

---

## 8. Live End-to-End Verification Benchmark (`apexnova_fy26`)

| Stage | Model | Config | Latency | Outcome |
|-------|-------|--------|---------|---------|
| Ingestion (Excel) | `openpyxl` + formula eval | deterministic | `56.5 ms` | 296 cells, 22 totals, 1 cross-footing defect (`Schedules!C11`, `-₹64.00 Cr`) |
| Ingestion (PDF) | `pdfplumber` | page-indexed | `261.1 ms` | 4 pages, 24 disclosure hits (Notes 14 & 18) |
| Stage 1 (Planner) | `gemini-4-neon` | `thinking_level="high"`, `code_execution`, `store=True` | `98.4 s` | Persistent `interaction_id`, Python sandbox execution across all 5 checks |
| Stage 2 (Formatter) | `gemini-4-hydrogen` | `thinking_level="low"`, JSON schema | `26.3 s` | Validated `AuditReport`: `0 Pass · 0 Watch · 5 Red Flag` |
| Stage 3 (Follow-Up) | `gemini-4-neon` | `previous_interaction_id`, `code_execution` | `29.0 s` | Debt-to-Equity `0.38x → 0.48x` (Note 14a leases), `0.53x` (incl. Note 14b SPV) |
