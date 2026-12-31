# Reference Sources & Confidence Assessment

This document records the authoritative and secondary sources consulted while establishing CIN, LLPIN, NIC industry code, and MCA jurisdiction rules.

> **Important Note on Verification:** Structural syntax validation runs offline using documented MCA rules (shared via `validation_rules.json`) without live MCA V3 portal credentials, while company verification queries `data.gov.in` RoC Company Master Data snapshots live and LLP verification searches indexed Tamil Nadu MCA LLP records. Passing structural validation never proves active legal registration on MCA V3. All mappings below were cross-checked across government portals, statutory guidance, and professional corporate compliance references.

---

## 1. Official & Government Portals

1. **Ministry of Corporate Affairs (MCA) — Official Portal & Master Data**
   - URL: `https://www.mca.gov.in/`
   - Used for: Official definitions of 21-character CIN, 7-character (hyphenated `AAA-1234`) LLPIN, FLLPIN terminology, FiLLiP/SPICe+ filing context, and verification that live entity status requires MCA Master Data lookup.
   - Confidence: **Primary / Authoritative**

2. **Ministry of Statistics and Programme Implementation (MoSPI) — NIC-2008 & NIC-2004**
   - URL: `https://www.mospi.gov.in/`
   - Used for: National Industrial Classification (NIC-2004 and NIC-2008) 2-digit divisions and 5-digit sub-class framework; verification of division shifts between NIC-2004 and NIC-2008 (e.g., IT moving from Division 72 in NIC-2004 to Division 62 in NIC-2008; textiles moving from Division 17 to 13/14; financial services moving from Division 65 to 64).
   - Confidence: **Primary / Authoritative**

3. **org-id.guide — Indian Ministry of Corporate Affairs Registry Guide (`IN-MCA`)**
   - URL: `https://org-id.guide/` (referencing `data.gov.in` / `mca.gov.in`)
   - Used for: Structure of `IN-MCA` corporate identifiers and open corporate data conventions.
   - Confidence: **High**

4. **Department of Value Added Tax / Government State Code References (`ddvat.gov.in`)**
   - URL: `https://www.ddvat.gov.in/`
   - Used for: Cross-checking state/UT abbreviations and identifying discrepancies between general/VAT state lists (`BH`, `ME`, `MI`, `AD`) and actual MCA CIN codes (`BR`, `ML`, `MZ`, `AP`).
   - Confidence: **Reference for cross-comparison only** (used to avoid blindly adopting non-MCA abbreviations)

5. **Microdata / MoSPI NIC-2004 & NIC-2008 Division Documentation**
   - URL: `https://microdata.gov.in/`
   - Used for: NIC-2004 Division 65 (Financial intermediation) and related group structures.
   - Confidence: **Primary / Authoritative**

---

## 2. Statutory & Professional Compliance References

6. **TaxGuru — CIN Structure & Company Type Codes**
   - URL: `https://taxguru.in/`
   - Used for: Verification of company sub-classification codes (`PLC`, `PTC`, `OPC`, `NPL`, `GOI`, `SGC`, `FTC`, `GAP`, `GAT`, `ULL`, `ULT`, `FLC`) and historical 19th-century Indian company CIN format (`U01132AS1890PLC000043`).
   - Confidence: **High** (corroborated across multiple CS/CA compliance publications)

7. **iPleaders — History of Companies Acts in India (1850–2013)**
   - URL: `https://blog.ipleaders.in/`
   - Used for: Establishing 1850 (Joint Stock Companies Act, 1850) as the lower statutory bound for Indian corporate incorporation years.
   - Confidence: **High**

8. **CS Pratik / IncorpX / IndiaFilings / Razorpay / Ujjivan SFB / FalconeBiz — CIN & LLPIN Guides**
   - URLs:
     - `https://www.cspratik.com/`
     - `https://www.incorpx.io/`
     - `https://www.indiafilings.com/`
     - `https://razorpay.com/`
     - `https://www.falconebiz.com/`
   - Used for: Verification of `L17110MH1973PLC019786` (Reliance Industries Limited) and `L01631KA2010PTC096843` format examples, legacy vs. updated state code transitions (`OR` → `OD`, `UR` → `UT`, `TG` → `TS`, `DD`/`DN` merger), and domestic LLPIN `AAA-1234` vs. unhyphenated export conventions.
   - Confidence: **High** for core patterns; **Medium** for rare/ambiguous items such as `FLC` (where sources diverge between *Financial Lease Company (Public)* and *Foreign Subsidiary (Public)*) and secondary sub-ROC aliases (`DC`, `MR`, `UW`, `WR`), which are explicitly documented as unconfirmed rather than silently accepted.

---

## 3. Confidence Summary by Feature

| Feature / Mapping | Confidence Level | Notes |
| :--- | :--- | :--- |
| CIN 21-char positional layout | **High** | Universally consistent across MCA and statutory filings |
| Listing indicators (`L`, `U`) | **High** | Exact 2-value domain |
| 40 State/UT & legacy codes | **High** (38) / **Medium-High** (`LA`, `TG`) | Includes preserved legacy codes (`OR`, `UR`, `DD`, `TG`) |
| Incorporation year bounds (`1850`–present) | **High** | Anchored to Indian Joint Stock Companies Act, 1850 |
| Standard company category codes (`PLC`, `PTC`, `OPC`, `GOI`, `SGC`, `FTC`, `NPL`, `GAP`, `GAT`, `ULL`, `ULT`) | **High** | Verified across statutory guides |
| `FLC` and unknown 3-letter category codes | **Medium / Open-world** | `FLC` dual-sense noted; unknown `[A-Z]{3}` emits warning, not hard error |
| 2-digit NIC Divisions (NIC-2004 & NIC-2008) | **High** | Dual-revision awareness prevents misinterpreting shifted divisions (`17`, `62`, `64`, `65`, `72`, `74`) |
| LLPIN `AAA-1234` format & non-encoded attributes | **High** | Verified across MCA LLP Act, 2008 guidance |
