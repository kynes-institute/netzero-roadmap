# Nature data build

Rebuilds `data/nature` from the source files kept outside the repository (the research folder).
Node ≥ 23.6, no dependencies; offline once the sources are present. `pdftotext` (poppler) is needed once
to extract the NACE Rev.2 PDF text for the ISIC title check.

```
npm run nature:build                 # all steps + size check (source: ../netzero-research/D_자연·생물다양성)
node scripts/nature/build-all.ts --src <dir> [--fetch]
npm run nature:size                  # fails if a country exceeds 3 MiB gzipped or the total 12 MiB
```

| Script | Input in `<src>` | Output |
|---|---|---|
| `build-geo.ts` | `geoBoundaries_gbOpen_<date>/meta_*.json`, `*_simplified.geojson` (downloaded with `--fetch` if missing) | `geo/<cc>.json` |
| `build-aqueduct.ts` | `Aqueduct40_province_baseline_Tot.csv`, `Aqueduct40_country_baseline_Tot.csv` | `aqueduct-bws.json` (with crosswalk) |
| `build-kr-parks.ts` | `KR_국립공원_공원경계_vertices_UTF8.csv` | `protected/kr-knps.json` |
| `build-isic.ts` | `NACE_Rev2_<date>/KS-RA-07-015-EN.pdf`, `ISIC_Rev4_<date>/ISIC_Rev_4_english_structure.txt` (check only) | `isic.json` |
| `build-manifest.ts` | generated files | `manifest.json` |

Hand-maintained files: `checklist-tnfd-pressures.json`, `checklist-encore-services.json` (CC BY-SA 4.0),
`tnfd-sector-guidance.json`, `external-checks.json`.

Licence gate: geoBoundaries boundaries are bundled only when their `boundaryLicense` is CC BY 4.0 or
public domain. gbAuthoritative, GADM, WDPA, KBA, IBAT/STAR, IUCN Red List and NHM BII v2.1.1 are never bundled.
See `docs/methodology.md`, section 13.
