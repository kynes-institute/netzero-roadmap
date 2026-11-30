/**
 * geoBoundaries gbOpen ADM0/ADM1 → data/nature/geo/<cc>.json
 *
 *   node scripts/nature/build-geo.ts [--src <dir>] [--fetch]
 *
 * Reads <src>/geoBoundaries_gbOpen_<date>/meta_<ISO3>_<ADMx>.json and <ISO3>_<ADMx>_simplified.geojson.
 * With --fetch (or when a file is missing) it downloads them from the geoBoundaries API
 * (https://www.geoboundaries.org/api/current/gbOpen/<ISO3>/<ADMx>/). gbAuthoritative is never used.
 *
 * Licence gate: the per-boundary `boundaryLicense` field must be CC BY 4.0 or Public Domain. Any other
 * licence (e.g. ODbL for JPN ADM1, which comes from OpenStreetMap) is excluded and recorded.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { srcDir, readJson, writeJson, geojsonRings, compactRings, bbox, ACCESSED, isMain } from "./common.ts";

export const COUNTRIES = [
  { id: 'KR', iso3: 'KOR' }, { id: 'JP', iso3: 'JPN' }, { id: 'CN', iso3: 'CHN' }, { id: 'UK', iso3: 'GBR' }, { id: 'US', iso3: 'USA' },
] as const;

/** Boundary simplification: Douglas–Peucker tolerance (m) on top of geoBoundaries' own simplified file, and decimals kept. */
export const ADM_TOLERANCE_M = 500;
export const ADM_DIGITS = 4;
/** Snap distance for points just outside the simplified outlines (km) = 4 × ADM_TOLERANCE_M. */
export const SNAP_TOLERANCE_KM = (4 * ADM_TOLERANCE_M) / 1000;

const OK_LICENCE = (l: string) => /CC BY 4\.0|Creative Commons Attribution 4\.0/i.test(l) ? 'CC BY 4.0' : /^public domain$/i.test(l.trim()) ? 'Public Domain' : null;

/** Fixes to source subdivision codes, each with a reason (kept in the output). */
const ISO_FIXES: Record<string, { iso: string; reason: string }> = {
  'USA|South Dakota|SU-SD': { iso: 'US-SD', reason: 'geoBoundaries shapeISO "SU-SD" is a typo for ISO 3166-2 US-SD' },
};

/** Korean display names for Korean ADM1 units (ISO 3166-2:KR codes as given by geoBoundaries). */
const KR_NAMES: Record<string, string> = {
  'KR-11': '서울특별시', 'KR-26': '부산광역시', 'KR-27': '대구광역시', 'KR-28': '인천광역시', 'KR-29': '광주광역시', 'KR-30': '대전광역시', 'KR-31': '울산광역시',
  'KR-50': '세종특별자치시', 'KR-41': '경기도', 'KR-42': '강원특별자치도', 'KR-43': '충청북도', 'KR-44': '충청남도', 'KR-45': '전북특별자치도', 'KR-46': '전라남도',
  'KR-47': '경상북도', 'KR-48': '경상남도', 'KR-49': '제주특별자치도',
};

async function fetchIfMissing(dir: string, iso3: string, adm: string, force: boolean) {
  const meta = join(dir, `meta_${iso3}_${adm}.json`), geo = join(dir, `${iso3}_${adm}_simplified.geojson`);
  if (!force && existsSync(meta) && existsSync(geo)) return;
  const m = await (await fetch(`https://www.geoboundaries.org/api/current/gbOpen/${iso3}/${adm}/`)).json();
  writeFileSync(meta, JSON.stringify(m, null, 2));
  const g = await (await fetch(m.simplifiedGeometryGeoJSON)).text();
  writeFileSync(geo, g);
}

function provenanceOf(m: any, licence: string) {
  return {
    source: `geoBoundaries gbOpen ${m.boundaryISO} ${m.boundaryType} (${m.boundaryID}); upstream: ${m.boundarySource}`,
    url: `https://www.geoboundaries.org/api/current/gbOpen/${m.boundaryISO}/${m.boundaryType}/`,
    version: `boundaryYearRepresented ${m.boundaryYearRepresented}; geoBoundaries build ${m.buildDate}`,
    licence, licenceUrl: licence === 'CC BY 4.0' ? 'https://creativecommons.org/licenses/by/4.0/' : m.licenseSource,
    attribution: `geoBoundaries (Runfola et al. 2020, PLoS ONE 15(4): e0231866), gbOpen; boundary source: ${m.boundarySource}${licence === 'CC BY 4.0' ? ' (CC BY 4.0)' : ' (public domain)'}`,
    accessed: ACCESSED,
    simplification: `geoBoundaries simplified file, then Douglas–Peucker ${ADM_TOLERANCE_M} m and ${ADM_DIGITS} decimals by scripts/nature/build-geo.ts`,
  };
}

