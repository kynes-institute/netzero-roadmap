/**
 * WRI Aqueduct 4.0 baseline water stress (indicator bws, weight Tot) → data/nature/aqueduct-bws.json
 *
 *   node scripts/nature/build-aqueduct.ts [--src <dir>]
 *
 * Inputs: <src>/Aqueduct40_province_baseline_Tot.csv and Aqueduct40_country_baseline_Tot.csv
 * (extracted from https://files.wri.org/aqueduct/aqueduct-4-0-country-rankings.zip, CC BY 4.0).
 * Only attribute rows are bundled. Aqueduct province units are GADM 3.6 units; GADM geometry is
 * never bundled (non-commercial licence). Province rows are linked to ADM1 units of data/nature/geo
 * by a name crosswalk (normalised names + the manual table below).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../../src/core/nature/encore.ts';
import { buildCrosswalk, type ManualFix } from '../../src/core/nature/crosswalk.ts';
import { srcDir, readJson, writeJson, OUT, ACCESSED, isMain } from './common.ts';
import { COUNTRIES } from './build-geo.ts';

/** Manual pairs: Aqueduct (GADM) name → ADM1 name in data/nature/geo, with the reason. */
const MANUAL: Record<string, { aq: string; gid?: string; display?: string; adm: string; reason: string }[]> = {
  JP: [
    { aq: 'Hyōgo (mis-encoded)', gid: 'JPN.13_1', display: 'Hyōgo', adm: 'Hyogo Prefecture', reason: 'Aqueduct name is mis-encoded (UTF-8 "ō" read as Latin-1); matched by GADM gid' },
    { aq: 'Naoasaki', display: 'Nagasaki', adm: 'Nagasaki Prefecture', reason: 'Aqueduct name is misspelt (Nagasaki)' },
  ],
  CN: [
    { aq: 'Guangdong', adm: 'Guangzhou Province', reason: 'geoBoundaries labels Guangdong Province as "Guangzhou Province"' },
    { aq: 'Nei Mongol', adm: 'Inner Mongolia Autonomous Region', reason: 'romanisation (Nei Mongol = Inner Mongolia)' },
    { aq: 'Ningxia Hui', adm: 'Ningxia Ningxia Hui Autonomous Region', reason: 'geoBoundaries name repeats "Ningxia"' },
    { aq: 'Xizang', adm: 'Tibet Autonomous Region', reason: 'romanisation (Xizang = Tibet)' },
  ],
};

const CAT_RANGES: Record<number, string> = { 0: '<10%', 1: '10-20%', 2: '20-40%', 3: '40-80%', 4: '>80%' };

