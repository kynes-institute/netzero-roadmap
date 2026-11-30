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
| `build-gb-protected.ts` | `GB/NaturalEngland_<date>/<layer>.{item.json,layer.json,pNNN.geojson}` (Natural England feature services; `--fetch`) | `protected/gb-ne.json` |
| `build-us-padus.ts` | `US/PADUS_GAP12_<date>/PADUS_GAP12.*` (USGS PAD-US web service, GAP 1–2 ≥ 500 acres downloaded, ≥ 1,000 acres kept; `--fetch`) | `protected/us-padus.json` |
| `build-jp-a10.ts` | `JP/A10-15_<date>/A10-15_<pp>_GML.zip` (46 prefectures, 33 岡山県 never read) and the saved dataset page `KsjTmplt-A10-2015.html` (licence check; `--fetch`) | `protected/jp-a10.json` |
| `build-isic.ts` | `NACE_Rev2_<date>/KS-RA-07-015-EN.pdf`, `ISIC_Rev4_<date>/ISIC_Rev_4_english_structure.txt` (check only) | `isic.json` |
| `build-manifest.ts` | generated files | `manifest.json` |

Hand-maintained files: `checklist-tnfd-pressures.json`, `checklist-encore-services.json` (CC BY-SA 4.0),
`tnfd-sector-guidance.json`, `external-checks.json`.

Helpers: `arcgis.ts` (paged feature-service download, outSR=4326), `shapefile.ts` (polygon .shp and .dbf reader).
The GB, US and JP protected-area files store rings delta-encoded (`src/core/nature/codec.ts`).
Downloads total about 1 GB (England 678 MB, US 274 MB, Japan 80 MB) and take several minutes.

Licence gate: geoBoundaries boundaries are bundled only when their `boundaryLicense` is CC BY 4.0 or
public domain. gbAuthoritative, GADM, WDPA, KBA, IBAT/STAR, IUCN Red List and NHM BII v2.1.1 are never bundled.
Natural England layers must state the Open Government Licence; the A10 page must state "オープンデータ（CC_BY_4.0（一部制限））" with "岡山県のみ非商用"; otherwise the build fails.
See `docs/methodology.md`, section 13.
