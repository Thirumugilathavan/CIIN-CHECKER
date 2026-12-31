# Final Submission Checklist

Use this checklist to verify all four required submission deliverables for **CIN & LLPIN Checker** before submitting for final evaluation.

| # | Deliverable | Status / Location | Action Needed |
| :--- | :--- | :--- | :--- |
| 1 | **Live Application URL** | `[INSERT VERIFIED PUBLIC DEPLOYMENT URL HERE]` | Deploy on Vercel Dashboard (Branch `feature/data-integration-dashboard`, Root Directory `.`), test the live URL, and paste it above. |
| 2 | **Public GitHub Repository** | https://github.com/Thirumugilathavan/CIIN-CHECKER (`feature/data-integration-dashboard`) | Ready — complete codebase, tests, Vercel Services config, and docs pushed cleanly. |
| 3 | **Complete AI Chats (`ai-chats/`)** | [`Explain CIN Checker_.md`](ai-chats/Explain%20CIN%20Checker_.md) + assets in [`ai-chats/`](ai-chats/README.md) & engineering index [`AI_CHATS.md`](AI_CHATS.md) | Done — unedited conversation export added (raw CSV dataset dump omitted from Git). |
| 4 | **Project Demonstration Video** | `[INSERT PROJECT DEMONSTRATION VIDEO LINK HERE]` | Record using ready-made [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md), upload, and paste link above. |

---

## Verification Matrix (Honest Status Distinction)

### Completed & Independently Verified
- [x] `backend/.env` and `frontend/.env` excluded by `.gitignore` and verified untracked
- [x] Authoritative shared validation rules synchronized via `validation_rules.json` (`scripts/sync_validation_rules.py --check`) and heuristic fix for short hyphenated non-LLPIN words (`BAD-CIN` -> `UNKNOWN`)
- [x] Backend pytest suite passing (`74` passed in latest session run)
- [x] Frontend Vitest suite passing (`5` test files, `34` tests on Vitest `4.1.12` + `happy-dom`), ESLint clean (`0` errors), and production Vite build clean
- [x] Security audits verified: `0` PyPI OSV vulnerabilities (`33` backend packages, `pip check` clean); `0` shipped production npm vulnerabilities (`npm audit --omit=dev`); active Vitest runner uses `happy-dom@21.0.4` (`2` high dev-only notices on `vitest`'s optional transitive `jsdom@26`/`parse5` under Node `20.18.0`)
- [x] Render PostgreSQL 18.7 (`cin-checker-db`) migrated at exact parity (`100` fallback CIN rows, `25,259` Tamil Nadu MCA LLP rows, Alembic head `02c2d031952e`) and live-tested locally via canonical `backend/run.py` under `VERCEL=1` + `NullPool`
- [x] Live desktop (`1440×900`) and mobile (`390×844`) Chromium browser QA verified cleanly across `/`, empty/invalid/over-250 inputs, `AAY-4691` compact inline badge + tooltip, mixed batch CSV export, and `/guide` horizontal overflow isolation
- [x] Unedited AI conversation export added cleanly in `ai-chats/` and engineering history in `AI_CHATS.md`

### Prepared Locally (Awaiting Cloud / Recording Execution)
- [x] Two-service Vercel Services `vercel.json` validated against `https://openapi.vercel.sh/vercel.json` and pushed
- [x] Step-by-step 2–3 minute recording script created in [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md)

### Pending Manual Actions
- [ ] Trigger public deployment in Vercel Dashboard with production env vars and verify live URL
- [ ] Record and upload demonstration video (`docs/DEMO_SCRIPT.md`) and insert verified URLs above

---

## Known Data Scope & Limitations
- **CIN Lookup:** Live `data.gov.in` RoC Company Master Data API (historical baseline coverage noted through **3 November 2023**; preserved `100` local snapshot rows used only as outage fallback).
- **LLP Lookup:** Local PostgreSQL `llps` contains **`25,259` Tamil Nadu MCA LLP records** (MCA V3 does not offer an open public REST API). `No match` means no record in the indexed Tamil Nadu dataset—not nationwide non-existence.
