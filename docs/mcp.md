# MCP server: sourced numbers for AI agents

**Let the AI write; let the tool supply the numbers.**

`netzero-roadmap-mcp` is a local [Model Context Protocol](https://modelcontextprotocol.io) server. An AI assistant (Claude Desktop, Claude Code or any other MCP client) can call it to obtain emission factors, emissions totals, SBTi SME pre-check results and site screening results from the same engine and bundled data as the web app, instead of estimating them.

- **Local and offline.** The server runs on your computer as a child process of the MCP client and talks to it over standard input and output (stdio transport). It reads only this repository's data files and opens no network connection. A test fails if the server sources contain network modules or `fetch`.
- **No dependencies.** The protocol (newline-delimited JSON-RPC 2.0, MCP methods `initialize`, `ping`, `tools/list`, `tools/call`) is implemented in `cli/mcp-server.ts`; the MCP SDK is not used.
- **Deterministic.** The same arguments always give the same result. `calculate_footprint` returns the same reproducibility code as the web app and the CLI for the same inputs.
- **What leaves your device is up to the client.** The server sends results only to the MCP client that started it. Whether the client passes them to a cloud model depends on the client and model you use.

## Requirements

A clone of this repository with `npm install` run once, and Node.js 22.18 or later (TypeScript type stripping). The server is not published as an npm package; start it from the clone.

```bash
git clone https://github.com/kynes-institute/netzero-roadmap.git
cd netzero-roadmap && npm install
npm run mcp          # or: node cli/mcp-server.ts  (waits for JSON-RPC on stdin; Ctrl+C to stop)
```

In the snippets below, replace `/absolute/path/to/netzero-roadmap` with the path of your clone.

## Claude Desktop

Settings → Developer → Edit Config opens `claude_desktop_config.json`. Add:

```json
{
  "mcpServers": {
    "netzero-roadmap": {
      "command": "node",
      "args": ["/absolute/path/to/netzero-roadmap/cli/mcp-server.ts"]
    }
  }
}
```

Restart Claude Desktop. The five tools appear under the server name `netzero-roadmap`.

## Claude Code

```bash
claude mcp add netzero-roadmap -- node /absolute/path/to/netzero-roadmap/cli/mcp-server.ts
```

Or commit a project-scoped `.mcp.json` in your own project:

```json
{
  "mcpServers": {
    "netzero-roadmap": { "command": "node", "args": ["/absolute/path/to/netzero-roadmap/cli/mcp-server.ts"] }
  }
}
```

## Other MCP clients

Any client that supports the stdio transport can start the server with the command `node` and the single argument `/absolute/path/to/netzero-roadmap/cli/mcp-server.ts`. Most clients use the `mcpServers` object shown above; some use a different key (for example `servers` in VS Code's `.vscode/mcp.json`). Check your client's documentation for the file location.

## Tools

| Tool | Input | Output |
|---|---|---|
| `list_countries` | none | Countries (KR, UK, US, JP, CN); per country the factor pack (dataset, version, licence, profiles, number of factors by status) and nature coverage (province boundaries, protected-area screening, water stress) |
| `get_emission_factor` | `country`, optional `factorId`, `profile` | One factor: value, unit (tCO2e per unit), scope, status, source title, URL and version, GWP basis, note. Without `factorId`: the list of Scope 1·2 and Scope 3 factor ids |
| `calculate_footprint` | `country`, `baseYear`, `activity` [{`factorId`, `amount`}] in the factor unit; optional `profile`, `instruments` (Scope 2 contractual instruments), `scope3` | Scope 1, Scope 2 location- and market-based, totals, ledger (activity × factor = emissions with source and version), energy in MWh, Scope 3 lines if given, warnings, reproducibility code. Same input format and output as `npm run calc` ([docs/cli.md](cli.md)) |
| `sbti_sme_precheck` | `scope1`, `scope2Location`, `baseYear`; optional `targetYear`, `reductionPct`, `employees`, `turnoverEur`, `totalAssetsEur`, `flagMandatory`, `fiOrOilGas`, `sectorSpecific`, `subsidiaryOfCorporate`, `boundarySelected` | Each criterion of the SBTi SME FAQs v6.2 and Target Validation Application Checklist v4.1 as met / not-met / check with the clause reference; the minimum near-term reduction (%) for the base and target year. Facts not given stay "check" |
| `nature_locate` | `lat`, `lon` (WGS 84) and/or `adm1Iso` (ISO 3166-2); optional `country` (inferred from coordinates) | Country and province match; protected-area proximity (inside, within 1 km, within 5 km, beyond; Korean national parks, designated sites in England, US PAD-US GAP 1–2 areas of 1,000 acres or more, Japanese natural park areas of the 2015 A10 edition excluding Okayama; each dataset also reports `coverage` = full, gap or unknown); WRI Aqueduct 4.0 baseline water stress and the TNFD C3.0 water-scarce flag with the rule used; datasets with version and licence |

Every result carries the disclaimer: indicative, not SBTi validation, not third-party verification or assurance. Invalid arguments and unknown ids return a tool result with `isError: true` and a message, so the assistant can correct the call.

### Example exchange

The assistant calls:

```json
{ "name": "calculate_footprint", "arguments": { "country": "KR", "baseYear": 2025, "activity": [ { "factorId": "electricity", "amount": 3200 } ] } }
```

and receives, among other fields, `"results": { "scope1": 0, "scope2LocationBased": 1454.08, … }`, a ledger line `3200 MWh × 0.4544 tCO2e/MWh` with the source "제4차 계획기간 국가 배출권 할당계획 (2025-11)", and the reproducibility code. The assistant then writes the narrative and quotes these numbers with their source and code.

## Suggested instruction for the assistant

The server sends this instruction to clients that display it during initialisation:

> Let the AI write; let the tool supply the numbers. Use these tools for every emission factor, emissions total, SBTi SME check and site screening result instead of estimating them. Quote numbers together with their source, version and status, and quote the reproducibility code (fingerprint) returned by calculate_footprint.

Why this matters: [Why not just ask an AI?](why-not-just-ask-an-ai.md)

## Limits

- Coverage is the bundled data: five countries for emission factors, protected-area screening for Korea (national parks), England (Natural England; Scotland, Wales and Northern Ireland return `coverage: "gap"`), the US (PAD-US GAP 1–2, ≥ 1,000 acres) and Japan (A10 2015, excluding Okayama; `coverage: "unknown"` when no prefecture is given), none for China, WRI Aqueduct 4.0 for water stress. WDPA, KBA and IBAT data are not bundled (licence terms).
- The server does not store anything between calls and has no access to the web app's browser storage.
- Tests: `test/mcp.test.ts` starts the server as a child process and calls every tool.