export async function buildGeo(force = false) {
  const root = srcDir();
  const sub = readdirSync(root).filter((d) => d.startsWith('geoBoundaries_gbOpen_')).sort().pop() ?? `geoBoundaries_gbOpen_${ACCESSED}`;
  const dir = join(root, sub); mkdirSync(dir, { recursive: true });
  const report: any[] = [];
  for (const c of COUNTRIES) {
    for (const adm of ['ADM0', 'ADM1']) await fetchIfMissing(dir, c.iso3, adm, force);
    const out: any = { _note: 'Administrative outlines for site screening. Simplified; not for legal or survey use.', country: c.id, iso3: c.iso3, snapToleranceKm: SNAP_TOLERANCE_KM, excluded: [] as any[] };
    for (const adm of ['ADM0', 'ADM1'] as const) {
      const m = readJson(join(dir, `meta_${c.iso3}_${adm}.json`));
      const lic = OK_LICENCE(String(m.boundaryLicense));
      if (!lic) { out.excluded.push({ level: adm, boundaryID: m.boundaryID, licence: m.boundaryLicense, source: m.boundarySource, reason: 'licence is not CC BY 4.0 or public domain; not bundled' }); report.push(`${c.iso3} ${adm} EXCLUDED (${m.boundaryLicense})`); continue; }
      const g = readJson(join(dir, `${c.iso3}_${adm}_simplified.geojson`));
      const units = g.features.map((f: any) => {
        const p = f.properties; const key = `${c.iso3}|${p.shapeName}|${p.shapeISO}`;
        const validIso = typeof p.shapeISO === 'string' && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(p.shapeISO);
        const iso = ISO_FIXES[key]?.iso ?? (adm === 'ADM0' ? c.iso3 : validIso ? p.shapeISO : p.shapeID);
        const cr = compactRings(geojsonRings(f.geometry), ADM_TOLERANCE_M, ADM_DIGITS);
        return { iso, name: p.shapeName, ...(c.id === 'KR' && KR_NAMES[iso] ? { nameKo: KR_NAMES[iso] } : {}), ...(ISO_FIXES[key] ? { isoFix: ISO_FIXES[key].reason } : {}), ...(!validIso && adm === 'ADM1' && !ISO_FIXES[key] ? { isoNote: `source shapeISO "${p.shapeISO}" is not a subdivision code; geoBoundaries shapeID used as key` } : {}), bbox: bbox(cr.rings), rings: cr.rings, _v: cr.vertices };
      });
      const verts = units.reduce((a: number, u: any) => a + u._v, 0); units.forEach((u: any) => delete u._v);
      if (adm === 'ADM0') {
        const rings = units.flatMap((u: any) => u.rings);
        out.adm0 = { provenance: provenanceOf(m, lic), unit: { iso: c.iso3, name: m.boundaryName, bbox: bbox(rings), rings } };
      } else out.adm1 = { provenance: provenanceOf(m, lic), units: units.sort((a: any, b: any) => a.iso.localeCompare(b.iso)) };
      report.push(`${c.iso3} ${adm} ${lic} units=${units.length} vertices=${verts}`);
    }
    // ADM1 names and ISO codes only (no geometry) for countries whose ADM1 geometry is excluded, so the
    // province drop-down and the Aqueduct crosswalk still work.
    if (!out.adm1) {
      const g = readJson(join(dir, `${c.iso3}_ADM1_simplified.geojson`));
      out.adm1Names = { note: 'Names and ISO 3166-2 codes only (geometry not bundled because of its licence).', units: g.features.map((f: any) => ({ iso: f.properties.shapeISO, name: String(f.properties.shapeName).replace(/ Prefecture$/, '') })).sort((a: any, b: any) => a.iso.localeCompare(b.iso)) };
    }
    writeJson(`geo/${c.id.toLowerCase()}.json`, out, false);
  }
  return report;
}

if (isMain(import.meta.url)) {
  const r = await buildGeo(process.argv.includes('--fetch'));
  console.log(r.join('\n'));
}
