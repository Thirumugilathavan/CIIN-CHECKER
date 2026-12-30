# LLPIN (Limited Liability Partnership Identification Number) Format Research

## 1. Overview

In India, every **Limited Liability Partnership (LLP)** incorporated under the **Limited Liability Partnership Act, 2008** is allotted a unique **LLPIN** by the **Ministry of Corporate Affairs (MCA)** upon approval of its incorporation filing (historically Form 2, now **FiLLiP** on MCA V3).

Canonical display format on MCA Certificates of Incorporation and MCA Master Data:

```text
  AAA  -  1234
[1-3] [4] [5-8]
```

- **Prefix (3 characters):** Uppercase alphabetic letters (`A`–`Z`), assigned sequentially across batches (`AAA`, `AAB`, `AAC`, ...).
- **Separator (1 character):** Hyphen (`-`) in official MCA presentation.
- **Suffix (4 characters):** Numeric digits (`0000`–`9999`).

Official MCA documentation frequently refers to an LLPIN as a **"7-character alphanumeric code"** (counting the 3 letters + 4 digits), written in presentation with a hyphen as **`AAA-1234`** (8 characters total including the hyphen).

---

## 2. Hyphen & Presentation Separator Analysis

Across MCA forms, spreadsheets, banking KYC portals, and exported CSVs, users paste LLPINs in multiple forms:
1. **Canonical MCA format:** `AAA-1234`
2. **Compact unhyphenated format:** `AAA1234` (seen in certain database exports, bulk spreadsheets, or stripped text fields)
3. **Variant whitespace / Unicode dashes:** `AAA - 1234`, `AAA–1234` (en-dash), `AAA—1234` (em-dash), or `AAA 1234`

**Validation & Normalization Policy:**
- Surrounding whitespace is trimmed and letters are converted to uppercase.
- If the input consists of 3 letters + optional single separator (hyphen, en-dash, em-dash, or single space) + 4 digits, it is normalized to the canonical MCA display form **`AAA-1234`**.
- An informational normalization notice is shown when the input lacked the standard hyphen or used a non-standard separator.
- Malformed separators (e.g., `AAA--1234`, `-AAA1234`, `AA-A1234`) or wrong character counts/types (e.g., `AA-1234`, `AAA-123`, `A1A-1234`, `AAA-12B4`) are rejected with exact field and position diagnostics.

---

## 3. What an LLPIN Does NOT Encode

Unlike a 21-character **CIN**, an **LLPIN** is a sequential identifier rather than a composite metadata code.

An LLPIN **does NOT encode**:
- **Listing status:** Not encoded (and LLPs are not equity-listed corporate entities under Companies Act listing rules).
- **Industry / NIC activity code:** Not encoded.
- **State / ROC jurisdiction:** Not encoded.
- **Incorporation year:** Not encoded.
- **Company category / ownership type:** Not applicable (entity is an LLP under the LLP Act, 2008, not a company under the Companies Act, 2013).

Accordingly, a structurally valid LLPIN checker must **never** fabricate or infer state, year, listing status, or company type from the 3-letter prefix (`AAA`, `AAB`, etc.). Any actual business details (LLP name, active/defunct status, state, date of incorporation, designated partners) can only be retrieved from the official **MCA LLP Master Data** registry.

---

## 4. Related Foreign Entity Note: FLLPIN

Foreign LLPs establishing a place of business in India under the LLP Act, 2008 are allotted a **Foreign Limited Liability Partnership Identification Number (FLLPIN)** by the MCA. Because official public specification details on FLLPIN allocation ranges are less uniformly documented than domestic LLPINs, this checker focuses on domestic MCA LLPIN validation (`AAA-1234`) and does not fabricate FLLPIN rules.

---

## 5. Permanence & Limitations

- Once allotted, an LLPIN remains constant across the lifecycle of the LLP even if the LLP changes its name, partners, business activity, or registered office state.
- Structural validity of `AAA-1234` proves only syntactic compliance with the MCA LLPIN pattern; it does **not** prove the LLP exists, is active, or has filed statutory returns (Form 8 / Form 11).
