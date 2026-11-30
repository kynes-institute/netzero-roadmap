# Changelog

## 1.0.0 — 2026-11-30

First stable release. Same content as 1.0.0-rc.1 (rounds 1–11) with the version number changed; reproducibility codes therefore differ from rc.1 codes for the same inputs.

### Contents (as 1.0.0-rc.1)

First release candidate. It brings together the development rounds 1–7 that were published as 0.4.0-dev on the `feat/v0.4-audit-trail` branch.

### Summary of the development rounds
- **Audit trail** (round 1): calculation ledger (activity × factor = emissions, with source, version, GWP basis and status), SHA-256 reproducibility code, verification package that recalculates and compares; buyer questionnaire exports (generic supplier template, EFRAG VSME B3, KSSB No. 2, CDP SME); SBTi SME pre-check (FAQs v6.2, Checklist v4.1); offline CLI.
- **Accuracy hardening** (round 2): market-based Scope 2 from a contractual instrument register (GHG Protocol Scope 2 Guidance 2015); fuel energy in MWh from official calorific values (Korea, US); SBTi default ambition from Checklist v4.1 Table 1.
- **Scope 3** (round 3): relevance screening of all 15 categories; activity-based calculation with UK DESNZ 2026 and US EPA Hub 2025 factors (labelled proxies elsewhere); spend-based lines only with a user factor.
- **Countries and languages** (round 4): Japan and China (partial) packs; Japanese and Simplified Chinese interface and exports.
- **Nature track** (rounds 5–6): TNFD LEAP Locate (Korean national parks, WRI Aqueduct 4.0 water stress, provinces, offline maps), Evaluate, Assess, the 19 TNFD core global metrics, the 14 recommended disclosures with template-built drafts, nature and combined reports, nature inputs in the verification package.
- **Product finish** (round 7, below): start screen, MCP server, documentation, demo assets, offline precache, audit pass.
- **Nature coverage** (round 8, below): protected areas for England, the US and Japan; ENCORE import robustness.
- **Review fixes** (round 10, below): work-file validation and CSP, keyboard focus, C3.0 and cash-flow corrections.
- **CI and owner decisions** (round 11, below): keyboard-reachable scrolling tables, measure start-year rule, Japanese and Chinese nature track.

### Round 11 (2026-11-30): CI green; owner decisions
- **CI**: GitHub Actions failed on two axe checks (`scrollable-region-focusable`) on the nature report. With the Linux fonts on the runner a table wrapper overflowed horizontally and could not be reached by keyboard; with macOS fonts it did not overflow, so the local run passed. After every render and on resize, a `.table-wrap` that overflows now becomes a named, focusable region (`tabindex="0"`, `role="region"`); wrappers that fit stay out of the tab order. A new e2e test forces overflow at 480 px on both tracks, independent of fonts.
- **Measure start year** (owner decision, delegated to the assistant): a measure starts in the year after the base year or later. Core: `firstMeasureYear`, `invalidMeasureStartYears`, `checkMeasureStartYears` (`buildMilestonePathway` throws with the measure names), `clampMeasureStartYears`. App: the start-year input has `min` = base year + 1 and a rule line; an earlier year typed in, an older work file or a later base year moves the start year to base year + 1 and a notice names the measures. The round 10 cash-flow window (`cashflowStartYear`) is kept for direct callers of `cashflow`.
- **China pack** (owner decision): unchanged — individual values with source citation, status "partial", licence note on screen, in the report and in the README coverage tables of all four languages; e2e now asserts the licence sentence.
- **Nature track in Japanese and Chinese** (owner decision): all nature strings (`NDICT`) translated in the plain style of round 4 (`app/i18n.nature.ja.ts`, `app/i18n.nature.zh.ts`), as are the disclosure draft templates (`src/core/nature/disclosures.ts`). TNFD phase names stay in English with a gloss (no official translation checked). Bundled data labels exist in Korean and English only and are shown in English with `lang="en"`. The `lang="en"` fallback on the whole screen and the start-screen note "shown in English" are removed. Round 4 added no on-screen note about unreviewed translations for the climate track, so none is added here; the READMEs keep their note.
- **Keyboard entry of negative numbers**: the pull-request CI run lost the minus sign of a longitude typed right after Tab ("-2.24" became "2.24"). A number field holding a partial entry such as "-" reports an empty value, and a re-render queued by the previous field (or by boundary data finishing loading) replaced the field with that empty value. Re-renders now wait while the focused number field holds a partial entry; boundary-data loads use the same queued render. New e2e test reproduces the case deterministically.
- **Report limitation** (ko/en): "protected-area screening is limited to the bundled data (22 Korean national parks)" was out of date since round 8; it now refers to the data listed under data sources and terms.
- Tests: 152 unit tests (start-year rule; ja/zh disclosure drafts); 109 e2e tests (partial number entry; narrow-window tables on both tracks, start-year flows, ja/zh nature screens with an English-phrase check, axe on every step, ja/zh exports; China licence note).

