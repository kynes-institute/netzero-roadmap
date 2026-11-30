# Nature methodology (TNFD LEAP): Locate, Evaluate, Assess, Prepare

Korean version: [nature-methodology.ko.md](nature-methodology.ko.md). The Locate data layer (boundaries, protected areas, Aqueduct, ISIC, ENCORE import) is documented in [methodology.md](methodology.md), section 13.

## 1. Scope and sources

- The Nature workspace follows the TNFD LEAP approach for **direct-operation sites**. Upstream and downstream value chains are not covered; Risk and impact management A(ii) is therefore always "to be written".
- Sources, all CC BY 4.0, quoted with attribution; Korean translations are by KYNES Institute and are not official:
  - TNFD, *Recommendations of the Taskforce on Nature-related Financial Disclosures*, October 2026 (risk and opportunity categories pp. 39–45; recommended disclosures Figure 22, p. 56; priority locations p. 64; Annex 1 core global metrics pp. 96–104).
  - TNFD, *Guidance on the identification and assessment of nature-related issues: the LEAP approach*, version 2.0, October 2026 (L2 p. 55; E1–E4 pp. 105, 112, 131, 157; A1 p. 167; A3 p. 204).
- Data files: `data/nature/tnfd-framework.json` (categories, disclosures, LEAP references), `data/nature/tnfd-core-metrics.json` (metric ids, names, units, quoted metric text, page). Neither contains a numeric default, factor or score.
- PDF page numbers equal the printed page numbers in both documents.

## 2. Evaluate: priority dependencies and impacts (step 4)

Rule (`src/core/nature/evaluate.ts`):

- An item is a **priority item** for a site when either
  - a user-loaded ENCORE file rates it **VH or H** for the site's ISIC code, or
  - the user marked it **relevant** in the checklist (ecosystem services = dependencies; TNFD Table 7 impact drivers = impacts).
- The VH/H threshold is this tool's rule. It follows the "rated high or very high" example in LEAP v2.0 L2 (p. 55).
- Ratings are **never added up or converted to scores**. LEAP v2.0 p. 55 warns that aggregating ENCORE ratings "is likely to distort the prioritisation".
- Lower ratings and "not relevant" or unassessed checklist items are counted and shown, but not listed.
- Each priority item links to LEAP v2.0 E1–E3 (dependencies) or E1–E4 (impacts; E4 = impact materiality).
- The step also shows each site's sensitive-location screening from Locate: protected-area band and water-scarce flag.

## 3. Assess: risk and opportunity register (step 5)

- **Categories** (Recommendations Oct 2026):
  - physical risk: acute, chronic (Table 1, p. 40)
  - transition risk: policy, market, technology, reputational, liability (Table 2, p. 41)
  - systemic risk: ecosystem stability, financial stability (p. 42)
  - opportunities, business performance: markets, capital flow and financing, resource efficiency, products and services, reputational capital (Figure 18, p. 45)
  - opportunities, sustainability performance: sustainable use of natural resources; ecosystem protection, restoration and regeneration (Figure 18, p. 45)
- Each entry records type, category, description, likelihood, magnitude, time horizon, value-chain position, related sites and response.
- **Likelihood and magnitude** are qualitative labels (high / medium / low / not assessed). The tool does not convert them to numbers, multiply them, draw a heat map or rank by them. LEAP v2.0 A3 (p. 204) describes the likelihood-and-magnitude approach; the thresholds belong to the company's risk appetite.
- The user defines the time horizons (LEAP v2.0 p. 42: preparers describe how they define short, medium and long term).
- `checkEntry` lists missing or inconsistent fields, for example an opportunity with a risk category. `summariseRegister` counts entries by group and horizon.

## 4. TNFD core global disclosure metrics (step 6)

Annex 1 (October 2026) lists these rows: GHG (unnumbered, "Refer to ISSB's IFRS S2"), C1.0, C1.1, C2.0, C2.1, C2.2, C2.3, C2.4, C3.0, C3.1, C4.0, C5.0, C5.1, C5.2, C7.0, C7.1, C7.2, C7.3, C7.4. There is no C6.x.

Status labels are calculated, user input, not calculated, and not applicable. The basis of disclosure is comply-or-explain (p. 98), so the reason field is carried into the report for rows that are not calculated or not applicable.

| Metric | How the tool fills it |
|---|---|
| GHG | From the net-zero pathway workspace: Scope 1, Scope 2 location-based, Scope 2 market-based (only when instruments are entered), Scope 3 (calculated categories). Headline value = Scope 1 + Scope 2 location-based. Not calculated when that workspace has no emissions. |
| C1.0 | Controlled/managed area = Σ site area (ha) ÷ 100 (km²). Disturbed and rehabilitated/restored areas (km²) are user entries. Total = sum of the components entered, as Annex 1 defines the metric as a sum. Sites without an area are listed. |
| C2.1 | Total = Σ site discharge (m³). Freshwater and other (footnote 73, GRI 303-4) are user entries; a split that does not add up to the total is flagged. |
| C3.0 | Withdrawal = Σ site withdrawal × water-scarce flag. Consumption = Σ (withdrawal − discharge) × flag (footnote 75, GRI 303-5). Water sources of the water-scarce sites are listed (footnote 76). The flag is the Locate result: Aqueduct 4.0 baseline water stress High or Extremely High (see methodology §13). Sites without a stress value are left out and listed; when no site with withdrawal has a stress value, the metric is not calculated (empty, not 0). Consumption is empty when a water-scarce site has no discharge. |
| C1.1, C2.0, C2.2, C2.3, C2.4, C3.1, C4.0 | User entries in the fields the metric text names (for example C2.4: PM, NOx, VOC, SOx, NH3 in tonnes), plus a note. No factors are provided. |
| C5.0–C5.2, C7.0–C7.4 | Text entered by the user, with guidance and links (LEAP v2.0 Annex 2; TNFD glossary for "vulnerable"; IUCN Global Ecosystem Typology; SBTN HICL for C3.1). Table 5 gives only a category (risk/opportunity) for C7.x; the short names shown are the tool's labels. |

