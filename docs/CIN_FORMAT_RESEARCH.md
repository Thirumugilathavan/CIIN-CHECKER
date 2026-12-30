# CIN (Corporate Identification Number) Format Research

## 1. Overview

In India, every company incorporated or registered under the **Companies Act, 2013** (and predecessor Acts including the Companies Act, 1956) is allotted a unique **21-character alphanumeric Corporate Identification Number (CIN)** by the **Registrar of Companies (ROC)** under the **Ministry of Corporate Affairs (MCA)**.

Canonical structure:

```text
[Position 1] [Positions 2-6] [Positions 7-8] [Positions 9-12] [Positions 13-15] [Positions 16-21]
     L             17110            MH             1973             PLC              019786
```

Reference example (`L17110MH1973PLC019786`):

| Segment | Positions | Value | Decoded Meaning |
| :--- | :--- | :--- | :--- |
| Listing status | 1 | `L` | Listed on a recognized stock exchange |
| Industry code | 2–6 | `17110` | NIC code (`17` = Manufacture of textiles in NIC-2004; `17110` = Preparation and spinning of textile fibres) |
| State / ROC code | 7–8 | `MH` | Maharashtra (ROC Mumbai / Pune jurisdiction) |
| Incorporation year | 9–12 | `1973` | Incorporated in calendar year 1973 |
| Company category | 13–15 | `PLC` | Public Limited Company (limited by shares) |
| Registration number | 16–21 | `019786` | Sequential ROC registration number |

---

## 2. Segment-by-Segment Specification

### 2.1 Position 1 — Listing Status (1 Character)

- `L`: **Listed** — Equity or specified securities listed on a recognized Indian stock exchange.
- `U`: **Unlisted** — Not listed on a recognized stock exchange at the time of CIN issuance/update.

**Validation & Limitations:**
- Only `L` and `U` are valid ASCII characters at position 1.
- **Limitation:** The listing flag reflects MCA master-data state as encoded when the CIN was generated or updated. A company may later list, delist, or be suspended without the user's pasted string reflecting live exchange status. Live status requires checking MCA master data or SEBI/NSE/BSE disclosures.

---

### 2.2 Positions 2–6 — Industry / Economic Activity Code (5 Digits)

- Strictly 5 numeric digits (`00000`–`99999`), derived from India's **National Industrial Classification (NIC)** published by the Ministry of Statistics and Programme Implementation (**MoSPI**) and adopted by MCA.
- **Critical Classification Shift (NIC-2004 vs. NIC-2008):**
  - Older companies incorporated prior to MCA's NIC-2008 rollout generally carry **NIC-2004** (or earlier NIC-1998) codes.
  - Modern incorporations (especially via INC-7 / SPICe / SPICe+ on MCA21) carry **NIC-2008** 5-digit sub-classes.
  - Several 2-digit divisions changed meaning between NIC-2004 and NIC-2008. Notable examples:
    - **Division `72`**: *Computer and related activities* under **NIC-2004** (e.g., `72200`, `72900`), versus *Scientific research and development* under **NIC-2008** (where IT/software moved to **Division `62`**, e.g., `62011`).
    - **Division `17`**: *Manufacture of textiles* under **NIC-2004**, whereas under **NIC-2008** textiles moved to **Division `13`** and paper/paper products moved to **Division `17`**.
    - **Division `65`**: *Financial intermediation, except insurance and pension funding* under **NIC-2004**, whereas under **NIC-2008** financial services moved to **Division `64`** and insurance/pension moved to **Division `65`**.
    - **Division `74`**: *Other business activities* under **NIC-2004** (including legal, accounting, consulting, architecture, engineering), narrowed in **NIC-2008** to *Other professional, scientific and technical activities* (with legal/accounting at `69`, management consultancy at `70`, architecture/engineering at `71`).

**Design Consequence:**
- Structural validation requires exactly 5 digits (`[0-9]{5}`).
- Because NIC-2004 and NIC-2008 overlap on division numbers and MCA records do not embed the NIC revision year inside the CIN itself, our decoder reports:
  1. Verified 5-digit sub-classes where reliably established (noting the NIC revision).
  2. Verified 2-digit NIC Division interpretations, explicitly presenting NIC-2004 vs. NIC-2008 differences where divisions shifted, using incorporation year only as contextual guidance rather than an absolute guarantee.
  3. Never marks a CIN invalid merely because a 5-digit sub-class description is absent from the offline table.

