/**
 * USGS PAD-US (Protected Areas Database of the United States), GAP Status 1–2 subset → data/nature/protected/us-padus.json
 *
 *   node scripts/nature/build-us-padus.ts [--src <dir>] [--fetch]
 *
 * Input: <src>/US/PADUS_GAP12_<date>/PADUS_GAP12.{item.json,layer.json,pNNN.geojson}, downloaded with --fetch from the
 * USGS web service "PAD-US Protection Status by GAP Status Code" (ArcGIS item 98fce3fb0c8241ce8847e9f7d0d212e9,
 * owner USGS), where GAP_Sts in ('1','2') and GIS_Acres >= FETCH_MIN_ACRES, outSR=4326, 6 decimals.
 *
 * Selection rule (documented in the data file and docs/methodology.md 13): GAP Status 1 or 2 (areas managed
 * for biodiversity) and GIS_Acres >= MIN_ACRES. GAP 3–4 areas and GAP 1–2 areas smaller than MIN_ACRES are not
 * screened. MIN_ACRES was raised until the file met the per-country size budget (scripts/nature/check-size.ts).
 *
 * Processing: features with the same unit name, designation type and feature class are merged into one area
 * (even-odd rings; PAD-US Fee polygons of one unit do not overlap); Douglas–Peucker (TOLERANCE_TIERS); DIGITS decimals;
 * rings that would collapse are kept at a finer tolerance.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ringAreaKm2, type Ring } from '../../src/core/nature/geometry.ts';
import { encodeRingDelta } from '../../src/core/nature/codec.ts';
import { srcDir, writeJson, geojsonRings, bbox, ACCESSED, isMain, compactKeep } from './common.ts';
import { fetchArcgisLayer, readLayerFeatures, readItem, stripHtml, isoDate, type ArcgisLayer } from './arcgis.ts';

export const FETCH_MIN_ACRES = 500;
export const MIN_ACRES = Number(process.env.PADUS_MIN_ACRES ?? 1000);
/**
 * Douglas–Peucker tolerance (m) by the area of the merged unit before simplification: [upper bound km², tolerance m].
 * Larger units get a coarser tolerance; chosen so that the file meets the per-country size budget.
 */
export const TOLERANCE_TIERS: [number, number][] = process.env.PADUS_TIERS ? JSON.parse(process.env.PADUS_TIERS) : [[1000, 200], [Infinity, 400]];
export const toleranceFor = (areaKm2: number) => TOLERANCE_TIERS.find(([max]) => areaKm2 < max)?.[1] ?? TOLERANCE_TIERS[TOLERANCE_TIERS.length - 1][1];
const fmt = (n: number) => n.toLocaleString('en-US');
const tiersText = () => TOLERANCE_TIERS.length === 1 ? `${TOLERANCE_TIERS[0][1]} m` : TOLERANCE_TIERS.map(([max, t], i) => (Number.isFinite(max) ? `${t} m below ${fmt(max)} km²` : `${t} m from ${fmt(TOLERANCE_TIERS[i - 1][0])} km²`)).join(', ');
const tiersKo = () => TOLERANCE_TIERS.length === 1 ? `${TOLERANCE_TIERS[0][1]} m` : TOLERANCE_TIERS.map(([max, t], i) => (Number.isFinite(max) ? `면적 ${fmt(max)} km² 미만 ${t} m` : `${fmt(TOLERANCE_TIERS[i - 1][0])} km² 이상 ${t} m`)).join(', ');
export const DIGITS = 4;
/** Rings (islands, holes) smaller than this after simplification are dropped, except the largest ring of an area. */
export const MIN_RING_KM2 = Number(process.env.PADUS_MIN_RING_KM2 ?? 0.25);
export const US_DIR = 'US/PADUS_GAP12_2026-11-30';

export const LAYER: ArcgisLayer = {
  name: 'PADUS_GAP12',
  url: 'https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/PADUS_Protection_Status_by_GAP_Status_Code/FeatureServer/0',
  itemId: '98fce3fb0c8241ce8847e9f7d0d212e9',
  where: `GAP_Sts IN ('1','2') AND GIS_Acres >= ${FETCH_MIN_ACRES}`,
  outFields: ['OBJECTID', 'Unit_Nm', 'GAP_Sts', 'FeatClass', 'DesTp_Desc', 'MngTp_Desc', 'MngNm_Desc', 'GIS_Acres'],
  pageSize: 100,
  geometryPrecision: 6,
};

