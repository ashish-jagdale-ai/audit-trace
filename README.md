# AuditTrace AI

**Verify filings. Trust every number.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Cloud%20Run-4285F4)](https://audittrace-828902649794.asia-south1.run.app/) [![Demo Video](https://img.shields.io/badge/Demo%20Video-2%3A55-FF0000)](https://youtu.be/in-PEnXNkcE) [![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

AuditTrace AI cross-checks corporate filings against their own spreadsheets — five forensic checks, deterministic math, and proof for every verdict.

**Live demo:** https://audittrace-828902649794.asia-south1.run.app/
**Demo video (2:55):** https://youtu.be/in-PEnXNkcE

> **Golden rule:** Gemini plans and explains; deterministic Python computes every number. The AI never does the arithmetic it reports.

![AuditTrace AI landing page](docs/screenshots/01-landing.png)

Built solo at **Gemini 4 Sprints Pune** (Finance theme), 19–20 Dec 2026.

---

## Test it in 2 minutes

1. Open the [live demo](https://audittrace-828902649794.asia-south1.run.app/) and click **View live demo** — one click, no sign-up.
2. Run **Infosys 9M FY26** → expect **100/100, 5/5 Pass** (1.21x · −0.03 pts · 0.00% · 0.08% · ₹0 Cr gap).
3. Open **Cash Conversion** → the proof drawer shows the executed Python, the exact cells (`CashFlow!C7`, `PnL!C9`) and the PDF quote (`[Page 2]`).
4. Run **Demo · Planted ₹250 Cr** → the planted ₹250 Cr cross-footing error is caught as a **Red Flag**, pinned first (exception-first ordering).
5. Run **Reliance H1 FY27** → 3 Pass + 2 honest **Needs source** flags, then ask the follow-up *"What if Ind AS 116 lease liabilities count as debt?"* → borrowings-to-equity recomputes live: **0.340 → 0.358**.

---

## The five forensic checks

Every filing runs the same battery in deterministic Python (`checks.py`). Thresholds below are the calibrated set the live app runs.

| Check | Formula | Pass | Watch | Red Flag |
|---|---|---|---|---|
| Cash Conversion | `OCF / PAT` | ≥ 0.80x | 0.50x – <0.80x | < 0.50x |
| Receivables Divergence | `Rec YoY% − Rev YoY%` | ≤ +10 pts | >10 – ≤30 pts | > 30 pts |
| Footnote Debt Reconciliation | `\|Note − BS\| / BS Debt` | ≤ 1% | >1% – ≤5% | > 5% |
| Related-Party Exposure | `RPT / Revenue` | ≤ 10% | >10% – ≤15% | > 15% |
| Cross-Footing Audit | `\|Reported − Computed\|` | = ₹0 Cr | — | > ₹0 Cr |

**Missing-disclosure rule:** when a filing omits a required footnote (for example, an interim quarterly filing without full debt or related-party schedules), AuditTrace returns **Needs source** instead of guessing or defaulting to zero.

![The five checks](docs/screenshots/02-five-checks.png)

## Proof, not prose

Every verdict carries three proof layers, so an auditor — or a judge — can re-check it in seconds:

1. **Executed Python** — the exact code that ran, with its stdout.
2. **Cell coordinates** — each figure traces to `Sheet!Cell` with its formula, shown in an Excel mini-grid with an `fx` formula bar.
3. **Page citations** — verbatim PDF quotes with page numbers, side by side with the spreadsheet.

![Proof detail](docs/screenshots/03-proof-detail.png)

![Interactive integrity chart](docs/screenshots/04-hover-chart.png)

## Verified filing packets

Five packets ship built in. Infosys and Reliance are real public filings; the other three are synthetic test packets.

| Packet | Result | Key numbers |
|---|---|---|
| **Infosys 9M FY26** (real, clean) | **5/5 Pass** · 100/100 | 1.21x (₹25,438 Cr ÷ ₹20,939 Cr) · −0.03 pts · 0.00% · 0.08% · ₹0 Cr |
| **Reliance H1 FY27** (real, stress) | **3 Pass · 2 Needs source** | 1.76x · +5.63 pts · ₹0 Cr at ₹2,275,033 Cr |
| **Demo · Planted ₹250 Cr** (synthetic) | **1 Pass · 3 Watch · 1 Red Flag** | 0.55x · +26.0 pts · 1.042% · 6.0% · ₹250 Cr gap |
| **ApexNova FY26** (synthetic) | **4 Red Flag · 1 Watch** | 0.63x · +44.00 pts · 38.95% · 19.40% · ₹64 Cr gap |
| **Veritas FY26** (synthetic control) | **5/5 Pass** | 1.09x · −2.00 pts · 0.00% · 1.90% · ₹0 Cr |

## How it works

```mermaid
flowchart LR
    A[PDF report + XLSX workbook] --> B[FastAPI backend]
    B --> C[Gemini planner<br/>maps claims to cells and pages]
    C --> D[Deterministic Python checks]
    D --> E[Verdicts + integrity score]
    E --> F[Proof drawer<br/>code · Sheet!Cell · Page N]
    E --> G[Stateful follow-up<br/>re-runs Python live]
```

- **Frontend:** React + TypeScript + Vite + Tailwind — landing page, one-click demo sign-in, role lenses (Auditor / Investor / Analyst / Reviewer — the view adapts, the numbers never change), exception-first dashboard, hover integrity chart, run History.
- **Backend:** FastAPI with server-sent events streaming each run stage live; deterministic checks in Python; Gemini (Interactions API) plans and narrates, with code execution for follow-up recalculations.
- **Uploads:** pair any PDF report with its `.xlsx` workbook and run the same five checks on your own filing.

## Run locally

```bash
# Backend (Python 3.11+)
python -m venv .venv
.venv\Scripts\pip install -r backend/requirements.txt
.venv\Scripts\python -m uvicorn backend.main:app --port 8000

# Frontend (second terminal)
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Set `GEMINI_API_KEY` in a local `.env` file (gitignored — never committed). Health check: `http://127.0.0.1:8000/api/health`.

## Deploy (Google Cloud Run)

```bash
gcloud run deploy audit-trace-ai --source . --region asia-south1 --allow-unauthenticated --timeout 600 --set-env-vars "GEMINI_API_KEY=<your key>"
```

## Project layout

- `backend/` — FastAPI server, deterministic `checks.py`, Gemini agent, PDF/Excel parsers, pytest suite
- `frontend/` — React + TypeScript + Vite + Tailwind UI
- `docs/` — screenshots and design notes

## Security

API keys are supplied at runtime only and are never committed (`.env` is gitignored). The demo workspace uses a neutral demo identity; no personal data is shown to visitors.

## License

Released under the [MIT License](LICENSE) © 2026 Ashish Jagdale.

---

**AuditTrace AI** — Gemini plans. Python computes. You decide.
Built solo by Ashish Jagdale · Gemini 4 Sprints Pune · Finance
