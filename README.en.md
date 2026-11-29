# KYNES Net-Zero Roadmap (netzero-roadmap-kr)

Open-source toolkit for **Korean SME suppliers** asked by their customers for emissions data and reduction targets. It turns utility-bill figures into Scope 1·2 emissions, an SBTi SME-route target, a year-by-year roadmap with payback, and a list of relevant Korean government support programs.

[한국어](README.md) · [Web app](https://kynes-institute.github.io/netzero-roadmap-kr/) · [Methodology](docs/methodology.md) · [Emission factor data](https://github.com/kynes-institute/korea-ghg-factors)

- No login, no server: data stays in your browser; no analytics or trackers.
- Every emission factor carries its primary source and verification status.
- No unsourced defaults: measure savings and costs are entered by the user.
- Outputs: A4 report (print to PDF), Excel, CSV for customer questionnaires.
- 2030 near-term and 2050 net-zero pathways (SBTi SME criteria, Scope 1·2 part).
- Helper that turns energy savings and user-entered tariffs into tCO2e and KRW savings.
- Save/load work files (JSON).
- Dependency-free TypeScript core (`src/core`) you can reuse (`npm run build:lib`).

Roadmap: MACC and scenario pathways, Scope 3 screening, and a nature/biodiversity module — see [ROADMAP.md](ROADMAP.md). The core engine and data will stay open source.

```bash
npm install && npm test && npm run dev
```

Limitations: Scope 1·2 location-based only; simple full-effect-from-start-year measure model; SBTi base years 2023+ shown as "to be confirmed". Results are indicative and do not replace third-party verification or SBTi validation.

License: Apache-2.0 (code); emission factor data CC BY 4.0. Maintained by [KYNES Institute](https://kynes.institute). Advisory support for supplier targets and roadmaps is available on request: j.park@kynes.institute