/** Korean labels for PAD-US designation types (DesTp_Desc); others are shown in English. */
const DES_KO: Record<string, string> = {
  'National Park': '국립공원', 'National Wildlife Refuge': '국립야생동물보호구역', 'Wilderness Area': '원생지역', 'Wilderness Study Area': '원생지역 후보지',
  'National Monument': '국가기념물 지역', 'Research Natural Area': '연구용 자연지역', 'Conservation Easement': '보전지역권', 'State Conservation Area': '주 보전지역',
  'State Park': '주립공원', 'State Wilderness': '주 원생지역', 'State Recreation Area': '주 휴양지역', 'State Resource Management Area': '주 자원관리지역',
  'Local Conservation Area': '지방 보전지역', 'Private Conservation': '민간 보전지역', 'Conservation Area': '보전지역', 'Wild and Scenic River': '야생·경관 하천',
  'National Lakeshore or Seashore': '국립 호안·해안', 'Resource Management Area': '자원관리지역', 'National Forest': '국유림', 'Watershed Protection Area': '수원 보호지역',
};

export async function fetchUs(force: boolean) { return fetchArcgisLayer(join(srcDir(), US_DIR), LAYER, force); }

export function buildUsPadus() {
  const dir = join(srcDir(), US_DIR);
  const item = readItem(dir, LAYER.name);
  const layerMeta = JSON.parse(readFileSync(join(dir, `${LAYER.name}.layer.json`), 'utf8'));
  const dataEdited = isoDate(layerMeta.editingInfo.dataLastEditDate);
  if (!/U\.S\. Geological Survey|USGS/.test(item.accessInformation ?? '')) throw new Error(`unexpected item owner/credit: ${item.accessInformation}`);
  const groups = new Map<string, { name: string; des: string; feat: string; mng: string; gap: Set<string>; acres: number; minId: number; rings: Ring[] }>();
  let feats = 0;
  for (const f of readLayerFeatures(dir, LAYER.name)) {
    const p = f.properties;
    if (!f.geometry || !['1', '2'].includes(String(p.GAP_Sts)) || !(p.GIS_Acres >= MIN_ACRES)) continue;
    feats++;
    const key = `${p.Unit_Nm}|${p.DesTp_Desc}|${p.FeatClass}`;
    if (!groups.has(key)) groups.set(key, { name: String(p.Unit_Nm).trim(), des: String(p.DesTp_Desc).trim(), feat: p.FeatClass, mng: String(p.MngNm_Desc ?? '').trim(), gap: new Set(), acres: 0, minId: p.OBJECTID, rings: [] });
    const g = groups.get(key)!;
    g.gap.add(String(p.GAP_Sts)); g.acres += p.GIS_Acres; g.minId = Math.min(g.minId, p.OBJECTID);
    g.rings.push(...geojsonRings(f.geometry));
  }
  const areas: any[] = []; let vIn = 0, vOut = 0, refined = 0, droppedRings = 0;
  for (const g of groups.values()) {
    vIn += g.rings.reduce((a, r) => a + r.length / 2, 0);
    const cr = compactKeep(g.rings, toleranceFor(Math.abs(g.rings.reduce((a, r) => a + ringAreaKm2(r), 0))), DIGITS);
    if (!cr.rings.length) continue;
    const sizes = cr.rings.map((r) => Math.abs(ringAreaKm2(r))); const largest = sizes.indexOf(Math.max(...sizes));
    const kept = cr.rings.filter((_, i) => i === largest || sizes[i] >= MIN_RING_KM2);
    droppedRings += cr.rings.length - kept.length; cr.vertices = kept.reduce((a, r) => a + r.length / 2, 0); cr.rings = kept;
    vOut += cr.vertices; refined += cr.refined;
    const gap = [...g.gap].sort().join('·');
    areas.push({ id: `US-PADUS-${g.minId}`, name: g.name, nameEn: g.name, designation: `${DES_KO[g.des] ?? g.des} (GAP ${gap})`, designationEn: `${g.des} (GAP ${gap})`,
      areaKm2: +Math.abs(cr.rings.reduce((a, r) => a + ringAreaKm2(r), 0)).toFixed(2), bbox: bbox(cr.rings), rings: cr.rings.map((r) => encodeRingDelta(r, DIGITS)) });
  }
  areas.sort((a, b) => a.id.localeCompare(b.id));
  const data = {
    _note: '미국 보호지역 일부(PAD-US GAP 1·2, 면적 기준 이상). 선별 목적의 단순화본이며 법적 경계가 아닙니다.',
    id: 'us-padus', encoding: `delta-e${DIGITS}`, title: `미국 보호지역 데이터베이스 PAD-US: GAP 1·2, ${MIN_ACRES.toLocaleString('en-US')}에이커 이상(USGS)`,
    titleEn: `Protected Areas Database of the United States (PAD-US), GAP Status 1–2, ≥ ${MIN_ACRES.toLocaleString('en-US')} acres (USGS)`,
    coverage: `PAD-US 중 GAP 1·2(생물다양성 보전 목적으로 관리) 구역 가운데 GIS 면적 ${MIN_ACRES.toLocaleString('en-US')}에이커(약 ${(MIN_ACRES * 0.0040468564224).toFixed(1)} km²) 이상인 곳만 담았습니다. GAP 3·4 구역과 그보다 작은 GAP 1·2 구역은 선별하지 않습니다.`,
    coverageEn: `Only PAD-US areas with GAP Status 1 or 2 (managed for biodiversity) and a GIS area of at least ${MIN_ACRES.toLocaleString('en-US')} acres (about ${(MIN_ACRES * 0.0040468564224).toFixed(1)} km²). GAP 3–4 areas and smaller GAP 1–2 areas are not screened.`,
    disclaimer: `USGS PAD-US 웹 서비스 자료(공공 영역)를 이 도구가 골라 단순화했습니다(허용치 ${tiersKo()}). 경계 부근의 판정과 작은 보호지역은 원자료로 확인해야 합니다.`,
    disclaimerEn: `USGS PAD-US web service data (public domain), subset and simplified by this tool (Douglas–Peucker tolerance ${tiersText()}). Results near a boundary and small protected areas need checking against the source data.`,
    selection: { gapStatus: ['1', '2'], minAcres: MIN_ACRES, fetchMinAcres: FETCH_MIN_ACRES, features: feats, rule: `GAP_Sts IN ('1','2') AND GIS_Acres >= ${MIN_ACRES}` },
    provenance: {
      source: `USGS Gap Analysis Project, PAD-US web service "${item.title}" (ArcGIS item ${item.id})`,
      url: LAYER.url.replace(/\/0$/, ''),
      version: `service data last edited ${dataEdited} (layer editingInfo.dataLastEditDate); item modified ${isoDate(item.modified)}. The service represents the current PAD-US release; the release number (4.x) is not stated in the service metadata.`,
      licence: 'Public domain (U.S. Government work)', licenceUrl: 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
      attribution: `U.S. Geological Survey (USGS) Gap Analysis Project (GAP), Protected Areas Database of the United States (PAD-US). Subset (GAP 1–2, ≥ ${MIN_ACRES} acres) and simplified by KYNES Institute.`,
      accessed: ACCESSED,
      simplification: `feature service query with outSR=4326 and 6 decimals; ${LAYER.where} downloaded, then GIS_Acres >= ${MIN_ACRES} kept; features merged by unit name, designation type and feature class; Douglas–Peucker by unit size (${tiersText()}); ${DIGITS} decimals; rings that would collapse kept at a finer tolerance; rings (islands, holes) smaller than ${MIN_RING_KM2} km² dropped except the largest ring of each area; delta-encoded integers (1e-${DIGITS} degree).`,
      note: stripHtml(item.licenseInfo).slice(0, 400),
    },
    vertices: { source: vIn, bundled: vOut },
    areas,
  };
  writeJson('protected/us-padus.json', data, false);
  return [`us-padus: ${feats} features → ${areas.length} areas (GAP 1–2, ≥ ${MIN_ACRES} acres), vertices ${vIn} → ${vOut}, ${refined} rings refined, ${droppedRings} rings < ${MIN_RING_KM2} km² dropped, tolerances ${tiersText()}`];
}

if (isMain(import.meta.url)) {
  if (process.argv.includes('--fetch')) console.log((await fetchUs(true)).join('\n'));
  console.log(buildUsPadus().join('\n'));
}
