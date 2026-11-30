# Command-line use

The CLI runs the same engine and data as the web app, offline. It reads only this repository's data files and the input file you give it.

```bash
npm run calc -- examples/calc-input.kr.json          # or: node cli/netzero-roadmap.ts calc <input.json>
npm run verify-package -- my-verification-package.json
```

Node 22.18 or later is needed (TypeScript type stripping).

## Input

```json
{
  "country": "KR",
  "profile": "kr-ets4-sar",
  "baseYear": 2025,
  "activity": [
    { "factorId": "electricity", "amount": 3200 },
    { "factorId": "city-gas", "amount": 210 }
  ]
}
```

- `country`: `KR`, `UK`, `US`, `JP` or `CN`. `profile` is optional (the country's default factor set is used).
- `instruments` (optional): the Scope 2 contractual instrument register, e.g. `[{"type":"rec","mwh":1000,"vintage":2025,"ref":"REC-2025-000123","qualityConfirmed":true}]`. Types: `rec`, `green-premium`, `ppa-third-party`, `ppa-direct`, `onsite` (with `certificatesRetained`). Only instruments with `qualityConfirmed: true` count in the market-based figure.
- `scope3` (optional): `{"screening":[{"category":4,"relevance":"relevant","reason":"…"}],"activities":[{"category":4,"factorId":"uk-freight-hgv-avg","amount":12000}],"spend":[{"category":1,"amount":5000000,"currency":"KRW","kgco2ePerCurrency":0.0004,"factorSource":"…","factorYear":2024}]}`. Factor ids, units and categories are in `data/scope3.json` (`fuel:<id>` uses the profile's Scope 1 fuel factor). Spend lines need your own factor and its source. See `examples/calc-input.kr.scope3.json`.
- `amount` is in the **factor unit** (MWh, 천Nm3, kL, kg …), not the bill unit. Factor ids and units are in `data/factors.*.json`.

## Output

JSON with `results` (Scope 1, location-based and market-based Scope 2, totals in tCO2e), `scope2Market` (instrument status, checks and formula per line), `energyMWh` (VSME B3 energy breakdown with conversion formulas), `ledger` (one row per source: quantity, factor, source URL and version, GWP basis, formula), `factorsUsed`, `scope3` (total of calculated categories, the 15-category screening table and one line per activity with formula and source), `warnings` and `fingerprint` (SHA-256 over the canonical inputs, factors used, dataset and engine version). The same input always gives byte-identical output, and the fingerprint equals the reproducibility code shown in the web app for the same inputs.

`verify` exits with 0 when a verification package reproduces its stated results and code, and 1 otherwise; it also lists factor differences against the current dataset.

## Use from an AI agent

For MCP clients (Claude Desktop, Claude Code and others), use the local MCP server instead: [docs/mcp.md](mcp.md). It exposes the same calculation as the tool `calculate_footprint`, plus factor lookup, the SBTi SME pre-check and site screening.

An AI assistant should not estimate emission factors. Without MCP, give it this command as a tool: it passes activity data in, receives sourced numbers and the ledger back, and quotes them together with the reproducibility code. The assistant can then write the narrative around numbers that a third party can reproduce. Nothing is sent over the network by the CLI; whether the agent itself sends the output elsewhere depends on the agent you use.