---

### 2.3 Positions 7–8 — State / ROC Jurisdiction Code (2 Letters)

Positions 7–8 hold a 2-letter alphabetic code indicating the State or Union Territory of the Registrar of Companies (ROC) jurisdiction at the time of registration.

#### A. Verified Standard & Historical MCA Jurisdiction Codes (40 Codes)

| Code | State / Union Territory | ROC / Historical Notes | Confidence |
| :--- | :--- | :--- | :--- |
| `AN` | Andaman and Nicobar Islands | Union Territory | High |
| `AP` | Andhra Pradesh | ROC Vijayawada / Hyderabad (pre-2014 undivided AP CINs retain `AP`) | High |
| `AR` | Arunachal Pradesh | North-Eastern ROC jurisdiction (Guwahati / Shillong) | High |
| `AS` | Assam | ROC Guwahati | High |
| `BR` | Bihar | ROC Patna | High |
| `CH` | Chandigarh | ROC Chandigarh | High |
| `CT` | Chhattisgarh | ROC Bilaspur (official MCA CIN code; `CG` is vehicle/ISO code, not standard CIN) | High |
| `DD` | Daman and Diu (Legacy UT) | Merged into Dadra & Nagar Haveli and Daman & Diu in 2020; legacy CINs retain `DD` | High |
| `DL` | Delhi | ROC Delhi | High |
| `DN` | Dadra and Nagar Haveli | Merged UT: Dadra & Nagar Haveli and Daman & Diu; ROC Ahmedabad | High |
| `GA` | Goa | ROC Goa | High |
| `GJ` | Gujarat | ROC Ahmedabad | High |
| `HP` | Himachal Pradesh | ROC Himachal Pradesh (Shimla / Chandigarh) | High |
| `HR` | Haryana | ROC Delhi & Haryana | High |
| `JH` | Jharkhand | ROC Ranchi | High |
| `JK` | Jammu and Kashmir | ROC Jammu | High |
| `KA` | Karnataka | ROC Bengaluru | High |
| `KL` | Kerala | ROC Ernakulam | High |
| `LA` | Ladakh | Union Territory created 2019 | Medium-High |
| `LD` | Lakshadweep | Union Territory (ROC Ernakulam jurisdiction) | High |
| `MH` | Maharashtra | ROC Mumbai / ROC Pune | High |
| `ML` | Meghalaya | ROC Shillong | High |
| `MN` | Manipur | North-Eastern ROC jurisdiction | High |
| `MP` | Madhya Pradesh | ROC Gwalior | High |
| `MZ` | Mizoram | North-Eastern ROC jurisdiction | High |
| `NL` | Nagaland | North-Eastern ROC jurisdiction | High |
| `OD` | Odisha | ROC Cuttack (updated state code) | High |
| `OR` | Odisha (Legacy: Orissa) | Historical ROC Cuttack code prior to state name/code transition to `OD` | High |
| `PB` | Punjab | ROC Chandigarh | High |
| `PY` | Puducherry | ROC Puducherry | High |
| `RJ` | Rajasthan | ROC Jaipur | High |
| `SK` | Sikkim | Special corporate registry history / ROC Gangtok | High |
| `TG` | Telangana (Legacy/Transition) | Early post-2014 / transition code for Telangana (`TS` is standard in MCA CINs) | Medium-High |
| `TN` | Tamil Nadu | ROC Chennai / ROC Coimbatore | High |
| `TR` | Tripura | North-Eastern ROC jurisdiction | High |
| `TS` | Telangana | ROC Hyderabad (primary MCA CIN code post-2014 bifurcation) | High |
| `UP` | Uttar Pradesh | ROC Kanpur | High |
| `UR` | Uttarakhand (Legacy: Uttaranchal) | Historical code issued when state was named Uttaranchal; transitioned to `UT` | High |
| `UT` | Uttarakhand | ROC Uttarakhand (Dehradun) | High |
| `WB` | West Bengal | ROC Kolkata | High |

#### B. Ambiguous / Non-Standard Codes Documented in Secondary Sources (Not Treated as Standard)

