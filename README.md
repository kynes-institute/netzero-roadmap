<p align="center"><img src="docs/social-preview-en.png" alt="KYNES Net-Zero Roadmap: open-source net-zero and nature report tool" width="760"></p>

# KYNES Net-Zero Roadmap

**A net-zero pathway and a TNFD-style nature report, built in your browser, with every number sourced, versioned and reproducible.**

[![ci](https://github.com/kynes-institute/netzero-roadmap/actions/workflows/ci.yml/badge.svg)](https://github.com/kynes-institute/netzero-roadmap/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

**[Try it in your browser →](https://kynes.institute/tools/roadmap/)** · [한국어](README.ko.md) · [日本語](README.ja.md) · [中文](README.zh.md) · [Methodology](docs/methodology.md) · [Nature methodology](docs/nature-methodology.md) · [MCP server](docs/mcp.md) · [Roadmap](ROADMAP.md)

No account, no server, no data leaving your device. Free and open source (Apache-2.0).

<p align="center"><img src="docs/demo.gif" alt="Net-zero pathway: example company from energy use to emissions, target, roadmap and report" width="820"></p>

## Two tracks

**Net-zero pathway** — for suppliers asked by customers for emissions data and reduction targets.
- Scope 1·2 emissions from electricity, fuel and refrigerant bills; location- and market-based Scope 2; screening of all 15 Scope 3 categories and calculation of those with sourced factors.
- A near-term target under the SBTi SME route (Target Validation Checklist v4.1) and a 2050 net-zero pathway, with a pre-check against the SME criteria.
- A year-by-year roadmap with reductions, investment, payback and cumulative cash flow per measure (values entered by you; no unsourced defaults).

**Nature and biodiversity** — following the TNFD LEAP approach for directly operated sites.
- Locate: protected-area proximity (Korean national parks; designated sites in England; US PAD-US GAP 1–2 areas; Japanese natural park areas), WRI Aqueduct 4.0 water stress and the TNFD C3.0 water-scarce flag, province match and an offline map per site.
- Evaluate and Assess: priority dependencies and impacts (from your own ENCORE file or a checklist; never scored or summed) and a risk and opportunity register in TNFD categories.
- Prepare: the 19 TNFD core global metrics (three calculated from site inputs) and the 14 recommended disclosures with template-built draft wording.

<p align="center"><img src="docs/demo-nature.gif" alt="Nature track: example sites from location screening to TNFD metrics, disclosures and report" width="820"></p>

**What you need:** twelve months of electricity and gas bills, fuel and refrigerant records; for the nature track, site addresses or coordinates, site area and water withdrawal and discharge.
**What you get:** an A4 report (print to PDF), an Excel workbook and CSV files, buyer questionnaire templates (generic supplier template, EFRAG VSME B3, KSSB No. 2, CDP SME, TNFD core metrics), and a verification package with a reproducibility code that lets a third party recalculate the same results.

## Why not just ask an AI?

| | Unaided AI assistant | This tool |
|---|---|---|
| Emission factors | In a 467-question vendor benchmark, 43–65% of answered factor questions were within 10% of the reference value [1] | Copied from official publications, each with URL, version and status |
| Same input, same output | Accuracy varied by up to 15 points across identical runs at temperature 0 [3] | Deterministic engine; SHA-256 reproducibility code on every report |
| Audit trail | A chat transcript has no stable version to reconcile against | Ledger: activity × factor = emissions, with source and version |
| Confidentiality | Inputs to consumer AI services may be reused by the provider [10] | No backend; a CI test fails on any request to another origin |

Use an AI for wording; take the numbers from a sourced, deterministic tool — or connect the two with the [MCP server](#mcp-server-and-cli). Sources and details: [docs/why-not-just-ask-an-ai.md](docs/why-not-just-ask-an-ai.md) (numbered references as there).

## Countries and data coverage

| Country | Emission factors (default set) | Factor status | Licence | Nature data |
|---|---|---|---|---|
| 🇰🇷 South Korea | [korea-ghg-factors](https://github.com/kynes-institute/korea-ghg-factors) 0.1.0: K-ETS phase 4 grid factor, Energy Act calorific values, K-ETS guideline factors | 10 verified, 2 partial, 2 derived | CC BY 4.0 | Provinces, national parks (22), Aqueduct water stress |
| 🇬🇧 United Kingdom | DESNZ GHG conversion factors 2026 (v1.2) | 11 verified | OGL v3.0 | England, Scotland, Wales, Northern Ireland; Aqueduct; protected areas in England (Natural England: SSSI, NNR, SAC, SPA, National Parks, AONB; OGL v3.0); Scotland, Wales and Northern Ireland not screened |
| 🇺🇸 United States | EPA GHG Emission Factors Hub 2025, eGRID2023 | 4 verified, 4 partial, 3 derived | Public domain | States and territories, Aqueduct; PAD-US GAP 1–2 areas of 1,000 acres or more (public domain) |
| 🇯🇵 Japan | MOE reporting scheme factor list; electricity default 0.000416 t-CO2/kWh (FY2026 submissions), national average as an alternative set | 2 verified, 8 partial (CO2 only), 1 derived | PDL 1.0 (CC BY 4.0 compatible) | Country outline and prefecture list (prefecture boundaries are ODbL, not bundled), Aqueduct; natural park areas, MLIT A10 2015 edition (CC BY 4.0), Okayama not screened |
| 🇨🇳 China (partial) | MEE/NBS Notice No. 47 of 2025 (2023 national average 0.5306 kgCO2/kWh); 2015 industrial guideline fuel defaults | 7 partial (CO2 only) | No open-data licence found; numeric values with attribution | Provinces, Aqueduct; protected areas not screened |

**Status** — *verified*: read from the primary source; *partial*: e.g. CO2 only; *derived*: combined by this project from official components (method in the data file). Scope 3 uses UK DESNZ 2026 and US EPA Hub 2025 factors; other countries can use UK factors as labelled proxies. Every number shown in the app and report carries its status. Full licence and attribution: [NOTICE](NOTICE).

## Privacy

There is no backend. Inputs stay in the browser's local storage and in files you choose to save. The app loads no external fonts, maps, analytics or trackers; an end-to-end test fails if any screen or export makes a request to another origin. After the first visit the app works offline (service worker cache of the static files).

## MCP server and CLI

**Let the AI write; let the tool supply the numbers.** `netzero-roadmap-mcp` is a local stdio [MCP](https://modelcontextprotocol.io) server for Claude Desktop, Claude Code and other MCP clients. It exposes `list_countries`, `get_emission_factor`, `calculate_footprint`, `sbti_sme_precheck` and `nature_locate`, runs the same engine and bundled data as the web app, and opens no network connection. Setup: [docs/mcp.md](docs/mcp.md).

```bash
claude mcp add netzero-roadmap -- node /absolute/path/to/netzero-roadmap/cli/mcp-server.ts
```

The CLI prints results, the ledger and the reproducibility code as JSON: `npm run calc -- examples/calc-input.kr.json`; `npm run verify-package -- <package.json>` recalculates a verification package. See [docs/cli.md](docs/cli.md).

## Run locally

```bash
npm install
npm run dev        # app on http://localhost:5173
npm test           # engine, data, CLI and MCP tests (node:test)
npm run e2e        # browser tests: flows, privacy, offline, mobile, accessibility (axe)
npm run build      # static build in dist/
```

Node.js 22.18 or later. The calculation core (`src/core`) is dependency-free TypeScript and can be used as a library (`npm run build:lib`).

## Limitations

Results are indicative. They do not replace third-party verification or assurance, and the SBTi pre-check does not replace SBTi validation. Targets and pathways cover Scope 1·2; the Scope 3 total is the sum of calculated categories, not an estimate of total Scope 3. Market-based Scope 2 counts only instruments that you enter and confirm against the Scope 2 Quality Criteria. Japanese and Chinese factors are CO2 only. The nature track covers directly operated sites only (no value chain), screens protected areas for Korea (national parks), England, the US (PAD-US GAP 1–2, 1,000 acres or more) and Japan (2015 natural park areas, excluding Okayama) but not for China, Scotland, Wales or Northern Ireland, and does not bundle WDPA, KBA or IBAT data (licence terms); its Japanese and Chinese screens are translated by KYNES Institute (not reviewed by native speakers), with bundled data labels and quoted TNFD text in English. Details per module: [methodology](docs/methodology.md), [nature methodology](docs/nature-methodology.md), [CHANGELOG](CHANGELOG.md).

## Contributing

- **Add a country** — a country pack is two JSON files with a primary source for every value: [docs/add-a-country.md](docs/add-a-country.md).
- **Translations** — interface strings are in `app/i18n*.ts`; review of the Japanese and Chinese texts and of the nature track is especially welcome.
- **Data corrections and nature datasets** — open an issue with the primary source; the issue templates list what is needed.

Rules for every change: [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). Security reports: [SECURITY.md](SECURITY.md).

## Citation

Please cite via [CITATION.cff](CITATION.cff) (GitHub: "Cite this repository"), for example:

> KYNES Institute (2026). *KYNES Net-Zero Roadmap* (version 1.0.0-rc.1) [Computer software]. https://github.com/kynes-institute/netzero-roadmap

Code: [Apache-2.0](LICENSE). Bundled data keep the licence of their source (see the table and NOTICE).

---

Maintained by [KYNES Institute](https://kynes.institute) (카인즈연구소), Korea. Contact: j.park@kynes.institute
