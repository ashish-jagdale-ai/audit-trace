# AuditTrace AI

**Live Demo:** [https://audittrace-828902649794.asia-south1.run.app/](https://audittrace-828902649794.asia-south1.run.app/)

**Neuro-Symbolic Financial Filing Verification Agent** built for the **Gemini 4 Sprints Pune** hackathon (Finance theme).

Analysts and investors pair a corporate **PDF financial report** (Quarterly Result, Annual Report, or DRHP) with its **Excel financial workbook (`.xlsx`)**. AuditTrace AI executes **five forensic checks** with deterministic Python math, exact `Sheet!Cell` coordinates and formulas, and verbatim `[Page N]` PDF quotes.

> **Golden Rule:** AI plans and maps claims; **deterministic Python computes every number**.

---

## Five Forensic Verification Checks

| Check | Formula | Calibrated Thresholds |
| --- | --- | --- |
| **Cash Conversion** | `OCF / PAT` | Pass `≥ 0.80x` · Watch `0.50x` to `< 0.80x` · Red Flag `< 0.50x` |
| **Receivables Divergence** | `Rec YoY% − Rev YoY%` | Pass `≤ +10.0 pts` · Watch `> +10.0` to `≤ +30.0 pts` · Red Flag `> +30.0 pts` |
| **Footnote Debt Recon.** | `\|Note − BS\| / BS Debt` | Pass `≤ 1.00%` · Watch `> 1.00%` to `≤ 5.00%` · Red Flag `> 5.00%` |
| **Related-Party Exposure** | `RPT / Revenue` | Pass `≤ 10.0%` · Watch `> 10.0%` to `≤ 15.0%` · Red Flag `> 15.0%` |
| **Cross-Footing Audit** | `\|Reported − Computed\|` | Pass `= ₹0 Cr` · Red Flag `> ₹0 Cr` |

- **Missing Disclosure Rule:** When a required footnote or schedule is absent from a filing (for example, interim quarterly filings without full annual debt/RPT schedules), AuditTrace AI returns **`Needs source`** instead of guessing or defaulting to `0`.
- **Proof Drawer:** Every verdict links to executed Python code & `stdout`, an Excel mini-grid with `fx` formula bar, and UTF-8 `₹`-verified verbatim PDF page quotes.
- **Stateful Follow-Up Q&A:** Analysts can ask follow-up recalculations (e.g., adjusting Debt-to-Equity for Ind AS 116 lease liabilities) anchored to `previous_interaction_id` without re-uploading files.

---

## Verified Filing Packets (Calibrated Results)

All five filing packets are built into the live app (downloadable as PDF and `.xlsx` via the UI or `/api/samples/{sample_id}/{pdf|xlsx}`):

| Packet | Verdicts | Key Verified Numbers |
| --- | --- | --- |
| **Infosys 9M FY26** (Real Clean) | **5/5 Pass** | `1.21x` OCF/PAT · `-0.03 pts` receivables · `0.00%` debt variance · `0.08%` RPT · `₹0 Cr` gap |
| **Reliance H1 FY27** (Real Stress) | **3 Pass · 2 Needs source** | `1.76x` OCF/PAT · `+5.63 pts` receivables · `₹0 Cr` gap (missing interim footnotes honestly flagged rather than guessed) |
| **Demo · Planted ₹250 Cr Error** | **1 Pass · 3 Watch · 1 Red Flag** | `0.55x` OCF/PAT · `+26.0 pts` receivables · `1.042%` debt gap · `6.0%` RPT · `₹250 Cr` cross-footing catch |
| **ApexNova FY26** (Extra Anomaly Demo) | **4 Red Flag · 1 Watch** | `0.63x` OCF/PAT (Watch) · `+44.00 pts` receivables · `38.95%` debt variance · `19.4%` RPT · `Schedules!C11` cross-footing error |
| **Veritas FY26** (Clean Control) | **5/5 Pass** | Fully reconciled control packet with zero discrepancies |

---

## Windows PowerShell Quick Start

### 1. Configure Environment
```powershell
Copy-Item .env.example .env
notepad .env
```
Set `GEMINI_API_KEY` inside `.env` (gitignored). Optionally set `GEMINI_API_KEY_FALLBACK` for automatic failover on `400 API_KEY_INVALID`, `401`, `403`, or `429`.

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

Vite proxies `/api/*` requests to `http://127.0.0.1:8000` with a 300-second timeout for live SSE streams.

---

## Google Cloud Run Deployment

The root `Dockerfile` builds the Vite frontend into `/app/frontend/dist`, installs the Python backend with DejaVu fonts for crisp `₹` PDF rendering, generates sample packets, and serves both the API and SPA from `$PORT` (`8080`).

### Build & Run Locally with Docker
```powershell
docker build -t audittrace .
docker run --rm -p 8080:8080 --env-file .env audittrace
```

### Deploy to Google Cloud Run
```powershell
gcloud run deploy audittrace --source . --region asia-south1 --allow-unauthenticated --memory 1Gi --timeout 300 --set-env-vars "GEMINI_API_KEY=..."
```

To configure the optional backup API key failover in Cloud Run, include `GEMINI_API_KEY_FALLBACK=...` in `--set-env-vars`.

---

## Workspaces & Client-Side Privacy

- **1-Click Demo Mode:** Launches immediately with a neutral `Demo Auditor` profile (`auditor@audittrace.demo`), all 5 verified filing packets ready, and Infosys 9M FY26 pre-loaded.
- **Registered Account Mode:** Supports client-side sign-up and sign-in stored in browser `localStorage` (`audittrace_users`) using Web Crypto SHA-256 hashing. Each account starts with a clean empty `MY PACKETS` workspace and isolated per-user history.

---

## Project Layout

- `backend/` — FastAPI server, centralized `config.py` (with API key sanitization & fallback), deterministic `checks.py`, `excel_parser.py`, `pdf_parser.py`, `gemini_agent.py` (Interactions API + key failover), observability `logger.py`, sample generator, and `pytest` suite.
- `frontend/` — React 19 + TypeScript + Vite + Tailwind CSS v4 dark institutional interface with landing page, account/demo auth, exception-first dashboard, interactive Integrity Score chart, Proof Drawer, and structured Follow-up Q&A.
- `Design.md` — Architecture documentation, API contracts, thresholds, and component specifications.