export function buildAqueduct() {
  const src = srcDir();
  const prov = parseCsv(readFileSync(join(src, 'Aqueduct40_province_baseline_Tot.csv'), 'utf8'));
  const ctry = parseCsv(readFileSync(join(src, 'Aqueduct40_country_baseline_Tot.csv'), 'utf8'));
  const col = (rows: string[][], name: string) => { const i = rows[0].indexOf(name); if (i < 0) throw new Error(`column ${name} missing`); return i; };
  const P = { gid0: col(prov, 'gid_0'), gid1: col(prov, 'gid_1'), name1: col(prov, 'name_1'), ind: col(prov, 'indicator_name'), w: col(prov, 'weight'), score: col(prov, 'score'), cat: col(prov, 'cat'), label: col(prov, 'label') };
  const C = { gid0: col(ctry, 'gid_0'), name0: col(ctry, 'name_0'), ind: col(ctry, 'indicator_name'), w: col(ctry, 'weight'), score: col(ctry, 'score'), cat: col(ctry, 'cat'), label: col(ctry, 'label') };
  const labels = new Map<number, string>();
  const countries: Record<string, any> = {}; const report: string[] = [];
  for (const c of COUNTRIES) {
    const crow = ctry.slice(1).find((r) => r[C.gid0] === c.iso3 && r[C.ind] === 'bws' && r[C.w] === 'Tot');
    if (!crow) throw new Error(`no country row for ${c.iso3}`);
    const rows = prov.slice(1).filter((r) => r[P.gid0] === c.iso3 && r[P.ind] === 'bws' && r[P.w] === 'Tot')
      .map((r) => ({ gid: r[P.gid1], name: r[P.name1], score: +(+r[P.score]).toFixed(4), cat: +r[P.cat], label: r[P.label] }));
    for (const r of rows) if (r.cat >= 0) labels.set(r.cat, r.label);
    const geo = readJson(join(OUT, `geo/${c.id.toLowerCase()}.json`));
    const units: { iso: string; name: string; nameKo?: string }[] = geo.adm1?.units ?? geo.adm1Names?.units ?? [];
    const manual: (ManualFix & { display?: string })[] = (MANUAL[c.id] ?? []).map((m) => {
      const g = m.gid ?? rows.find((r) => r.name === m.aq)?.gid; const u = units.find((x) => x.name === m.adm || x.name === m.adm.replace(/ Prefecture$/, ''))?.iso;
      if (!g || !u) throw new Error(`manual fix not resolvable: ${c.id} ${m.aq} → ${m.adm}`);
      return { gid: g, iso: u, reason: m.reason, display: m.display };
    });
    const cw = buildCrosswalk(rows, units, manual);
    const provinces = rows.map((r) => { const p = cw.pairs.find((x) => x.gid === r.gid); const mf = manual.find((m) => m.gid === r.gid); return { ...r, ...(p ? { iso: p.iso, match: p.match } : {}), ...(mf ? { matchNote: mf.reason } : {}), ...(mf?.display ? { nameDisplay: mf.display } : {}), ...(p && units.find((u) => u.iso === p.iso)?.nameKo ? { nameKo: units.find((u) => u.iso === p.iso)!.nameKo } : {}) }; })
      .sort((a, b) => a.name.localeCompare(b.name));
    countries[c.id] = {
      country: { gid: c.iso3, name: crow[C.name0], score: +(+crow[C.score]).toFixed(4), cat: +crow[C.cat], label: crow[C.label] },
      provinces,
      unmatchedAqueduct: cw.unmatchedAqueduct.map((r) => ({ gid: r.gid, name: r.name, reason: 'no ADM1 unit with this name in the bundled boundary set' })),
      unmatchedAdm1: cw.unmatchedAdm1.map((u) => ({ iso: u.iso, name: u.name, reason: 'no Aqueduct 4.0 province row (GADM 3.6 treats it as a separate country or does not list it); country value is not substituted automatically' })),
    };
    report.push(`${c.id}: provinces=${rows.length} matched=${cw.pairs.length} (manual ${manual.length}) unmatchedAqueduct=${cw.unmatchedAqueduct.map((r) => r.name).join(', ') || '-'} unmatchedAdm1=${cw.unmatchedAdm1.map((u) => u.name).join(', ') || '-'}`);
  }
  const data = {
    _note: 'WRI Aqueduct 4.0 baseline water stress (bws), weighted by total gross water withdrawal (Tot), for the five countries of the tool. Province rows are GADM 3.6 units linked to bundled ADM1 units by name crosswalk.',
    provenance: {
      source: 'WRI Aqueduct 4.0 country and provincial rankings (province_baseline, country_baseline)', url: 'https://files.wri.org/aqueduct/aqueduct-4-0-country-rankings.zip',
      version: 'Aqueduct 4.0 (Y2023M07D05); baseline 1979-2019', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
      attribution: `Source: WRI Aqueduct, accessed on ${ACCESSED}. Kuzma, S. et al. (2023) Aqueduct 4.0: Updated decision-relevant global water risk indicators. Technical Note. Washington, DC: World Resources Institute. doi.org/10.46830/writn.23.00061`,
      accessed: ACCESSED, note: 'Rows filtered to indicator_name = bws and weight = Tot; scores rounded to 4 decimals. Province units follow GADM 3.6 (geometry not bundled).',
    },
    indicator: 'bws', weight: 'Tot',
    categories: [...labels.entries()].sort((a, b) => a[0] - b[0]).map(([cat, label]) => ({ cat, label, range: CAT_RANGES[cat] })),
    waterScarceCategories: [3, 4],
    waterScarceRule: {
      text: 'TNFD 핵심 지표 C3.0의 "물 부족 지역"은 이 도구에서 Aqueduct 기준 물 스트레스 범주 "높음(40-80%)" 또는 "매우 높음(>80%)"으로 판정합니다. TNFD 권고안 용어집의 물 스트레스 정의(UN-Water 25%·60%·75%)와 기준이 다르므로, 판정 기준을 보고서에 함께 적습니다.',
      textEn: 'For TNFD core global metric C3.0, this tool treats a location as a "water-scarce area" when its Aqueduct baseline water stress category is High (40-80%) or Extremely High (>80%). The TNFD Recommendations glossary defines water stress with UN-Water thresholds (25%, 60%, 75%), which differ; the rule used is stated in the report.',
      refs: [
        'WRI Aqueduct 4.0 rankings: category labels in the source files (Low <10%, Low-Medium 10-20%, Medium-High 20-40%, High 40-80%, Extremely High >80%)',
        'TNFD Recommendations (October 2026), Annex 1 core global metric C3.0 (p. 101)',
        'TNFD LEAP v2.0 (October 2026), Table 6: water physical risk, example indicator "Location flagged as high water scarcity"; reference dataset WRI Aqueduct',
        'TNFD Recommendations (October 2026), Glossary: "Water stress (areas of)"',
      ],
    },
    countries,
  };
  writeJson('aqueduct-bws.json', data);
  return report;
}

if (isMain(import.meta.url)) console.log(buildAqueduct().join('\n'));