### Round 10 (2026-11-30): independent review and fixes
- **Security**: work files opened with "Load" are type-checked field by field before use (a crafted file could previously place markup in number fields and run script in the app). The built page carries a Content Security Policy (`default-src 'self'`, `script-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `form-action 'none'`) and `no-referrer`; all external links use `noopener noreferrer`. CSV cells that a spreadsheet would read as a formula get a leading apostrophe (`csvText`).
- **Keyboard access**: editing a field re-rendered the screen and dropped keyboard focus, so a value typed after Tab was lost (e.g. site coordinates). Renders after a change now wait until focus has moved and restore it; on a step change focus goes to the step heading.
- **C3.0**: when no site with withdrawal has a water-stress value, withdrawal and consumption from water-scarce areas are "not calculated" instead of 0 m³.
- **Cash flow**: the table starts at the earliest measure start year when that is on or before the base year, so the investment is no longer dropped (`cashflowStartYear`); subsidy rates outside 0–100% are rejected by `simplePayback` and `cashflow`.
- **Nature sites** start in the country of the net-zero workspace (from the browser language when empty) instead of the UK for every non-Korean user. The start screen lists the bundled protected-area sets (Korea, England, US, Japan) in all four languages.
- **Performance**: the Excel writer is loaded on the first export; the first-load script is 200 kB gzipped (was 240 kB).
- **Provenance**: 20 bundled values across KR, UK, US, JP and CN were re-checked against their primary sources (round 10 review); all matched.
- Tests: 150 unit tests (C3.0 undetermined case, cash-flow window, subsidy range, CSV injection, exact Scope 1 value); 6 e2e tests (`e2e/review-fixes.spec.ts`: keyboard Tab flows on the sites and energy steps, a crafted work file, CSP and no violations across both tracks and exports, site country default, axe), 106 in total.

### Round 8 (2026-11-30): protected areas for the UK (England), US and Japan; ENCORE import
- **England** (`data/nature/protected/gb-ne.json`, `scripts/nature/build-gb-protected.ts`): Natural England open data, OGL v3.0 with the Ordnance Survey attribution — 4,128 SSSIs, 226 NNRs, 260 SACs, 88 SPAs, 10 National Parks, 34 AONBs; merged by site code, Douglas–Peucker 50 m; small sites kept at a finer tolerance instead of being dropped. Scotland, Wales and Northern Ireland are reported as "not screened" (licences of NatureScot, NRW and DAERA data not verified in this round).
- **United States** (`us-padus.json`, `build-us-padus.ts`): USGS PAD-US web service, public domain. Selection rule: GAP Status 1–2 and at least 1,000 acres (7,677 features, 7,548 areas); tolerance 200 m (400 m for units of 1,000 km² or more); rings under 0.25 km² dropped except each unit's largest. The values were set by the 3 MiB per-country budget (US now 2,766 KiB gzipped).
- **Japan** (`jp-a10.json`, `build-jp-a10.ts`): MLIT National Land Numerical Information A10, 2015 edition only (CC BY 4.0 per the dataset page, "岡山県のみ非商用"); Okayama is never read. Natural park areas, special zones and special protection zones for 46 prefectures, 50 m tolerance. The source has no park names, so areas are labelled by prefecture and zone type; the 2015 vintage is stated in the dataset title and coverage note.
- **Coverage gaps**: datasets list excluded units (`coverageGaps`); `locateSite` returns `coverage` = full, gap or unknown per dataset; the Locate table, XLSX, Evaluate step and MCP `nature_locate` report it. Japanese sites given only by coordinates carry a note that the Okayama exclusion could not be checked (no prefecture outlines are bundled).
- **Data format**: the three new files store rings as delta-encoded integers at 1e-4 degree (`src/core/nature/codec.ts`; lossless at the stored precision, ~40% smaller gzipped). Build helpers without dependencies: ArcGIS feature-service download (`scripts/nature/arcgis.ts`), shapefile and dBASE reader (`scripts/nature/shapefile.ts`).
- **Offline**: the three new files (2.8–7.4 MB each before compression) are no longer precached on the first visit; the service worker stores them when a site in that country is first screened.
- **Locate screen**: hits show the designation type; the attribution line of each protected-area dataset is shown under the notes; the map draws only rings near the site.
- **ENCORE import**: a synthetic fixture (`test/fixtures/encore-synthetic/`, clearly labelled, ratings invented) follows the structure documented in the ENCORE Country Dashboard Methodology v3.0 (group/class level, 25 services, VH–VL/NA/ND, the "ISIC level used for analysis" column). The parser now uses that level column to pick the group or class code per row, detects the CSV delimiter from the widest of the first ten lines (a title line with a semicolon had broken comma files), and no longer classifies a dependency file as pressures because of the service name "Mediation of sensory impacts". Unrecognised files get a specific message: wrong file type, XLSX not readable, empty, no ISIC code column (with the column names read), no rating columns, no valid ratings.
- **TNFD C7.0/C7.1 guidance** quotes the TNFD Glossary entry "Vulnerability" (Recommendations, October 2026, p. 163) and footnote 80 (p. 104).
- External links: NatureScot SiteLink, DataMapWales and DAERA protected areas added for the nations not screened.
- Tests: 17 unit tests (`test/nature-coverage.test.ts` 13; ENCORE fixture and diagnosis 3; glossary 1; 149 in total), 4 e2e tests (`e2e/nature-coverage.spec.ts`: a Lake District and a Yellowstone site through Locate, Evaluate and the report; Scotland, Okayama and Hakone coverage notes; ENCORE fixture import and error messages; same-origin loading and axe on the Locate screen).

### Round 7 (2026-11-30): start screen, MCP server, docs, release candidate
- **Start screen** for both tracks in Korean, English, Japanese and Chinese: three lines per track, what to prepare, what you get, the privacy guarantee, and one-click example companies for each track (`app/i18n.home.ts`). The nature card notes that the track is shown in English in the Japanese and Chinese interface.
- **Mobile**: layouts fixed for 360 px width (grid column minimum, form controls, buttons, KPI tiles); an e2e test checks every step of both tracks for horizontal overflow.
- **Offline**: the build writes the list of all built files into `sw.js` (`vite.config.ts`), so the app, including lazily loaded nature data, works offline after the first visit; cached responses are matched regardless of `Vary`. The service worker also registers on `localhost` so that this is tested.
- **MCP server** `netzero-roadmap-mcp` (`cli/mcp-server.ts`, `npm run mcp`): local stdio JSON-RPC, no SDK, no network; tools `list_countries`, `get_emission_factor`, `calculate_footprint`, `sbti_sme_precheck`, `nature_locate`. `calculate_footprint` returns the same reproducibility code as the web app and CLI. Docs: `docs/mcp.md`.
- **Docs**: README rewritten as the landing page (two tracks, demo GIFs, AI comparison, coverage table with factor statuses, privacy, MCP/CLI, contributing, citation); ko/ja/zh READMEs shortened and synchronised; `docs/add-a-country.md` (nature data, translations), CONTRIBUTING, SECURITY, issue templates (country pack, data correction, translation, nature dataset); release notes draft `docs/release-notes-1.0.0.md`.
- **Demo assets**: `docs/demo.gif` (net-zero flow) regenerated and `docs/demo-nature.gif` added from Playwright screenshots (ffmpeg); English social preview updated for both tracks and five countries.
- `engines.node` set to `>=22.18` (TypeScript type stripping), matching docs/cli.md; tests run on Node 22 locally and Node 24 in CI.
- The engine version is part of the reproducibility code, so codes made with 0.4.0-dev differ from codes made with 1.0.0-rc.1 for the same inputs; verification packages from 0.4.0-dev still recalculate and report the version difference.
- Tests: 9 unit tests (`test/mcp.test.ts`; 132 in total), 11 e2e tests (`e2e/home.spec.ts`: start screen in four languages with axe, example companies, 360 px overflow on every step, console errors and 404s, offline after first load, copy check; 96 in total).

### Known limitations of 1.0.0
- Results are indicative; not third-party verification or assurance, and the SBTi pre-check is not SBTi validation.
- Targets and pathways cover Scope 1·2. The Scope 3 total is the sum of calculated categories only. No official Korean, Japanese or Chinese Scope 3 factors are bundled.
- Japanese and Chinese factors are CO2 only; the China pack has no confirmed open-data licence (numeric values with attribution, marked partial). Fuel energy (MWh) is not calculated for Japan, China and UK liquid fuels.
- CDP SME question numbers are partly unconfirmed (topic names used where no number was found).
- Nature track: directly operated sites only (no value chain); protected-area screening for the 22 Korean national parks in the source file (Palgongsan missing), designated sites in England, PAD-US GAP 1–2 areas of 1,000 acres or more and Japanese natural park areas of 2015 (Okayama excluded, no park names); none for China, Scotland, Wales and Northern Ireland; simplified boundaries; no WDPA, KBA or IBAT data; the ENCORE file layout is not yet checked against a real download; Japanese and Chinese screens of the track are in English.
- Japanese and Chinese translations, and Korean translations of TNFD text, have not been reviewed by native speakers or against official translations.
- The A4 print layout has been checked on screen, not in every browser's print preview.

## 0.4.0-dev — development rounds 1–6 (superseded by 1.0.0-rc.1)

### Round 6 (2026-11-30): Nature module, part 2 — Evaluate, Assess, Prepare and the nature report
- **Nature track now has eight steps**: sites, Locate, dependencies and impacts, *Evaluate: priorities*, *Risks and opportunities*, *TNFD core metrics*, *Disclosures*, *Report*. Reporting company and year on step 1; fictional example company (KO/EN, labelled 예시/example) with two Korean sites.
- **Evaluate** (`src/core/nature/evaluate.ts`): per site, items rated VH or H in a user-loaded ENCORE file and items the user marked relevant; lower ratings counted, never summed or scored (LEAP v2.0 p. 55). Each item links to LEAP v2.0 E1–E3 / E1–E4 with section and page; the Locate screening is shown per site.
- **Assess** (`assess.ts`): register in TNFD categories (physical acute/chronic; transition policy/market/technology/reputational/liability; systemic; opportunity categories of Figure 18), with qualitative likelihood and magnitude, user-defined time horizons, value-chain position, sites and response. Category definitions quoted (CC BY 4.0) with Korean translation. No scores or heat maps.
- **TNFD core global metrics** (`metrics.ts`, `data/nature/tnfd-core-metrics.json`): all 19 rows of Annex 1 (Oct 2026), checked against the source — GHG (unnumbered), C1.0–C4.0, C5.0–C5.2, C7.0–C7.4; no C6.x exists. C1.0 = Σ site ha ÷ 100 (+ user disturbed/restored), C2.1 = Σ site discharge, C3.0 = Σ withdrawal × water-scarce flag and Σ (withdrawal − discharge) × flag with water sources; GHG from the net-zero workspace. Status calculated / user input / not calculated / not applicable, with a comply-or-explain reason. Per-site water table on the metrics step.
- **Prepare** (`disclosures.ts`, `data/nature/tnfd-framework.json`): the 14 recommended disclosures of Figure 22 (Governance A–C, Strategy A–D, Risk and impact management A(i), A(ii), B, C, Metrics and targets A–C), coverage by tool output, and draft wording from fixed templates (KO/EN), with "[작성 필요 …]" for content the tool does not cover; user edits are stored and can be reverted.
- **Report**: A4 nature report (cover, scope and sites, Locate table and maps, priorities, register, metrics, disclosure table, sources and terms, limitations), XLSX (사업장, 위치확인, 의존·영향, 위험·기회, TNFD 핵심지표, 공시 대응), CSV; **기후·자연 통합 보고서** when the net-zero workspace has emissions.
- **Verification package and fingerprint** include nature inputs (`CalculationSpec.nature`, `src/core/nature/package.ts`): site inputs, Locate-derived values, bundled dataset versions, metric definitions and entries, checklist marks, matched ENCORE ratings and the register; site names and wording excluded. Results recomputed on verification; packages without nature input unchanged.
- **Questionnaires**: new "TNFD 핵심지표 / TNFD core metrics" sheet in the climate workbook, filled from the nature workspace. KSSB sheet carries a context note on the ISSB Exposure Draft Practice Statement 1 Nature-related Disclosures (Oct 2026, comments to 19 Feb 2027); context only.
- Docs: `docs/nature-methodology.md` (+ `.ko.md`), NOTICE, README, ROADMAP.
- Tests: 15 unit tests (`test/nature-leap.test.ts`; 123 in total), 6 e2e tests (`e2e/nature-leap.spec.ts`: full KR flow with exports and package check, EN example and combined report, privacy, axe ko/en, ja/zh; 85 in total).

### Round 5 (2026-11-30): Nature module, part 1 — data layer and TNFD LEAP "Locate"
- **New track "자연·생물다양성 / Nature"** (topbar switch next to the net-zero pathway; separate local state). Steps: sites (name, country, coordinates or province, area, ISIC), Locate results, activity dependency/impact check. Evaluate, Assess, Prepare and the report follow in round 6.
- **Locate table per site**: national parks inside / within 1 km / within 5 km with names and distances; WRI Aqueduct 4.0 baseline water stress category and the TNFD C3.0 "water-scarce area" flag (High or Extremely High; rule and its difference from the TNFD glossary's UN-Water thresholds stated); province matched from coordinates (or selected); data coverage ("screened with …" / "not screened"); external-check links (Protected Planet, IBAT, KBA, Aqueduct atlas, ENCORE, national sources). Per-site SVG map from bundled outlines; no tiles or network.
- **Data** (`data/nature`, 548 KiB gzipped, lazy-loaded per country): geoBoundaries gbOpen ADM0/ADM1 for KR, JP, CN, GB, US (licence field checked; JPN ADM1 is ODbL and is excluded); Aqueduct 4.0 bws/Tot rows with a province crosswalk (6 manual fixes; Taiwan, Hong Kong, Macau and five US territories recorded as not matched); Korea National Park boundaries rebuilt from the vertex CSV (22 parks; Palgongsan, the 23rd, is not in the source); ISIC Rev.4 sections/divisions with titles checked against Eurostat NACE Rev.2; TNFD LEAP Table 7 pressure names (CC BY 4.0); ENCORE ecosystem-service names in a separate CC BY-SA 4.0 file.
- **Licensing decisions** (made on the owner's behalf): bundle only CC BY 4.0, public-domain or unrestricted data; never WDPA, KBA, IBAT/STAR, IUCN Red List, GADM, NHM BII v2.1.1 or ENCORE ratings. US PAD-US, UK Natural England and Japan A10 are not bundled in this round, so protected areas in those countries are "not screened".
- **ENCORE import**: a user-downloaded ENCORE CSV/XLSX is read in the browser (header-name based; wide and long layouts; XLSX read with the platform's DecompressionStream), filtered by ISIC and shown with the CC BY-SA 4.0 attribution and a "changes made" note. Without a file, a name-only checklist where the user marks relevance.
- **Core** (`src/core/nature`, dependency-free): point-in-polygon (even-odd), planar distance to edges (checked against haversine), Douglas–Peucker, ADM1 lookup, protected-area bands, water stress lookup, crosswalk, ENCORE parser, ISIC helpers.
- **Build scripts** (`scripts/nature`, `npm run nature:build`, `npm run nature:size`); size budget 3 MiB gzipped per country.
- **Footer**: data sources and terms for every bundled dataset.
- Japanese and Chinese screens show this track in English (marked `lang="en"`) until translations are reviewed.
- Tests: 23 unit tests (`test/nature.test.ts`), 11 e2e tests (`e2e/nature.spec.ts`, incl. privacy and axe in four languages).

### Round 4 (2026-11-30): Japan and China country packs; Japanese and Chinese interface
- **Japan pack** (`data/countries/jp.json`, `data/factors.jp.json`, JPY). Sources downloaded and checked value by value:
  - MOE 算定・報告・公表制度「算定方法・排出係数一覧」(ichiran_2025r): fuels calculated as Annex 1 heat value × Annex 2 carbon factor × 44/12 (diesel, gasoline, kerosene, heavy fuel oil A, LPG); CO2 only, status `partial`. Values agree with the list's rounded reference table.
  - MOE/METI 電気事業者別排出係数一覧, FY2026 submissions (FY2024 results, updated 2026-08-03): location-based default = 代替値 0.000416 t-CO2/kWh; second profile with 全国平均係数 0.000423. Supplier- and menu-specific factors are market-based and not bundled.
  - MOE/METI ガス事業者別排出係数一覧 (2026-06-30): city gas 代替値 2.05 t-CO2/thousand m³.
  - Refrigerants with the scheme's GWPs (Cabinet Order Art. 4, AR5): HFC-32 677, HFC-134a 1,300; R-410A 1,923.5 derived from the blend composition.
  - Licence: 公共データ利用規約 第1.0版 (PDL1.0), stated on env.go.jp; the Digital Agency states PDL1.0 is compatible with CC BY 4.0. Attribution in NOTICE and the data file.
  - No support-programme list (none verified in this round).
- **China pack** (`cn`, CNY), status **partial** and shown as such on the company and energy steps and in the report:
  - Electricity: MEE/NBS Notice No. 47 of 2025, 2023 national average 0.5306 kgCO2/kWh (location-based). Regional and provincial factors are not bundled; the notice's factor excluding market-traded non-fossil electricity (0.6096) is described but not applied.
  - Fuels: 工业其他行业企业温室气体排放核算方法与报告指南（试行）Appendix 2 Table 2.1 (NDRC 2015-1722): NCV × carbon content × oxidation × 44/12, CO2 only; inputs by mass. The table header says tC/GJ but the values are tC/TJ; 10⁻³ is applied and stated.
  - No refrigerant factors. No open-data licence was found; numeric values only, with attribution.
- Scope 3: UK DESNZ factors selectable as labelled proxies for JP and CN, as for KR; fuel-based Scope 3 uses each pack's mobile fuel factors.
- **Japanese and Simplified Chinese interface** (`app/i18n.ja.ts`, `app/i18n.zh.ts`): every string translated; language switcher KO/EN/JA/ZH; the browser language is read locally on first visit (zh-* → Simplified Chinese). Report, Excel sheet names and headers, CSV and verification-package labels follow the interface language. Data labels gained `labelJa`/`labelZh` (and `nameJa`, `descriptionJa`, `sheetJa`… ) in Scope 3, target rules, measure templates, SBTi criteria, questionnaires, factor sets and country inputs; notes fall back to English.
- Chart labels (aria) localised; currency units and chart scales per country and language.
- README.ja.md, README.zh.md, docs/why-not-just-ask-an-ai in Japanese and Chinese; `docs/add-a-country.md` updated (sources, licence check, four-language labels, `packStatus`).
- CLI accepts `JP` and `CN`.

### Round 3 (2026-11-30): Scope 3 screening and activity-based categories
- New step 3 "Scope 3": relevance screening for all 15 categories of the GHG Protocol Corporate Value Chain (Scope 3) Standard (descriptions summarised from Table 5.4; criteria from Table 6.1), with relevant / not relevant / not screened and a reason per category. No numeric defaults.
- Activity-based calculation (`data/scope3.json`, `src/core/scope3.ts`) with factors traced to the source row or table:
  - UK DESNZ 2026 flat file v1.2 (OGL v3.0), 56 rows by ID: freight per tonne-km (categories 4, 9), business travel and commuting per passenger-km or vehicle-km, hotel nights (category 6, optional), waste by treatment (category 5), primary materials (category 1, average-data). Aviation factors without the radiative-forcing uplift.
  - US EPA GHG Emission Factors Hub 2025 Tables 8–10 (public domain), 30 factors; CO2e derived from the gas-specific values with the Hub's AR5 GWPs (status `derived`); Table 9 waste factors are AR4-based as published.
  - Fuel-based method (Technical Guidance formula 4.1) for categories 4, 6, 7, 9 using the active profile's Scope 1 mobile-combustion factors, so Korean users can use Korean official fuel factors.
  - Korea: no Korean official distance, waste or material Scope 3 factor was confirmed from a primary source; UK factors can be chosen explicitly and are labelled "[UK proxy]" with status `proxy`.
- Spend-based estimate as a separate, optional path with the user's own factor (kgCO2e per currency unit), its source and price year; no spend factors are bundled.
- Scope 3 in the summary panel, report (screening table and formulas), calculation ledger and CSV (with category), Excel (`Scope 3` sheet), supplier CSV, reproducibility code and verification package (unchanged codes when no Scope 3 is entered), CLI (`scope3` input).
- Questionnaires: CDP SME 20.7, KSSB 29⑴㈎③ and 29⑴㈔①, B38–B40, VSME paragraphs 50–53, generic template G16–G19 are filled when Scope 3 was calculated and stay "not calculated" otherwise.
- SBTi pre-check: the Scope 3 item shows screening progress, calculated vs. relevant-but-missing categories, and the 40% share that FAQ v6.2 Q43 (NT C27) lists as a recalculation trigger. It stays "to check" because the commitment to measure and reduce Scope 3 is declared at submission (FAQ Q2, Q46: no near-term Scope 3 target is required for SMEs).
- Long-term view: optional net-zero pathway across Scope 1, 2 and calculated Scope 3 (FAQ v6.2 Q25: at least 90% by 2050); near-term target stays Scope 1·2. Measures can be marked "Scope 3" and then count only in that view.
- The step order changed (Scope 3 is step 3); saved work files are moved to the same screen on load.

### Round 2 (2026-11-30): accuracy hardening
- **Default near-term target changed to SBTi SME Target Validation Checklist v4.1 Table 1** (minimum ambition 4.2% × (target year − base year); base years 2015–2026, target years 2030–2037, all 96 cells checked against the PDF). Owner decision, delegated to the assistant (KYNES Institute, round 2 instructions). Effect on the example company: target 2030 changes from −42% (1,183 tCO2e) to −21% (about 1,611 tCO2e). The Corporate Manual v2.1 table stays as a selectable legacy option, labelled as retired.
- Target year selection (2030–2037) for the v4.1 option; base years from 2015
- SBTi facts corrected against the PDFs: Corporate Net-Zero Standard V2.0 published 2026-06-11, effective 2027-02-01 (V2.0 criteria, version history); version 1 open for target setting until end-2027 (V2.0 executive summary). The net-zero rule now cites SME FAQs v6.2 Q25–Q26 and Checklist v4.1 2.1.2–2.1.3 instead of the June 2024 FAQs. Pre-check references now include SME Criteria Assessment Indicators v1.2.
- Market-based Scope 2 (GHG Protocol Scope 2 Guidance 2015): contractual instrument register (REC, green premium, third-party PPA, direct PPA, on-site generation; MWh, vintage, certificate or contract id, quality-criteria confirmation); location-based factor as disclosed fallback where no residual mix exists; shown in the summary, emissions, report, ledger, Excel, CSV, questionnaires (KSSB 29⑴㈓ and B31, CDP 20.5, generic template) and the verification package. Empty register = unchanged reproducibility codes.
- Energy in MWh for VSME B3: `data/energy-content.json` with net calorific values from the Energy Act enforcement rule annex (Korea) and HHV from the EPA GHG Emission Factors Hub 2025 Table 1 (US); renewable / non-renewable split from on-site generation and counted instruments
- CDP SME 2026 question numbers from CDP's Bite-Sized Guidance 2026 (20.4, 20.5, 20.7, 20.8, 20.12, 20.15–20.15.2, 20.16–20.16.2, 20.17–20.17.1)
- GHG Protocol Corporate Standard chapter references in the generic template checked against the PDF (reporting period → ch. 9; GWP → ch. 6)
- Quick links from the summary panel and the report to the instrument register, SBTi pre-check, calculation ledger, questionnaire templates and verification package; A4 print layout fixed (no mid-word breaks, no horizontal overflow, small tables kept on one page) and checked in e2e
- The round-1 free-text "market-based Scope 2" input is replaced by the register (old values in work files are ignored)
- CLI: `instruments` input; market-based Scope 2 and energy in the output

### Round 1
- Calculation ledger (산정 근거표): activity × factor = emissions per line with factor id, value, profile, GWP basis, status, source title, URL and version; on the report, in print, as an Excel sheet and as CSV
- Reproducibility code (재현 확인 코드): SHA-256 of canonical JSON of inputs, factors used, dataset and engine version (Web Crypto, no dependency); shown on the report, Excel and CSV
- Verification package (검증 패키지, `kynes-netzero-verification/1`): save, re-open, recompute and compare; lists factor differences against the current dataset
- Questionnaire sheets in the Excel export: generic supplier template, EFRAG VSME B3, KSSB No. 2 GHG metrics, CDP SME (Module 20) — mappings in `data/questionnaires/`, uncomputed fields marked "not calculated"
- SBTi SME pre-check against SME FAQs v6.2 and Target Validation Checklist v4.1, with clause references; optional company inputs (employees, revenue, total assets, EUR rate, consolidation approach, market-based Scope 2)
- New target option from Checklist v4.1 Table 1 (4.2%/yr linear minimum); the default option is unchanged
- Offline CLI: `npm run calc` and `npm run verify-package`
- Docs: why-not-just-ask-an-ai (EN/KO), cli.md; methodology sections 6–8
- e2e: ledger, code, package round trip, Excel sheets, pre-check, CLI/browser code equality; privacy and accessibility checks extended to the new screens and exports

## 0.3.0 — 2026-11-30
- English interface (Korean/English toggle), English-first README and demo GIF
- Country packs: United Kingdom (DESNZ 2026 v1.2, OGL v3.0) and United States (EPA GHG Emission Factors Hub 2025, eGRID2023), alongside South Korea
- Currency-neutral engine (`capex`, `annualSaving`); work files from v0.2 are migrated automatically
- End-to-end tests in CI: user flows, a no-third-party-request privacy check, and axe accessibility checks; contrast fixes
- Offline support (service worker, web app manifest)
- Guide: docs/add-a-country.md

## 0.2.0 — 2026-11-29
- 2050 넷제로 장기 경로(SBTi 중소기업 넷제로 기준, Scope 1·2 부분) 추가, 다단계 목표 경로 엔진(`buildMilestonePathway`)
- 계산 도우미: 에너지 절감량·연료 전환량과 사용자 입력 단가로 감축량·절감액 계산(`estimateFromEnergy`)
- 작업 파일 저장·불러오기(JSON), 저장값 삭제
- Claude Design v1 화면 구성 반영: 상단 단계 탭, 요약 패널, 단계 머리말
- 데이터 검증 테스트, npm 배포용 라이브러리 빌드(`npm run build:lib`)

## 0.1.0 — 2026-11-29
- 계산 엔진: Scope 1·2 산정, SBTi 중소기업 트랙 목표, 연도별 경로, 회수기간·누적 현금흐름
- 데이터: korea-ghg-factors v0.1.0 계수, 목표 규칙, 지원사업 7건, 감축수단 템플릿 12종
- 웹앱: 단계형 입력, 그래프, A4 보고서(인쇄), 엑셀·CSV 내보내기
