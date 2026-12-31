# Final Submission Checklist

Use this checklist to verify all four required submission deliverables for **CIN & LLPIN Checker** before submitting for final evaluation.

| # | Deliverable | Status / Location | Action Needed |
| :--- | :--- | :--- | :--- |
| 1 | **Live Application URL** | `[INSERT VERIFIED PUBLIC DEPLOYMENT URL HERE]` | Deploy `frontend/` and `backend/`, test the live public URL end-to-end, and paste the verified URL above. |
| 2 | **Public GitHub Repository** | https://github.com/Thirumugilathavan/CIIN-CHECKER (branch: `feature/data-integration-dashboard`) | Ensure the repository is public and target branch / `main` state matches your submission requirement before submitting. |
| 3 | **Complete AI Chats (`ai-chats/`)** | Uploaded [`Explain CIN Checker_.md`](ai-chats/Explain%20CIN%20Checker_.md) + assets in [`ai-chats/`](ai-chats/README.md) (plus root [`AI_CHATS.md`](AI_CHATS.md)) | Done — original unedited conversation export added cleanly (raw CSV dataset omitted from Git). |
| 4 | **Project Demonstration Video** | `[INSERT PROJECT DEMONSTRATION VIDEO LINK HERE]` | Record and upload the project walkthrough video, then paste the shareable link above. |

---

## Pre-Submission Technical Readiness Checks

- [x] `backend/.env` and `frontend/.env` excluded by `.gitignore` and verified untracked
- [x] Backend pytest suite passing (`.\venv\Scripts\pytest -v`)
- [x] Frontend Vitest suite passing (`npm test`)
- [x] Frontend ESLint clean (`npm run lint`) and production build (`npm run build`) succeeded
- [x] Public frontend streamlined to universal CIN/LLPIN/Bulk verification (`Verify` + `Format Guide`) without exposing internal admin import dashboards
- [x] Upload original Markdown conversation exports into `ai-chats/` (raw CSV dataset attachment excluded from Git)
- [ ] Deploy to public hosting and insert verified live URL
- [ ] Record demonstration video and insert link