All sums use 12 significant digits to remove floating-point noise. The formula is printed next to each calculated value, for example `Σ 52000 × 0 + 86000 × 1 = 86000 m³`.

## 5. Prepare: recommended disclosures and draft wording (step 7)

- The 14 recommended disclosures, verified against Figure 22 (p. 56):
  - Governance A, B, C
  - Strategy A, B, C, D
  - Risk and impact management A(i), A(ii), B, C
  - Metrics and targets A, B, C
- For each disclosure the screen shows the quoted recommendation and which tool outputs inform it:

| Disclosure | Tool outputs used |
|---|---|
| Strategy A | Evaluate, Assess |
| Strategy B | Assess |
| Strategy D | Locate, Evaluate |
| RIM A(i) | Locate, Evaluate, Assess |
| RIM B | Assess |
| MT A, MT B | Core metrics |
| All others | None |

- Each disclosure also gets **draft wording built by fixed sentence templates** from the inputs (`buildDisclosureDrafts`). No generative model is used.
- Content the tool cannot support is marked `[작성 필요: …]` / `[To be written: …]`.
- Status:

| Status | Meaning |
|---|---|
| draft | The template had inputs to work with. |
| to be written | The tool has nothing to contribute. |
| written by user | The user edited the wording; the edit is stored locally and can be reverted to the draft. |

- Strategy D wording separates **candidate sensitive locations** from **candidate material locations**:
  - Sensitive: a protected area inside or within 5 km, or a water-scarce flag.
  - Material: sites with priority items.
- The wording states that the distance bands and the water rule are this tool's screening criteria, not TNFD values. Key biodiversity areas, ecosystem integrity and value-chain locations are left as "to be written".

## 6. Report, exports and verification (step 8)

- **A4 report** with these sections, printed with the browser's print dialog:
  - cover
  - scope and sites
  - Locate table and SVG maps
  - priority items
  - register
  - core metrics
  - disclosure table
  - data sources and terms
  - limitations
- **Combined climate and nature report**: available when the net-zero pathway workspace has emissions. Part 1 is the climate report body and Part 2 the nature report.
- **XLSX** sheets: Sites, Locate, Dependencies-impacts, Risks-opportunities, TNFD core metrics, Disclosures. The combined mode adds a Climate summary sheet.
- **CSV**: core metrics and sites.
- The climate workbook gains a **"TNFD core metrics" questionnaire sheet**, filled from the nature workspace (`tnfdQuestionnaire`, `tnfdFacts`).
- The KSSB sheet carries a context note on the ISSB Exposure Draft *IFRS Sustainability Disclosure Practice Statement 1 Nature-related Disclosures* (October 2026, comments to 19 February 2027). The note is context only and fills no fields.
- **Verification package and fingerprint.** `CalculationSpec.nature` (`src/core/nature/package.ts`) holds:
  - site inputs
  - Locate values derived from bundled data (province, Aqueduct gid/category, water-scarce flag, protected-area hits)
  - bundled dataset ids and versions
  - versions of the metric and framework definitions, and the minimal metric definitions
  - metric entries
  - checklist marks
  - ENCORE ratings matched to sites
  - the register
- Site names and disclosure wording are excluded, as the company name is excluded from the climate part.
- `verifyPackage` recomputes the nature results (core metrics and priority items) from the package alone.
- Packages and fingerprints without nature input are unchanged from round 5.
- When checking a package, differing nature dataset versions are reported.

## 7. Limitations

- Screening and compilation only. The output is not TNFD-confirmed, certified or assured.
- Protected-area screening covers 22 Korean national parks; designated sites in England only (Natural England: SSSI, NNR, SAC, SPA, National Parks, AONB; Scotland, Wales and Northern Ireland are not screened); US PAD-US areas with GAP Status 1–2 and at least 1,000 acres (smaller and GAP 3–4 areas are not screened); and Japanese natural park areas from the MLIT A10 2015 edition, excluding Okayama (non-commercial licence) and without park names. China is not screened. WDPA, KBAs and species data cannot be bundled under their terms. See [methodology](methodology.md), section 13.9.
- Bundled boundaries are simplified (50 m England and Japan; 200–400 m US; 100 m Korea). Results near a boundary need checking against the source data.
- Distance bands and the water-scarcity rule are this tool's criteria.
- ENCORE ratings describe potential dependencies and impacts of an activity, not of a site.
- No financial effects are estimated (C7.x are user entries). No state-of-nature metrics are calculated (C5.x).
- Draft wording needs review before publication.
- Japanese and Chinese interface strings of the Nature workspace were translated by KYNES Institute (round 11) and have not been reviewed by native speakers. Bundled data labels (TNFD categories, ENCORE service names, metric names, ISIC names, dataset notes) exist in Korean and English only and are shown in English, marked `lang="en"`. TNFD phase names (Locate, Evaluate, Assess, Prepare) are kept in English with a plain gloss because no official Japanese or Chinese TNFD translation was checked.
