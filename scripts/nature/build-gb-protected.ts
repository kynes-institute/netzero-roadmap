/**
 * Natural England open data (England only) → data/nature/protected/gb-ne.json
 *
 *   node scripts/nature/build-gb-protected.ts [--src <dir>] [--fetch]
 *
 * Input: <src>/GB/NaturalEngland_<date>/<layer>.{item.json,layer.json,pNNN.geojson}, downloaded with --fetch
 * from the Natural England ArcGIS feature services listed in LAYERS (outSR=4326; the service reprojects
 * from British National Grid, EPSG:27700, with its default transformation; the metre-level datum
 * difference is far below SIMPLIFY_M).
 *
 * Licence gate: each item's licenseInfo must name the Open Government Licence v3.0; otherwise the build fails.
 * Attribution is the item's accessInformation ("© Natural England copyright. Contains Ordnance Survey data
 * © Crown copyright and database right <year>.").
 *
 * Scotland, Wales and Northern Ireland are not covered (separate agencies; see COVERAGE_GAPS).
 *
 * Processing: features of the same site code are merged into one area (even-odd rings); every ring is
 * simplified with Douglas–Peucker SIMPLIFY_M and rounded to DIGITS decimals; a ring that would collapse
 * is kept at a finer tolerance (see compactKeep) so that small sites are not lost.
 */
import { join } from 'node:path';
import { ringAreaKm2, type Ring } from '../../src/core/nature/geometry.ts';
import { encodeRingDelta } from '../../src/core/nature/codec.ts';
import { srcDir, writeJson, geojsonRings, bbox, ACCESSED, isMain, compactKeep } from './common.ts';
import { fetchArcgisLayer, readLayerFeatures, readItem, stripHtml, isoDate, type ArcgisLayer } from './arcgis.ts';

export const SIMPLIFY_M = 50;
export const DIGITS = 4;
export const GB_DIR = 'GB/NaturalEngland_2026-11-30';

const NE = 'https://services.arcgis.com/JJzESW51TqeY9uat/arcgis/rest/services';

interface Desig extends ArcgisLayer { code: string; codeField: string; nameField: string; designation: string; designationEn: string; strip?: RegExp }

export const LAYERS: Desig[] = [
  { name: 'SSSI_England', url: `${NE}/SSSI_England/FeatureServer/0`, itemId: 'f10cbb4425154bfda349ccf493487a80', outFields: ['OBJECTID', 'REF_CODE', 'NAME'], codeField: 'REF_CODE', nameField: 'NAME', code: 'SSSI', designation: '특별과학관심지역(SSSI)', designationEn: 'Site of Special Scientific Interest', strip: / SSSI$/ },
  { name: 'National_Nature_Reserves_England', url: `${NE}/National_Nature_Reserves_England/FeatureServer/0`, itemId: 'ab7bfd86f5b347df8d47fc9bfab80caf', outFields: ['OBJECTID', 'REF_CODE', 'NAME'], codeField: 'REF_CODE', nameField: 'NAME', code: 'NNR', designation: '국가자연보호구역(NNR)', designationEn: 'National Nature Reserve', strip: / NNR$/ },
  { name: 'Special_Areas_of_Conservation_England', url: `${NE}/Special_Areas_of_Conservation_England/FeatureServer/1`, itemId: 'e4142658906c498fa37f0a20d3fdfcff', outFields: ['OBJECTID', 'SAC_CODE', 'SAC_NAME'], codeField: 'SAC_CODE', nameField: 'SAC_NAME', code: 'SAC', designation: '특별보전지역(SAC)', designationEn: 'Special Area of Conservation' },
  { name: 'Special_Protection_Areas_England', url: `${NE}/Special_Protection_Areas_England/FeatureServer/0`, itemId: 'e6ee43be14554663b0a80bb42aa4e671', outFields: ['OBJECTID', 'SPA_CODE', 'SPA_NAME'], codeField: 'SPA_CODE', nameField: 'SPA_NAME', code: 'SPA', designation: '특별보호지역(SPA)', designationEn: 'Special Protection Area' },
  { name: 'National_Parks_England', url: `${NE}/National_Parks_England/FeatureServer/0`, itemId: 'd333c7529754444894e2d7f5044d1bbf', outFields: ['OBJECTID', 'CODE', 'NAME'], codeField: 'CODE', nameField: 'NAME', code: 'NP', designation: '국립공원', designationEn: 'National Park' },
  { name: 'Areas_of_Outstanding_Natural_Beauty_England', url: `${NE}/Areas_of_Outstanding_Natural_Beauty_England/FeatureServer/0`, itemId: '6f2ad07d91304ad79cdecd52489d5046', outFields: ['OBJECTID', 'CODE', 'NAME'], codeField: 'CODE', nameField: 'NAME', code: 'AONB', designation: '경관보전지역(AONB, National Landscape)', designationEn: 'Area of Outstanding Natural Beauty (National Landscape)' },
];

/** UK nations without bundled protected-area data, by ISO 3166-2 code of the geoBoundaries ADM1 unit. */
export const COVERAGE_GAPS = [
  { iso: 'GB-SCT', name: 'Scotland', nameKo: '스코틀랜드', reason: 'NatureScot data not bundled in this release (licence and download not verified)' },
  { iso: 'GB-WLS', name: 'Wales', nameKo: '웨일스', reason: 'Natural Resources Wales data not bundled in this release (licence and download not verified)' },
  { iso: 'GB-NIR', name: 'Northern Ireland', nameKo: '북아일랜드', reason: 'DAERA data not bundled in this release (licence and download not verified)' },
];

