# AuditTrace AI

**Neuro-Symbolic Financial Filing Verification Agent** built for the **Gemini 4 Sprints Pune** hackathon (Finance theme).

Analysts and investors upload two paired corporate documents—a narrative **PDF financial report** (Quarterly Result, Annual Report, or DRHP) and a raw **Excel financial workbook (`.xlsx`)**—and AuditTrace AI runs **five forensic checks** backed by sandboxed Python execution, exact Excel cell coordinates, and verbatim PDF page citations.

> **Golden Rule:** AI plans and maps claims; **deterministic Python computes every number**.

---

## Five Forensic Verification Checks

1. **Cash Conversion** — Net Profit (PAT) YoY growth vs. Operating Cash Flow (OCF) YoY growth & OCF/PAT ratio (flags paper profits).
2. **Receivables Divergence** — Trade Receivables YoY growth vs. Revenue YoY growth & Days Sales Outstanding (DSO) spike.
3. **Footnote-to-Table Reconciliation** — Cross-checks off-balance-sheet debt, Ind AS 116 lease liabilities, SPV guarantees, and contingent liabilities in PDF footnotes against Excel Balance Sheet debt cells.
4. **Related-Party Exposure** — Computes Ind AS 24 related-party sales as a % of total revenue and flags concentration risk.
5. **Cross-Footing Audit** — Programmatically re-sums Excel `=SUM(...)` and subtotal/total rows against contiguous line items above them to catch omitted cells.

Every finding renders as a **Pass / Watch / Red Flag** card backed by a slide-over **Proof Drawer** showing executed Python code & `stdout`, exact `Sheet!Cell` coordinates with formulas, and `[Page N]` verbatim PDF quotes. Users can then run **stateful follow-up recalculations** via `previous_interaction_id` without re-uploading files.

---

## Live End-to-End Verification Results

Verified live against the official `google-genai` **Interactions API** (`client.interactions.create`) on `apexnova_fy26`:

- **Stage 1 (`gemini-4-neon`, `thinking_level="high"`, `code_execution`, `store=True`):** 98.3s — executed sandboxed Python verification across all 5 checks and returned a persistent `interaction_id`.
- **Stage 2 (`gemini-4-hydrogen`, `thinking_level="low"`, strict JSON `response_format`):** 26.3s — produced validated `AuditReport` (`0 Pass · 0 Watch · 5 Red Flag`) with exact citations (`PnL!C16`, `CashFlow!C9`, `BalanceSheet!C11`, `BalanceSheet!C20`, `BalanceSheet!C21`, `Schedules!C11`, `Schedules!C10`, PDF Pages 2–4).
- **Stage 3 (`/api/followup` via `previous_interaction_id`):** 29.0s — executed fresh Python recalculation for Debt-to-Equity including Note 14 lease obligations (`0.38x → 0.48x` with leases, `0.53x` including SPV guarantees).

---

## Windows PowerShell Quick Start

### 1. Configure Environment
```powershell
Copy-Item .env.example .env
notepad .env
```
Set your `GEMINI_API_KEY` inside `.env` (already ignored by `.gitignore`).

### 2. Backend Setup (Python 3.11+)
```powershell
python -m venv .venv
.venv\Scripts\pip install -r backend/requirements.txt
.venv\Scripts\python -m backend.scripts.generate_samples
```

### 3. Run Backend Tests
```powershell
.venv\Scripts\python -m pytest -v backend/tests/test_backend.py
```

### 4. Start the FastAPI Backend
```powershell
.venv\Scripts\python -m uvicorn backend.main:app --reload --port 8000
```
Health check: `http://127.0.0.1:8000/api/health`

### 5. Start the React + Vite Frontend (new PowerShell window)
```powershell
cd frontend
npm install
npm run dev
```
Open: `http://localhost:5173`

Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000` with a 300-second timeout for live SSE streams.

---

## Built-In Demo Filing Packets

- **ApexNova Industrials Ltd (FY26)** — *Red-Flag Demo Case*: 5 intentional verifiable anomalies (OCF/PAT `0.63x`, Receivables `+58.0%` vs Revenue `+14.0%`, `₹185.0 Cr` off-balance-sheet obligations in Note 14, `19.4%` related-party sales, and faulty `Schedules!C11` `=SUM(C5:C9)` omitting `Schedules!C10`).
- **Veritas Precision Systems Ltd (FY26)** — *Clean Control Case*: fully reconciled across all 5 checks (`5/5 Pass`) with zero cross-footing discrepancies.

Both packets are downloadable directly from the UI or `/api/samples/{sample_id}/{pdf|xlsx}`.

---

## Google Cloud Run Deployment (Multi-Stage Dockerfile)

The root `Dockerfile` builds the Vite frontend into `/app/frontend/dist`, installs the Python backend, generates sample packets, and serves both the API and SPA from a single container port (`$PORT`, defaulting to `8080`).

### Build & Run Locally with Docker
```powershell
docker build -t audit-trace-ai .
docker run --rm -p 8080:8080 --env-file .env audit-trace-ai
```

### Deploy to Google Cloud Run
```powershell
gcloud run deploy audit-trace-ai `
  --source . `
  --region asia-south1 `
  --allow-unauthenticated `
  --timeout 300 `
  --set-env-vars "PLANNER_MODEL=gemini-4-neon,FORMATTER_MODEL=gemini-4-hydrogen,FALLBACK_MODEL=gemini-helium" `
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

---

## Project Layout

- `backend/` — FastAPI server, centralized `config.py`, observability `logger.py`, Pydantic `schemas.py`, `excel_parser.py`, `pdf_parser.py`, `gemini_agent.py` (Interactions API), sample generator, and `pytest` suite.
- `frontend/` — React 19 + TypeScript + Vite + Tailwind CSS v4 institutional fintech dashboard.
- `Design.md` — Architecture diagram, API contracts, thresholds, and component specifications.
