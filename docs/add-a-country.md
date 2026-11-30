# Add a country

A country pack is two files in `data/`, plus one line in `app/countries.ts` and one in `cli/netzero-roadmap.ts` (the CLI and the MCP server share that list). The Japan (`jp`) and China (`cn`) packs are the most recent worked examples.

## 0. Collect and keep the sources

- Download every primary document you read values from (PDF, Excel) and keep a copy outside the repository (the project keeps them in the research folder, e.g. `G_国別係数/JP/`). Do not commit the documents themselves.
- Check the publisher's reuse terms on its own website and record them: the licence name and the URL of the terms page. If no licence permitting redistribution is found, include only numeric values with attribution, set `packStatus` to `partial` and explain it in `packNote` (see China).
- Do not bundle data under non-commercial or no-redistribution terms.

## 1. `data/factors.<cc>.json`

```json
{
  "dataset": "xx-agency-2026", "version": "2026", "license": "…", "country": "XX",
  "attribution": "Source: …",
  "profiles": {
    "xx-agency-2026": {
      "label": "…", "labelEn": "Agency 2026 (location-based)", "labelJa": "…", "labelZh": "…", "gwp": "AR5",
      "factors": [
        { "id": "electricity", "label": "…", "labelEn": "Electricity (national grid)", "labelJa": "…", "labelZh": "…", "unit": "MWh", "scope": 2,
          "tco2ePerUnit": 0.123, "status": "verified",
          "source": { "title": "…", "url": "https://…", "version": "2026", "license": "…" } }
      ]
    }
  }
}
```

Rules:
- `tco2ePerUnit` is tonnes CO2e per `unit`. Use the unit of the official table (MWh, kL, t, 千m3, 万Nm3, mmBtu…).
- `status`: `verified` if read directly from the primary source; `partial` if incomplete (e.g. CO2 only — Japan's and China's official factors are CO2 only); `derived` if you combined official components (say how in `note`).
- When you calculate a factor from components (heat value × carbon content × 44/12), store the components in `components` and add a unit test that recomputes the value (see `test/i18n-packs.test.ts`).
- Every factor needs a primary-source `url`, `version` and `license`. No unsourced values.
- Electricity: the default profile is location-based. Supplier- or tariff-specific factors are market-based figures; do not use them as the location-based default (contractual instruments go in the Scope 2 register). A second location-based variant (e.g. Japan's national average vs. the scheme default) can be a second profile.
- Refrigerants: GWPs must come from a source that states the GWP basis; blends are `derived` from component GWPs and a cited composition.

## 2. `data/countries/<cc>.json`

Lists the inputs users enter from their bills and how each converts to the factor unit (`toFactor`), with labels and help text in `ko`, `en`, `ja` and `zh`, the currency, and which inputs the savings helper offers. Copy `jp.json` as a template. Fields:

- `name`, `nameEn`, `nameJa`, `nameZh`; `currency` (ISO 4217); `locale`.
- `money`: `mult` (input multiplier) and the unit label per language (`ko`, `en`, `ja`, `zh`).
- `chartScale`: divisor and axis label per language for the cash-flow chart (e.g. `1e6` and 百万円).
- `packStatus`: `complete` or `partial`; `packNote`: one plain sentence or two per language describing coverage and licence. Both are shown on the company and energy steps and in the report.
- If the official factor is per mass (e.g. China's fuel defaults per tonne), take inputs in mass; do not add an unsourced density.

## 3. Scope 3

If the country has no official distance, waste or material factors, a proxy pack can be offered explicitly in `data/scope3.json` → `proxies.<CC>` (factors keep status `proxy` and are labelled). Fuel-based Scope 3 uses the pack's `diesel-mobile` and `gasoline-mobile` factors automatically.

## 4. Nature data (optional, separate pull request)

The nature track can be extended independently of the emission factors. Boundaries, water stress and protected areas are built by `scripts/nature` from source files kept outside the repository (see `scripts/nature/README.md`):

- Country outline and provinces from geoBoundaries gbOpen, only when `boundaryLicense` is CC BY 4.0 or public domain (Japan's ADM1 is ODbL and is excluded).
- WRI Aqueduct 4.0 province rows (CC BY 4.0) with the name crosswalk; unmatched provinces are listed, never filled with the country value.
- Protected areas only from a publisher whose terms permit redistribution (never WDPA, KBA or IBAT). Record coverage, the source notice and the simplification in the dataset file.
- Register the files in `scripts/nature/build-manifest.ts`, keep `npm run nature:size` within budget, and add the licence to `NOTICE`.

## 5. Translations

Labels and help texts in the pack files need `ko`, `en`, `ja` and `zh`. If you cannot write one of the languages, copy the English text and say so in the pull request; a reviewer will mark it for translation. Interface strings are in `app/i18n*.ts` (start screen: `app/i18n.home.ts`).

## 6. Register and test

Add the pack to `COUNTRIES` in `app/countries.ts` and to `COUNTRY_FILES` in `cli/netzero-roadmap.ts`; add the country code to the list in the country-pack test in `test/more.test.ts` and to the expected list in `test/mcp.test.ts`. Run `npm test` (the country-pack tests check that every input has a sourced factor and labels in all four languages), `npm run typecheck`, `npm run build` and `npx playwright test` (add an e2e flow for the new country, including the zero third-party request check). Record the licence and attribution in `NOTICE`.