export async function fetchGb(force: boolean) {
  const dir = join(srcDir(), GB_DIR); const log: string[] = [];
  for (const l of LAYERS) log.push(...(await fetchArcgisLayer(dir, l, force)));
  return log;
}

const OGL = /Open Government Licence/i;

export function buildGbProtected() {
  const dir = join(srcDir(), GB_DIR);
  const report: string[] = []; const areas: any[] = []; const layers: any[] = []; let vIn = 0, vOut = 0;
  for (const l of LAYERS) {
    const item = readItem(dir, l.name);
    const licence = stripHtml(item.licenseInfo);
    if (!OGL.test(licence)) throw new Error(`${l.name}: licence is not OGL: ${licence}`);
    layers.push({ layer: l.name, title: item.title, itemId: item.id, url: l.url, modified: isoDate(item.modified), licence, attribution: item.accessInformation });
    const groups = new Map<string, { name: string; rings: Ring[] }>();
    for (const f of readLayerFeatures(dir, l.name)) {
      if (!f.geometry) continue;
      const code = String(f.properties[l.codeField] ?? '').trim(); const name = String(f.properties[l.nameField] ?? '').trim();
      const key = code || name;
      if (!groups.has(key)) groups.set(key, { name, rings: [] });
      groups.get(key)!.rings.push(...geojsonRings(f.geometry));
    }
    let n = 0;
    for (const [code, g] of groups) {
      vIn += g.rings.reduce((a, r) => a + r.length / 2, 0);
      const cr = compactKeep(g.rings, SIMPLIFY_M, DIGITS);
      if (!cr.rings.length) { report.push(`${l.code} ${code} ${g.name}: no ring left`); continue; }
      vOut += cr.vertices;
      const name = l.strip ? g.name.replace(l.strip, '') : g.name;
      areas.push({ id: `GB-${l.code}-${code}`, name, nameEn: name, designation: l.designation, designationEn: l.designationEn,
        areaKm2: +Math.abs(cr.rings.reduce((a, r) => a + ringAreaKm2(r), 0)).toFixed(3), bbox: bbox(cr.rings), rings: cr.rings.map((r) => encodeRingDelta(r, DIGITS)) });
      n++;
    }
    report.push(`${l.code}: ${n} sites from ${l.name}`);
  }
  const years = [...new Set(layers.map((x) => (x.attribution.match(/(\d{4})\.?\s*$/) ?? [])[1]).filter(Boolean))].sort();
  const data = {
    _note: '잉글랜드 보호지역 경계(참고용, 단순화본). 법적 경계 확인에는 Natural England 원자료(MAGIC)를 사용해야 합니다.',
    id: 'gb-ne', encoding: `delta-e${DIGITS}`, title: '잉글랜드 지정 보호지역(Natural England)', titleEn: 'Designated sites in England (Natural England)',
    coverage: '잉글랜드의 SSSI, 국가자연보호구역(NNR), 특별보전지역(SAC), 특별보호지역(SPA), 국립공원, 경관보전지역(AONB). 스코틀랜드·웨일스·북아일랜드는 포함하지 않습니다(선별 안 함). 람사르 습지, 지역자연보호구역(LNR), 해양보전구역(MCZ)도 포함하지 않습니다.',
    coverageEn: 'England only: SSSI, National Nature Reserves, Special Areas of Conservation, Special Protection Areas, National Parks and Areas of Outstanding Natural Beauty. Scotland, Wales and Northern Ireland are not included (not screened). Ramsar sites, Local Nature Reserves and Marine Conservation Zones are not included.',
    disclaimer: `원자료는 Natural England의 공개 자료(Open Government Licence v3.0)이며, 이 도구가 ${SIMPLIFY_M} m 허용치로 단순화했습니다. 경계 부근의 판정은 원자료로 확인해야 합니다.`,
    disclaimerEn: `Source: Natural England open data (Open Government Licence v3.0), simplified by this tool with a ${SIMPLIFY_M} m tolerance. Results near a boundary need checking against the source data.`,
    coverageGaps: COVERAGE_GAPS,
    provenance: {
      source: 'Natural England open data: ' + layers.map((x) => x.title).join('; '),
      url: 'https://naturalengland-defra.opendata.arcgis.com/',
      version: layers.map((x) => `${x.layer} item modified ${x.modified}`).join('; '),
      licence: 'Open Government Licence v3.0', licenceUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
      attribution: `© Natural England copyright. Contains Ordnance Survey data © Crown copyright and database right ${years.join(', ')}. Contains public sector information licensed under the Open Government Licence v3.0. Simplified by KYNES Institute.`,
      accessed: ACCESSED,
      simplification: `feature service query with outSR=4326; features merged by site code; Douglas–Peucker ${SIMPLIFY_M} m; ${DIGITS} decimals; rings that would collapse kept at a finer tolerance; delta-encoded integers (1e-${DIGITS} degree).`,
      note: 'England only. Scotland, Wales and Northern Ireland are marked "not screened".',
    },
    layers,
    vertices: { source: vIn, bundled: vOut },
    areas,
  };
  writeJson('protected/gb-ne.json', data, false);
  report.push(`gb-ne: ${areas.length} areas, vertices ${vIn} → ${vOut}`);
  return report;
}

if (isMain(import.meta.url)) {
  if (process.argv.includes('--fetch')) console.log((await fetchGb(true)).join('\n'));
  console.log(buildGbProtected().join('\n'));
}