Secondary compliance blogs and tax/VAT tables occasionally list codes such as:
- `CG` (Chhattisgarh vehicle/ISO abbreviation — MCA CINs use `CT`)
- `UK` (Uttarakhand vehicle/ISO abbreviation — MCA CINs use `UT` or legacy `UR`)
- `BH` (erroneous/non-MCA alias for Bihar — MCA CINs use `BR`)
- `ME` / `MI` (listed in a `ddvat.gov.in` table for Meghalaya/Mizoram, whereas MCA CINs use `ML` and `MZ`)
- `AD`, `DC`, `MR`, `UW`, `WR` (occasionally cited in secondary web articles as secondary ROC/tax codes without consistent primary MCA verification in live master-data samples)

Because authoritative MCA master-data corroboration for those variants is absent or contradictory, our validator treats only the 40 verified State/UT and legacy codes above as recognized, while giving specific corrective hints when common lookalikes (`CG` → `CT`, `UK` → `UT`/`UR`, `BH` → `BR`, `ME` → `ML`, `MI` → `MZ`) are entered.

---

### 2.4 Positions 9–12 — Year of Incorporation (4 Digits)

- Strictly 4 numeric digits (`YYYY`).
- Plausible statutory range for Indian corporate registrations: **1850 to current calendar year** (India's first Joint Stock Companies Act was enacted in 1850, followed by Acts of 1857, 1866, 1882, 1913, 1956, and 2013; historical MCA records include 19th-century entities such as `U01132AS1890PLC000043`).
- Years outside `[1850, currentYear]` are flagged as invalid incorporation years.
- Years prior to 1956 trigger a contextual informational note recognizing historical pre-1956 Companies Act entities.

---

### 2.5 Positions 13–15 — Company Category / Ownership Classification (3 Letters)

Strictly 3 uppercase letters (`[A-Z]{3}`). Verified MCA company-type codes include:

| Code | Description | Category Group | Confidence |
| :--- | :--- | :--- | :--- |
| `PLC` | Public Limited Company (limited by shares) | Public | High |
| `PTC` | Private Limited Company (limited by shares) | Private | High |
| `OPC` | One Person Company (Companies Act, 2013) | Private (Single-member) | High |
| `GOI` | Government of India Company (Central Government enterprise) | Government | High |
| `SGC` | State Government Company | Government | High |
| `FTC` | Subsidiary of a Foreign Company (incorporated in India as private company) | Foreign Subsidiary | High |
| `NPL` | Not-for-Profit License Company (Section 8 / former Section 25) | Non-Profit | High |
| `GAP` | General Association Public (public company limited by guarantee / association) | Guarantee / Association | High |
| `GAT` | General Association Private (private company limited by guarantee / association) | Guarantee / Association | High |
| `ULL` | Public Company with Unlimited Liability | Unlimited Liability | High |
| `ULT` | Private Company with Unlimited Liability | Unlimited Liability | High |
| `FLC` | Financial Lease Company (Public) / Foreign-linked public classification | Specialized (see note) | Medium |

**Important Note on `FLC` and Unknown Codes:**
- Secondary legal/compliance references document `FLC` differently across sources (most commonly *Financial Lease Company as Public Limited*, and occasionally *Subsidiary of a Foreign Company (Public)*). We present this nuance transparently.
- **Critical Rule:** MCA may maintain or introduce specialized 3-letter category codes not present in public summaries. Therefore, any 3-letter uppercase ASCII sequence (`[A-Z]{3}`) at positions 13–15 that is not in the verified table above is **structurally valid with a warning**, never rejected as definitively invalid solely because its label is unmapped.

---

### 2.6 Positions 16–21 — ROC Registration Number (6 Digits)

- Strictly 6 numeric digits (`000000`–`999999`), zero-padded on the left, representing the sequential registration number allotted by the relevant ROC.
- An all-zero sequence (`000000`) is structurally numeric but triggers an informational warning because live ROC registration sequences normally start at `000001`.

---

## 3. What CIN Structural Validation Does NOT Prove

Passing structural validation confirms **only** that a string conforms to the 21-character syntactic and code-table rules of an Indian CIN. It does **not** prove:
1. That a company with that CIN actually exists in MCA21 records.
2. That the company is *Active* (it could be Struck Off, Dissolved, Amalgamated, Dormant, or Under Liquidation).
3. That its current listing status matches position 1 (`L` vs. `U`).
4. That its registered office has not shifted to another state/ROC (Wait: if a company shifts its registered office across states, MCA issues a revised CIN, though historical documents may still carry the prior CIN).
5. That the registration sequence `16–21` was actually allotted to that entity.
