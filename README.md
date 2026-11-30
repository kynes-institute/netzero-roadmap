<p align="center"><img src="docs/social-preview-en.png" alt="KYNES Net-Zero Roadmap" width="760"></p>

# KYNES Net-Zero Roadmap

**Free, open-source tool for SME suppliers who are asked for emissions data and reduction targets.** Turn utility-bill figures into Scope 1·2 emissions, an SBTi SME target, a 2030/2050 roadmap with payback, and a report you can send to your customer — in the browser, with no login and no data leaving your device.

[![ci](https://github.com/kynes-institute/netzero-roadmap/actions/workflows/ci.yml/badge.svg)](https://github.com/kynes-institute/netzero-roadmap/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

**[Try it →](https://kynes.institute/tools/roadmap/)** · [한국어](README.ko.md) · [日本語](README.ja.md) · [中文](README.zh.md) · [Methodology](docs/methodology.md) · [Roadmap](ROADMAP.md)

<p align="center"><img src="docs/demo.gif" alt="Demo: sample company from emissions to roadmap and report" width="820"></p>

## Why

Large companies now ask their suppliers for emissions data and science-based targets, but most small manufacturers have no carbon team. Commercial carbon platforms are priced for large firms, and spreadsheets hide where the numbers come from. This tool gives a supplier a credible first answer in an afternoon, with every factor traceable to an official source.

## What it does

- **Scope 1·2 emissions** from bills (kWh, m³/therms, litres/gallons, kg of refrigerant)
- **Scope 3 screening and activity-based categories**: relevance and reason for all 15 GHG Protocol categories; freight (tonne-km), business travel and commuting, hotel nights, waste and selected materials from UK DESNZ 2026 and US EPA Hub 2025 factors; optional spend-based lines with your own factor
- **SBTi SME targets**: by default the minimum near-term ambition from the SME Target Validation Checklist v4.1, Table 1 (4.2% × years; base years 2015–2026, target years 2030–2037, e.g. 21% for 2025→2030), the legacy Corporate Manual v2.1 options for comparison, and the 2050 net-zero pathway (≥90%)
- **Measures and payback**: plan measures by year; a helper converts energy savings and your tariffs into tCO2e and money saved
- **Cumulative cash flow** with an optional subsidy rate
- **Calculation ledger**: every line shows activity × factor = emissions, with the factor's source, version, GWP basis and status
- **Reproducibility code**: SHA-256 of the canonical inputs, factors used, dataset and engine version, printed on the report; a **verification package** (JSON) can be re-opened to recalculate and compare
- **Scope 2, location- and market-based**: a contractual instrument register (RECs, green premium, third-party and direct PPAs, on-site generation; MWh, vintage, certificate or contract id) feeds a market-based figure under the GHG Protocol Scope 2 Guidance (2015); without a residual mix the location-based factor is used and disclosed
- **Energy in MWh** for VSME B3: fuels converted with official calorific values (Korea: Energy Act enforcement rule annex, NCV; US: EPA Hub Table 1, HHV), with a renewable / non-renewable split
- **Questionnaire exports**: one set of inputs fills a generic supplier template, EFRAG VSME B3, KSSB No. 2 GHG metrics and CDP SME climate fields; fields the tool does not compute are marked "not calculated"
- **SBTi SME pre-check** against the SME FAQs v6.2 and Target Validation Checklist v4.1 (met / not met / to check, with clause references)
- **Outputs**: A4 report (print to PDF), Excel workbook, flat CSV for customer questionnaires, calculation-basis CSV, verification package, JSON work file
- **Nature track (TNFD LEAP Locate)**: sites by coordinates or province; national parks inside or within 1 km / 5 km (Korea), WRI Aqueduct 4.0 water stress and the TNFD C3.0 water-scarce flag, province matching, a simple offline map per site, TNFD sector guidance links, and an optional local import of your own ENCORE file. Only redistributable data are bundled; WDPA, KBA and IBAT are external links
- **Nature track, LEAP Evaluate–Prepare and report**: priority dependencies and impacts per site (ENCORE VH/H or user marks, never scored); a risk and opportunity register in TNFD categories with qualitative likelihood and magnitude; the 19 TNFD core global metrics of Annex 1 (C1.0, C2.1 and C3.0 calculated from site inputs, GHG from the net-zero pathway, the rest user input or not applicable with a reason); the 14 TNFD recommended disclosures with coverage and template-built draft wording; an A4 nature report, XLSX, CSV, a combined climate and nature report, and nature inputs in the verification package. Details: [docs/nature-methodology.md](docs/nature-methodology.md)
- **Korean, English, Japanese and Simplified Chinese** interface (browser language detected locally on first visit); exports follow the interface language; works offline once loaded

## Countries and data

| Country | Factor set | Licence |
|---|---|---|
| 🇰🇷 South Korea | [korea-ghg-factors](https://github.com/kynes-institute/korea-ghg-factors): national grid factor (K-ETS phase 4), Energy Act net calorific values, K-ETS guideline factors | CC BY 4.0 (compiled from official notices) |
| 🇬🇧 United Kingdom | DESNZ GHG conversion factors 2026 (v1.2) | Open Government Licence v3.0 |
| 🇺🇸 United States | EPA GHG Emission Factors Hub 2025, eGRID2023 | Public domain (US federal work) |
| 🇯🇵 Japan | MOE reporting scheme factor list (fuels: Annex 1 × Annex 2 × 44/12, CO2 only); MOE/METI electricity supplier list for FY2026 submissions (FY2024 results): default value 0.000416 t-CO2/kWh, national average 0.000423 as an alternative profile; city-gas default value 2.05 t-CO2/thousand m³; AR5 GWPs as in the scheme. Supplier- and menu-specific factors are market-based and not bundled | Public Data License 1.0 (PDL1.0, compatible with CC BY 4.0) |
| 🇨🇳 China (partial) | MEE/NBS Notice No. 47 of 2025: 2023 national average electricity factor 0.5306 kgCO2/kWh; fuels from the 2015 guideline for other industrial sectors, Appendix 2 Table 2.1 (CO2 only, inputs by mass); no refrigerant factors | No open-data licence found; numeric values only, with attribution; pack marked partial |

Every factor carries its source URL, version and a status: **verified** (read from the primary source), **partial** (e.g. CO2 only) or **derived** (combined by this project from official components). The UI and the report show the status next to each number. **No unsourced defaults** are shipped — measure costs and savings are entered by the user.

**Want your country?** A country pack is two JSON files. See [Add a country](docs/add-a-country.md) — it is the best first contribution.

## Why not just ask an AI?

AI assistants are good at explaining standards and drafting text, but published benchmarks show unaided models getting emission factors wrong about half the time and giving different answers to identical prompts. Customers, verifiers and disclosure standards (GHG Protocol, IFRS S2, KSSB No. 2, ISSA 5000) ask for numbers that are traceable and reproducible. Use an AI for wording; take the numbers from a sourced, deterministic tool. Details and sources: [docs/why-not-just-ask-an-ai.md](docs/why-not-just-ask-an-ai.md).

## Command line (for scripts and AI agents)

`npm run calc -- examples/calc-input.kr.json` prints results, the calculation ledger and the reproducibility code as JSON, offline. An AI agent can call it to fetch sourced numbers instead of estimating factors. `npm run verify-package -- <package.json>` recalculates a verification package. See [docs/cli.md](docs/cli.md).

## Privacy by design

There is no backend. Inputs stay in `localStorage` and in files you choose to save. An end-to-end test in CI fails if the app makes **any request to another origin**, so this stays true.

## Run locally

```bash
npm install
npm run dev        # app on http://localhost:5173
npm test           # engine and data tests (node:test)
npm run e2e        # browser tests: flows, privacy, accessibility (axe)
npm run build      # static build in dist/
```

## Use the engine

The calculation core (`src/core`) is dependency-free TypeScript.

```ts
import { computeEmissions, computeTarget, buildMilestonePathway } from './src/core/index.ts';
import uk from './data/factors.uk.json' with { type: 'json' };
import rules from './data/target-rules.json' with { type: 'json' };

const f = uk.profiles['uk-desnz-2026'].factors;
const em = computeEmissions([{ factorId: 'electricity', amount: 850 }, { factorId: 'natural-gas', amount: 1200 }], f); // MWh
const near = computeTarget(rules[0], 2024, em.total);   // SBTi SME 2030
const long = computeTarget(rules[1], 2024, em.total);   // net-zero 2050
const path = buildMilestonePathway(2024, em.total, [{ year: 2030, emissions: near.targetEmissions }, { year: 2050, emissions: long.targetEmissions }], []);
```

## Limitations

Targets and pathways cover Scope 1·2. Scope 3 covers screening of all 15 categories and calculation of those categories for which sourced factors are bundled (freight, travel, commuting, waste, a short list of materials) or for which you enter your own spend factor; the Scope 3 total is the sum of calculated categories, not an estimate of total Scope 3. Korean users can use UK DESNZ factors only as labelled proxies. Market-based Scope 2 counts only instruments that the user enters and confirms against the Scope 2 Quality Criteria; the tool cannot check certificates itself. UK liquid fuels have no sourced calorific value in the bundled data, so their energy (MWh) stays "not calculated". Measures count in full from their start year. Results are indicative and do not replace third-party verification or SBTi validation. SBTi rules change: Corporate Net-Zero Standard V2.0 was published on 11 June 2026 and takes effect on 1 February 2027, and version 1 remains open for target setting until the end of 2027; the rule file records its source and version.

## Roadmap

Net-zero pathway analysis (marginal abatement cost curves, scenarios), more Scope 3 categories, more countries, and a nature/biodiversity module (site sensitivity, TNFD LEAP). The engine and data will stay open source. See [ROADMAP.md](ROADMAP.md).

## Contributing

Issues and pull requests are welcome — especially country packs, translations and support-programme lists. Every number needs a primary source. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License and citation

Code: [Apache-2.0](LICENSE). Factor data keeps the licence of its source (see table). Please cite via [CITATION.cff](CITATION.cff).

---

Maintained by [KYNES Institute](https://kynes.institute) (카인즈연구소), Korea. Advisory support for supplier targets and roadmaps is available on request: j.park@kynes.institute
