# Project Demonstration Recording Guide & Script (2–3 Minutes)

Use this recording guide to capture the final evaluation walkthrough video cleanly once your live Vercel URL is deployed (or against your running local full-stack preview prior to uploading).

---

## 1. Recommended Recording Setup

- **Desktop Capture Resolution:** `1920 × 1080` (`100%` browser zoom, bookmark bar hidden, incognito/clean profile so browser extensions do not clutter the viewport).
- **Mobile Simulation Clip:** Open Chrome/Edge DevTools Device Toolbar (`Ctrl+Shift+M`) at `390 × 844` (iPhone 12/13/14 width) to show responsive stacked cards, touch-friendly controls, and zero horizontal overflow.
- **Target Duration:** `2m 30s` – `2m 55s` total.
- **Test Inputs Prepared (Copy-Paste Ready):**
  - **Single Valid CIN:** `L17110MH1973PLC019786` *(RELIANCE INDUSTRIES LIMITED — Listed, Maharashtra)*
  - **Missing-Name LLPIN:** `AAY-4691` *(Active LLP in Coimbatore with missing source name)*
  - **Mixed Batch (`7` lines covering valid, missing-name, Strike Off, no-match, unknown word, duplicate):**
    ```text
    L17110MH1973PLC019786
    l17110mh1973plc019786
    AAY-4691
    AAA-0037
    ZZZ-9999
    BAD-CIN
    U74999CG2020PTC123456
    ```
  - **Oversized List (> 250):** `255` lines (e.g., generated quickly in console/scratch notepad from `AAY-1000`..`AAY-1254`) to prove non-truncating batch limit validation.

---

## 2. Step-by-Step Sequence & Narration Script (~2m 40s)

### Segment 1 — Landing Page & Zero-Instruction UX (`0:00 – 0:25`)
- **Action:** Show `/` cleanly loaded (`1920 × 1080`). Point briefly to the minimal navigation (**Verify** + **Format Guide** — no internal admin panels), the single unified input card (**"Verify your company or LLP"**), and the capability cards explaining CIN (`data.gov.in`) and LLPIN (`25,259 Tamil Nadu MCA LLP` records).
- **Narration:** *"Welcome to CIN & LLPIN Checker. Built for Chartered Accountants, lawyers, and compliance teams, it replaces multi-tab lookups with one universal input that automatically detects CINs, LLPINs, or mixed lists without requiring instructions."*

### Segment 2 — Empty Input Guard & Single Valid CIN Lookup (`0:25 – 0:55`)
- **Action:** Click **Verify** on an empty textarea first to show `"Please enter a CIN or LLPIN to continue."` with zero wasted API traffic. Then paste `L17110MH1973PLC019786`, pause 1s on `"1 CIN detected"`, click **Verify**. Expand **Decoded CIN Structure Details** briefly.
- **Narration:** *"Submitting empty input fails fast locally. Pasting a valid 21-character CIN automatically detects it, validates position rules, and retrieves live official data from data.gov.in—never bulk-storing millions of company rows—alongside its decoded incorporation year, state, category, and NIC code."*

### Segment 3 — Missing Entity Name Transparency: `AAY-4691` (`0:55 – 1:18`)
- **Action:** Click **Clear**, paste `AAY-4691` (`"1 LLPIN detected"`), click **Verify**. Highlight heading `"LLP name not available in source dataset"`, badges `Record found`, `Name unavailable`, `Active`, and Coimbatore details.
- **Narration:** *"For MCA LLP records whose name field is empty in the source dataset—such as AAY-4691—the interface keeps verification status independent of registration status: clearly reporting Record found, Name unavailable, and its actual Active status without falsely claiming 'No matching record'."*

### Segment 4 — Mixed Batch, `BAD-CIN`, Duplicates, Filters & CSV Export (`1:18 – 2:00`)
- **Action:** Click **Clear**, paste the 7-line mixed batch (`L17110MH1973PLC019786`, lowercase dupe, `AAY-4691`, `AAA-0037` Strike Off, `ZZZ-9999` No match, `BAD-CIN` Unknown, `U74999CG2020PTC123456` Invalid state code hint). Highlight the live counter pill, click **Verify**.
  - Point out: `Duplicate (2x)`, compact `Record found` + `Name unavailable` with hover/focus `(i)` tooltip, `Strike Off`, `No match` (`—` in Status/Action), `BAD-CIN` cleanly classified as `UNKNOWN` rather than `LLPIN`, and `CG -> use CT` error guidance.
  - Click filter pills (**Verified / Record found**, **No Match**, **Invalid**, **All**) and click **Export Results CSV**.
- **Narration:** *"In mixed batches, valid duplicates are deduplicated before calling the API while preserving every row, invalid identifiers like BAD-CIN and lookalike state code CG are explained upfront, and filtered outputs export cleanly with formula-safe CSV quoting."*

### Segment 5 — Over-250 Batch Limit Protection (`2:00 – 2:15`)
- **Action:** Paste `255` lines, show red limit counter pill + `"Maximum batch limit exceeded (255 / 250)"` alert confirming user text was **not** truncated.
- **Narration:** *"Pastes above 250 identifiers show an explicit warning without silently truncating the user's input."*

### Segment 6 — Mobile Responsiveness & Data Scope Disclosure (`2:15 – 2:45`)
- **Action:** Switch DevTools to `390 × 844` mobile view, scroll through mobile stacked cards for `AAY-4691` & `L17110MH1973PLC019786` showing zero horizontal overflow, briefly visit **Format Guide**, and pause on the coverage footer/alert.
- **Narration:** *"On mobile screens, the table transforms into clean stacked cards. Just as importantly, we disclose real boundaries clearly: company data reflects data.gov.in's historical RoC snapshot, and LLP verification currently searches 25,259 indexed Tamil Nadu MCA LLP records—neither guarantees live statutory compliance, so users are always advised to confirm filings directly on MCA V3."*

---

## 3. Recording & Verification Checklist

- [ ] Confirm backend & frontend are running cleanly (live Vercel URL preferred once deployed, or verified local preview during rehearsal) with **zero console errors**
- [ ] Capture `1920 × 1080` desktop walkthrough (`0:00 – 2:15`) and `390 × 844` mobile responsive check (`2:15 – 2:45`)
- [ ] Verify every identifier tested (`L17110MH1973PLC019786`, `AAY-4691`, `AAA-0037`, `ZZZ-9999`, `BAD-CIN`, `U74999CG2020PTC123456`) uses genuine data without fabricated records
- [ ] Show disclaimer text & coverage limits clearly; state explicitly that structural checks do not guarantee active legal or regulatory registration
- [ ] Upload completed video (YouTube unlisted / Loom / Google Drive link with public viewer access) and paste verified shareable link into [`SUBMISSION_CHECKLIST.md`](../SUBMISSION_CHECKLIST.md) and [`README.md`](../README.md)
