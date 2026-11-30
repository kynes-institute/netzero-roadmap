# Add a country

A country pack is two files in `data/`, plus one line in `app/countries.ts`.

## 1. `data/factors.<cc>.json`

```json
{
  "dataset": "xx-agency-2026", "version": "2026", "license": "…", "country": "XX",
  "attribution": "Source: …",
  "profiles": {
    "xx-agency-2026": {
      "label": "…", "labelEn": "Agency 2026 (location-based)",
      "factors": [
        { "id": "electricity", "label": "…", "labelEn": "Electricity (national grid)", "unit": "MWh", "scope": 2,
          "tco2ePerUnit": 0.123, "status": "verified",
          "source": { "title": "…", "url": "https://…", "version": "2026" } }
      ]
    }
  }
}
```

Rules:
- `tco2ePerUnit` is tonnes CO2e per `unit`. Use the unit of the official table (MWh, kL, t, mmBtu…).
- `status`: `verified` if read directly from the primary source; `partial` if incomplete (e.g. CO2 only); `derived` if you combined official components (say how in `note`).
- Every factor needs a primary-source `url` and `version`. No unsourced values.
- Check that the licence allows redistribution with attribution.

## 2. `data/countries/<cc>.json`

Lists the inputs users enter from their bills and how each converts to the factor unit (`toFactor`), with Korean and English labels and help text, the currency, and which inputs the savings helper offers. Copy `uk.json` as a template.

## 3. Register and test

Add the pack to `COUNTRIES` in `app/countries.ts`, run `npm test` (the country-pack test checks every input has a sourced factor) and `npm run e2e`.
