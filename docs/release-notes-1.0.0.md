# KYNES Net-Zero Roadmap 1.0.0 — release notes (draft)

> Draft for the GitHub release. The current tag candidate is **1.0.0-rc.1**; the release has not been created.

**A net-zero pathway and a TNFD-style nature report, built in your browser, with every number sourced, versioned and reproducible.**

[Try it in your browser](https://kynes.institute/tools/roadmap/) · [README](../README.md) · [CHANGELOG](../CHANGELOG.md)

## Highlights

- **Two tracks on one start screen.** *Net-zero pathway*: Scope 1·2 from bills, location- and market-based Scope 2, Scope 3 screening, an SBTi SME target and pre-check, a 2050 net-zero pathway and a roadmap with payback. *Nature and biodiversity*: TNFD LEAP Locate, Evaluate, Assess and Prepare for directly operated sites, the 19 TNFD core global metrics and drafts for the 14 recommended disclosures.
- **Every number traceable.** Each factor carries its source URL, version and status (verified, partial, derived). The report prints a calculation ledger and a SHA-256 reproducibility code; a verification package lets a third party recalculate the results.
- **Buyer questionnaires from one set of inputs**: generic supplier template, EFRAG VSME B3, KSSB No. 2, CDP SME, TNFD core metrics.
- **Private by construction.** No server, no account, no analytics, no external fonts or map tiles. A CI test fails on any request to another origin. Works offline after the first visit and on 360 px phone screens.
- **Five countries, four languages.** Factor packs for South Korea, the United Kingdom, the United States, Japan and China (partial); Korean, English, Japanese and Simplified Chinese interface and exports.
- **AI-agent bridge.** `netzero-roadmap-mcp`, a local stdio MCP server for Claude Desktop, Claude Code and other MCP clients: let the AI write; let the tool supply the numbers.

## Getting started

- In the browser: open the app and choose an example company for either track.
- From the repository: `npm install`, `npm run dev`. Node.js 22.18 or later.
- For AI assistants: [docs/mcp.md](mcp.md). For scripts: [docs/cli.md](cli.md).

## Compatibility

- Work files (JSON) from earlier versions open in this version.
- The engine version is part of the reproducibility code. The same inputs give a different code under 1.0.0 than under 0.4.0-dev; verification packages made with earlier versions still recalculate with their own recorded version and report the difference.

## Known limitations

- Indicative results; not third-party verification or assurance; the SBTi pre-check is not SBTi validation.
- Targets and pathways cover Scope 1·2. The Scope 3 total covers calculated categories only.
- Japanese and Chinese factors are CO2 only; the China pack is marked partial (no open-data licence found).
- Nature track: directly operated sites only; protected areas screened only for Korean national parks; WDPA, KBA and IBAT are not bundled; Japanese and Chinese screens of the track are in English.
- Translations have not been reviewed by native speakers.

Full list: [CHANGELOG](../CHANGELOG.md#known-limitations-of-100-rc1).

## Thanks and licence

Code under Apache-2.0. Bundled data keep the licence of their source; see [NOTICE](../NOTICE). Please cite via [CITATION.cff](../CITATION.cff).
