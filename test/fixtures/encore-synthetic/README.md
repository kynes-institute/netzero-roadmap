# Synthetic ENCORE-style test fixture — not ENCORE data

These files exist only to test the ENCORE import parser (`src/core/nature/encore.ts`). **They are not ENCORE
data.** Every rating in them is invented: ratings cycle through VH, H, M, L, VL, NA, ND by column position and
carry no meaning. Activity descriptions ("Synthetic activity: class 2011") and pressure items ("Synthetic
pressure item 1") are placeholders. Do not use these files for any assessment.

The real ENCORE knowledge-base download requires a (free) account and was not available to this project, so
its exact layout has not been checked. The fixture follows only what the ENCORE Insights Country Dashboard
Methodology v3.0 (October 2026) documents:

| Feature in the fixture | Source in the methodology |
|---|---|
| Activities rated at ISIC Rev.4 group or class level | §3.1.2 ("based on either ISIC group or class level (levels 3 and 4)") |
| A column named `ISIC level used for analysis` | §5.1 ("Matches are made using the 'ISIC level used for analysis' column in the ENCORE knowledge base") |
| 25 ecosystem services as columns (dependencies, wide layout) | §3.1.3–3.1.4 ("each activity has 25 ENCORE Materiality Ratings"); names from Appendix 8.1, Table 6, as already bundled in `data/nature/checklist-encore-services.json` (CC BY-SA 4.0) |
| Rating codes VH, H, M, L, VL, NA, ND | §3.1.4 |

Assumptions not taken from the methodology (they may differ from the real download):

- the other column names (`ISIC Section`, `ISIC Division`, `ISIC Group`, `ISIC Class`, `Description`, `Pressure`, `Rating`);
- that `ISIC level used for analysis` holds the level label (`Group`, `Class`) rather than a code;
- the long layout for pressures (one row per activity and pressure, with an item column and a rating column);
- a title line above the header row.

Files:

- `dependencies-wide.csv` — wide layout: one row per activity, one column per ecosystem service; one group-level row with an empty class cell.
- `pressures-long.csv` — long layout: one row per activity × pressure item; the last row has an empty rating and is skipped.

The ecosystem-service names are ENCORE material (CC BY-SA 4.0, ENCORE Partners: Global Canopy, UNEP FI,
UNEP-WCMC); the rest of the files is synthetic and released with the repository (Apache-2.0).
