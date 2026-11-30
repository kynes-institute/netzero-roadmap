import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pointInRing, pointInRings, distanceToRingsKm, haversineKm, ringAreaKm2, areaKm2, simplifyRing, quantiseRing, bboxOf, bboxDistanceKm,
  proximityOf, screenProtected, nearestProtected, findAdm1, inCountry, waterStress, isWaterScarce, locateSite, PROXIMITY_BANDS_KM,
  normaliseAdmName, buildCrosswalk, parseCsv, readXlsx, unzipEntries, interpretEncore, diagnoseEncore, filterByIsic, normaliseRating, isicDigits,
  parseIsicCode, isicLookup, guidanceFor,
} from '../src/core/index.ts';
import type { NatureCountryGeo, AqueductData, ProtectedDataset, IsicData, SectorGuidance } from '../src/core/index.ts';
import { rebuildRings } from '../scripts/nature/build-kr-parks.ts';
import { checkSize } from '../scripts/nature/check-size.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const geoOf = (cc: string, prot: ProtectedDataset[] = []): NatureCountryGeo => ({ ...read(`../data/nature/geo/${cc}.json`), protected: prot });
const KNPS: ProtectedDataset = read('../data/nature/protected/kr-knps.json');
const KR = geoOf('kr', [KNPS]);
const AQ: AqueductData = read('../data/nature/aqueduct-bws.json');
const ISIC: IsicData = read('../data/nature/isic.json');
const SG: { guidance: SectorGuidance[] } = read('../data/nature/tnfd-sector-guidance.json');

// Reference points (WGS 84, decimal degrees): summits and city halls.
const P = {
  baegundae: { lat: 37.6586, lon: 126.9779 }, // 북한산 백운대
  daecheongbong: { lat: 38.1192, lon: 128.4655 }, // 설악산 대청봉
  cheonwangbong: { lat: 35.3370, lon: 127.7307 }, // 지리산 천왕봉
  baengnokdam: { lat: 33.3617, lon: 126.5292 }, // 한라산 백록담
  seoulCityHall: { lat: 37.5663, lon: 126.9779 },
  busanCityHall: { lat: 35.1798, lon: 129.0750 },
  daejeonCityHall: { lat: 36.3504, lon: 127.3845 },
  jeonjuCityHall: { lat: 35.8242, lon: 127.1480 },
};

// ---------- geometry ----------
const square = (x0: number, y0: number, s: number) => [x0, y0, x0 + s, y0, x0 + s, y0 + s, x0, y0 + s];

test('geometry: even-odd point in polygon with a hole, island in hole and a separate part', () => {
  const rings = [square(0, 0, 10), square(3, 3, 4), square(4, 4, 2), square(20, 0, 2)];
  assert.equal(pointInRings(1, 1, rings), true);
  assert.equal(pointInRings(3.5, 3.5, rings), false, 'in hole');
  assert.equal(pointInRings(5, 5, rings), true, 'island in hole');
  assert.equal(pointInRings(21, 1, rings), true, 'second part');
  assert.equal(pointInRings(15, 5, rings), false);
  assert.equal(pointInRing(-1, 5, square(0, 0, 10)), false);
});

test('geometry: planar distance to edges agrees with haversine (<0.1% up to 10 km, <0.5% up to 50 km, latitude 0-60°)', () => {
  for (const lat of [0, 20, 37.5, 60]) for (const km of [0.5, 1, 5, 10, 50]) for (const bearing of [0, 45, 90, 135]) {
    const dLat = (km / 6371.0088) * (180 / Math.PI) * Math.cos((bearing * Math.PI) / 180);
    const dLon = ((km / 6371.0088) * (180 / Math.PI) * Math.sin((bearing * Math.PI) / 180)) / Math.cos(((lat + dLat / 2) * Math.PI) / 180);
    const tx = 127 + dLon, ty = lat + dLat;
    const ring = [tx, ty, tx + 1e-9, ty, tx, ty + 1e-9]; // a point-like ring
    const d = distanceToRingsKm(127, lat, [ring]); const h = haversineKm(127, lat, tx, ty);
    const rel = Math.abs(d - h) / h;
    assert.ok(rel < (km <= 10 ? 1e-3 : 5e-3), `lat ${lat} km ${km} bearing ${bearing}: ${rel}`);
  }
});

test('geometry: distance to a square edge, inside distance, bbox lower bound', () => {
  const sq = square(127, 37, 0.1);
  const d = distanceToRingsKm(127.05, 36.99, [sq]);
  assert.ok(Math.abs(d - haversineKm(127.05, 36.99, 127.05, 37)) < 1e-3);
  assert.ok(Math.abs(distanceToRingsKm(127.05, 37.09, [sq]) - haversineKm(127.05, 37.09, 127.05, 37.1)) < 1e-3, 'inside: distance to the nearest (top) edge');
  const b = bboxOf([sq]); assert.deepEqual(b, [127, 37, 127.1, 37.1]);
  assert.equal(bboxDistanceKm(127.05, 37.05, b), 0);
  assert.ok(bboxDistanceKm(126.9, 37.05, b) <= distanceToRingsKm(126.9, 37.05, [sq]));
});

test('geometry: area of a 1°×1° cell at the equator and orientation sign', () => {
  const r = square(0, 0, 1);
  const expect = (6371.0088 * Math.PI / 180) ** 2; // ≈ 12,364 km² (planar, cos(0.5°) ≈ 1)
  assert.ok(Math.abs(ringAreaKm2(r) - expect) / expect < 1e-3);
  assert.ok(ringAreaKm2([...r].reverse().flatMap((_, i, a) => (i % 2 ? [] : [a[i + 1], a[i]]))) < 0);
  assert.ok(Math.abs(areaKm2([square(0, 0, 1), [0.25, 0.25, 0.25, 0.75, 0.75, 0.75, 0.75, 0.25]]) - expect * 0.75) / expect < 2e-3);
});

test('geometry: Douglas–Peucker keeps corners, drops collinear points, respects tolerance; quantise drops duplicates', () => {
  const ring: number[] = [];
  for (let i = 0; i <= 100; i++) ring.push(127 + i * 0.001, 37); // bottom edge with 101 collinear points
  ring.push(127.1, 37.1, 127, 37.1);
  const s = simplifyRing(ring, 10);
  assert.equal(s.length / 2, 4);
  const wobble = [127, 37, 127.05, 37.0001, 127.1, 37, 127.1, 37.1, 127, 37.1];
  assert.equal(simplifyRing(wobble, 5).length / 2, 5, '11 m bump kept at 5 m tolerance');
  assert.equal(simplifyRing(wobble, 50).length / 2, 4, '11 m bump dropped at 50 m tolerance');
  assert.deepEqual(quantiseRing([1.000001, 2, 1.000002, 2, 3, 4, 1, 2], 4), [1, 2, 3, 4]);
});

// ---------- Korea national parks ----------
test('kr parks: 22 parks from the source, unique ids, provenance and disclaimer present', () => {
  assert.equal(KNPS.areas.length, 22);
  assert.equal(new Set(KNPS.areas.map((a) => a.id)).size, 22);
  assert.ok(!KNPS.areas.some((a) => a.name.includes('팔공산')), 'Palgongsan is not in the source file');
  assert.match(KNPS.provenance.url, /data\.go\.kr\/data\/15017313/);
  assert.match(KNPS.disclaimer!, /법적 효력/);
  for (const a of KNPS.areas) { assert.ok(a.rings.length >= 1 && a.rings.every((r) => r.length >= 6), a.name); assert.ok(Math.abs((a as any).areaKm2 - (a as any).sourceAreaKm2) / (a as any).sourceAreaKm2 < 0.01, `${a.name} area within 1% of source vertices`); }
});

test('kr parks: summits are inside their park; Seoul City Hall is outside every park', () => {
  const inside = (p: { lat: number; lon: number }) => KNPS.areas.filter((a) => pointInRings(p.lon, p.lat, a.rings)).map((a) => a.name);
  assert.deepEqual(inside(P.baegundae), ['북한산국립공원']);
  assert.deepEqual(inside(P.daecheongbong), ['설악산국립공원']);
  assert.deepEqual(inside(P.cheonwangbong), ['지리산국립공원']);
  assert.deepEqual(inside(P.baengnokdam), ['한라산국립공원']);
  assert.deepEqual(inside(P.seoulCityHall), []);
  assert.deepEqual(inside(P.busanCityHall), []);
});

test('kr parks: screening bands and nearest park', () => {
  const hits = screenProtected(KNPS, P.baegundae.lon, P.baegundae.lat);
  assert.equal(hits[0].name, '북한산국립공원'); assert.equal(hits[0].proximity, 'inside'); assert.equal(hits[0].distanceKm, 0);
  const city = screenProtected(KNPS, P.seoulCityHall.lon, P.seoulCityHall.lat);
  assert.ok(city.every((h) => h.proximity !== 'inside'));
  const nr = nearestProtected(KNPS, P.seoulCityHall.lon, P.seoulCityHall.lat)!;
  assert.equal(nr.area.name, '북한산국립공원'); assert.equal(nr.inside, false);
  assert.ok(nr.distanceKm > 2 && nr.distanceKm < 10, `Seoul City Hall to Bukhansan ${nr.distanceKm} km`);
  // A point 0.5 km south of the southernmost Bukhansan vertex is in the 1 km band.
  const bk = KNPS.areas.find((a) => a.name === '북한산국립공원')!;
  let minLat = Infinity, lonAt = 0; for (const r of bk.rings) for (let i = 0; i < r.length; i += 2) if (r[i + 1] < minLat) { minLat = r[i + 1]; lonAt = r[i]; }
  const near = screenProtected(KNPS, lonAt, minLat - 0.5 / 111.2).find((h) => h.name === '북한산국립공원')!;
  assert.equal(near.proximity, 'within1km'); assert.ok(Math.abs(near.distanceKm - 0.5) < 0.02);
  assert.equal(proximityOf(false, PROXIMITY_BANDS_KM.near), 'within5km');
  assert.equal(proximityOf(false, 4.999), 'within5km');
  assert.equal(proximityOf(false, 5), 'beyond');
});

test('kr parks: ring rebuild closes on the first vertex, drops duplicates and handles unclosed tails', () => {
  const a = [[0, 0], [1, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
  const tail = [[5, 5], [5.001, 5], [5.001, 5.001], [5, 5.001]]; // unclosed, end 0.11 km from start → closed
  const stray = [[6, 6], [6.001, 6], [6.001, 6.02]]; // > 3 km jump from the tail, end 2 km from start → dropped
  const { rings, log } = rebuildRings([...a, ...tail, ...stray]);
  assert.deepEqual(rings[0], [0, 0, 1, 0, 1, 1, 0, 1]);
  assert.equal(rings.length, 2);
  assert.equal(log.length, 2); assert.match(log[1], /dropped/);
});

// ---------- ADM1 and Aqueduct ----------
test('adm1: city halls and summits fall in the right Korean province; outside points are not in Korea', () => {
  const t = KR.snapToleranceKm;
  const iso = (p: { lat: number; lon: number }) => findAdm1(KR.adm1!.units, p.lon, p.lat, t)?.unit.iso;
  assert.equal(iso(P.seoulCityHall), 'KR-11'); assert.equal(iso(P.busanCityHall), 'KR-26'); assert.equal(iso(P.daejeonCityHall), 'KR-30');
  assert.equal(iso(P.jeonjuCityHall), 'KR-45'); assert.equal(iso(P.baengnokdam), 'KR-49'); assert.equal(iso(P.daecheongbong), 'KR-42');
  assert.equal(inCountry(KR, P.seoulCityHall.lon, P.seoulCityHall.lat, t), true);
  assert.equal(inCountry(KR, 139.69, 35.69, t), false, 'Tokyo is not in Korea');
  assert.equal(findAdm1(KR.adm1!.units, 139.69, 35.69, t), null);
});

test('adm1: UK, US and China lookups; Japan has no ADM1 geometry (ODbL source excluded)', () => {
  const uk = geoOf('uk'), us = geoOf('us'), cn = geoOf('cn'), jp = geoOf('jp');
  assert.equal(findAdm1(uk.adm1!.units, -0.1278, 51.5074, uk.snapToleranceKm)?.unit.iso, 'GB-ENG');
  assert.equal(findAdm1(uk.adm1!.units, -3.1883, 55.9533, uk.snapToleranceKm)?.unit.iso, 'GB-SCT');
  assert.equal(findAdm1(us.adm1!.units, -118.2437, 34.0522, us.snapToleranceKm)?.unit.iso, 'US-CA');
  assert.equal(findAdm1(us.adm1!.units, -100.35, 44.37, us.snapToleranceKm)?.unit.iso, 'US-SD', 'SU-SD fixed');
  assert.equal(findAdm1(cn.adm1!.units, 116.4074, 39.9042, cn.snapToleranceKm)?.unit.name, 'Beijing Municipality');
  assert.equal(jp.adm1, undefined); assert.match((jp as any).excluded[0].licence, /Open Database License/);
  assert.equal((jp as any).adm1Names.units.length, 47);
  assert.equal(inCountry(jp, 139.6917, 35.6895, jp.snapToleranceKm), true);
  for (const g of [KR, uk, us, cn, jp]) assert.ok(['CC BY 4.0', 'Public Domain'].includes(g.adm0.provenance.licence));
});

test('aqueduct: categories and C3.0 water-scarce rule follow the source labels (High 40-80%, Extremely High >80%)', () => {
  assert.deepEqual(AQ.categories.map((c) => [c.cat, c.label]), [[0, 'Low (<10%)'], [1, 'Low - Medium (10-20%)'], [2, 'Medium - High (20-40%)'], [3, 'High (40-80%)'], [4, 'Extremely High (>80%)']]);
  assert.deepEqual(AQ.waterScarceCategories, [3, 4]);
  assert.equal(isWaterScarce(AQ, 2), false); assert.equal(isWaterScarce(AQ, 3), true); assert.equal(isWaterScarce(AQ, 4), true);
  assert.equal(isWaterScarce(AQ, -9999), null); assert.equal(isWaterScarce(AQ, undefined), null);
  assert.match(AQ.provenance.attribution, /^Source: WRI Aqueduct, accessed on \d{4}-\d{2}-\d{2}/);
});

test('aqueduct: values equal the source rows; province lookup by ISO with country fallback', () => {
  const seoul = waterStress(AQ, 'KR', 'KR-11');
  assert.equal(seoul.level, 'province'); assert.equal(seoul.row!.gid, 'KOR.16_1'); assert.equal(seoul.row!.score, 2.2292); assert.equal(seoul.cat, 2); assert.equal(seoul.waterScarce, false);
  const jb = waterStress(AQ, 'KR', 'KR-45');
  assert.equal(jb.row!.name, 'Jeollabuk-do'); assert.equal(jb.cat, 3); assert.equal(jb.waterScarce, true);
  const kr = waterStress(AQ, 'KR');
  assert.equal(kr.level, 'country'); assert.equal(kr.row!.score, 2.3812); assert.equal(kr.cat, 2);
  assert.equal(waterStress(AQ, 'XX').level, 'none');
});

test('crosswalk: every Korean, Japanese, British and US-state Aqueduct row is matched; listed exceptions are recorded', () => {
  for (const cc of ['KR', 'JP', 'UK', 'US', 'CN']) assert.deepEqual(AQ.countries[cc].unmatchedAqueduct, [], cc);
  assert.deepEqual(AQ.countries.KR.unmatchedAdm1, []);
  assert.deepEqual(AQ.countries.CN.unmatchedAdm1.map((u) => u.name).sort(), ['Hong Kong Special Administrative Region', 'Macau Special Administrative Region', 'Taiwan Province']);
  assert.equal(AQ.countries.US.unmatchedAdm1.length, 5);
  const byGid = (cc: string, gid: string) => AQ.countries[cc].provinces.find((p) => p.gid === gid)!;
  assert.equal(byGid('KR', 'KOR.6_1').iso, 'KR-42'); assert.equal(byGid('KR', 'KOR.2_1').iso, 'KR-43');
  assert.equal(byGid('JP', 'JPN.13_1').iso, 'JP-28'); assert.equal(byGid('JP', 'JPN.13_1').match, 'manual');
  assert.equal(byGid('JP', 'JPN.27_1').iso, 'JP-42');
  const isoSet = new Set(AQ.countries.US.provinces.map((p) => p.iso)); assert.equal(isoSet.size, 51);
});

test('crosswalk: normalisation and manual precedence', () => {
  assert.equal(normaliseAdmName('Chungcheongbuk-do'), normaliseAdmName('North Chungcheong'));
  assert.equal(normaliseAdmName('Jeollanam-do'), normaliseAdmName('South Jeolla'));
  assert.equal(normaliseAdmName('Gangwon-do'), normaliseAdmName('Gangwon'));
  assert.equal(normaliseAdmName('Aichi Prefecture'), 'aichi');
  assert.equal(normaliseAdmName('Guangxi Zhuang Autonomous Region'), normaliseAdmName('Guangxi'));
  assert.equal(normaliseAdmName('Busan'), 'busan');
  const r = buildCrosswalk([{ gid: 'a', name: 'Alpha' }, { gid: 'b', name: 'Beta' }, { gid: 'c', name: 'Gamma' }], [{ iso: 'X-1', name: 'Alpha Province' }, { iso: 'X-2', name: 'Bet' }, { iso: 'X-3', name: 'Delta' }], [{ gid: 'b', iso: 'X-2', reason: 'test' }]);
  assert.deepEqual(r.pairs, [{ gid: 'b', iso: 'X-2', match: 'manual' }, { gid: 'a', iso: 'X-1', match: 'normalised' }]);
  assert.deepEqual(r.unmatchedAqueduct.map((x) => x.gid), ['c']); assert.deepEqual(r.unmatchedAdm1.map((x) => x.iso), ['X-3']);
});

test('locateSite: site inside Bukhansan, city site, province-only site, Japan site and invalid coordinates', () => {
  const a = locateSite({ id: 's1', name: 'A', country: 'KR', ...P.baegundae }, KR, AQ);
  assert.equal(a.basis, 'coords'); assert.equal(a.inCountry, true); assert.ok(['KR-11', 'KR-41'].includes(a.adm1!.iso), 'Baegundae lies on the Seoul/Gyeonggi line');
  assert.equal(a.protectedScreened[0].hits[0].proximity, 'inside'); assert.equal(a.water.level, 'province');
  const b = locateSite({ id: 's2', name: 'B', country: 'KR', ...P.jeonjuCityHall }, KR, AQ);
  assert.equal(b.adm1!.iso, 'KR-45'); assert.equal(b.water.waterScarce, true);
  assert.equal(b.protectedScreened[0].hits.length, 0); assert.ok(b.protectedScreened[0].nearest);
  const c = locateSite({ id: 's3', name: 'C', country: 'KR', adm1Iso: 'KR-26' }, KR, AQ);
  assert.equal(c.basis, 'province'); assert.equal(c.adm1!.how, 'selected'); assert.equal(c.protectedScreened.length, 0); assert.equal(c.water.row!.name, 'Busan');
  const d = locateSite({ id: 's4', name: 'D', country: 'KR', adm1Iso: 'KR-26', ...P.seoulCityHall }, KR, AQ);
  assert.equal(d.adm1Mismatch, true); assert.equal(d.adm1!.iso, 'KR-11');
  const jp = geoOf('jp');
  const e = locateSite({ id: 's5', name: 'E', country: 'JP', lat: 35.6895, lon: 139.6917, adm1Iso: 'JP-13' }, jp, AQ);
  assert.equal(e.adm1!.how, 'selected'); assert.equal(e.water.row!.name, 'Tokyo'); assert.deepEqual(e.protectedScreened, []);
  const f = locateSite({ id: 's6', name: 'F', country: 'KR', lat: 95, lon: 127 }, KR, AQ);
  assert.equal(f.basis, 'none'); assert.equal(f.water.level, 'country');
  const g = locateSite({ id: 's7', name: 'G', country: 'KR', lat: 35.69, lon: 139.69 }, KR, AQ);
  assert.equal(g.inCountry, false); assert.equal(g.adm1, null);
});

// ---------- ENCORE import ----------
test('encore: CSV parsing with quotes, semicolons and BOM', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
  assert.deepEqual(parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
  assert.equal(normaliseRating('Very High'), 'VH'); assert.equal(normaliseRating('n/a'), 'N/A'); assert.equal(normaliseRating('No data'), 'ND'); assert.equal(normaliseRating('xyz'), null);
  assert.equal(isicDigits('A_01_011_0111'), '0111'); assert.equal(isicDigits('2011'), '2011'); assert.equal(isicDigits('C 20.1'), '201');
});

test('encore: wide layout (services as columns) and class/group filtering', () => {
  const csv = 'ISIC Unique code,ISIC Class,Water supply,Pollination,Notes\nC_20_201_2011,Manufacture of basic chemicals,H,VL,x\nC_20_202,Manufacture of other chemical products,M,ND,\nA_01_011_0111,Growing of cereals,VH,VH,';
  const t = interpretEncore(parseCsv(csv))!;
  assert.equal(t.layout, 'wide'); assert.equal(t.kind, 'dependency'); assert.deepEqual(t.itemColumns, ['Water supply', 'Pollination']);
  assert.equal(t.records.length, 6);
  assert.deepEqual(filterByIsic(t.records, '2011').map((r) => `${r.item}:${r.rating}`), ['Water supply:H', 'Pollination:VL']);
  assert.equal(filterByIsic(t.records, '20').length, 4, 'division matches every group and class in it');
  assert.equal(filterByIsic(t.records, '2023').length, 2, 'class 2023 matches group 202');
  assert.equal(filterByIsic(t.records, '99').length, 0);
});

test('encore: long layout (pressure, rating columns) and unrecognised files', () => {
  const csv = 'Title line\nISIC Unique code,ISIC Group,Pressure,Rating\n201,Basic chemicals,Volume of water use,H\n201,Basic chemicals,Emissions of GHG,VH\n201,Basic chemicals,,M';
  const t = interpretEncore(parseCsv(csv))!;
  assert.equal(t.layout, 'long'); assert.equal(t.kind, 'pressure'); assert.equal(t.records.length, 2); assert.equal(t.skippedRows, 1);
  assert.equal(interpretEncore([['a', 'b'], ['1', '2']]), null);
  assert.equal(interpretEncore([['ISIC code', 'Comment'], ['2011', 'text']]), null);
});

/** Minimal XLSX writer for the test: stored (method 0) or deflated (method 8) entries. */
async function makeXlsx(sheetRows: string[][], deflate: boolean): Promise<Uint8Array> {
  const strings: string[] = []; const si = (s: string) => { let i = strings.indexOf(s); if (i < 0) { strings.push(s); i = strings.length - 1; } return i; };
  const col = (i: number) => String.fromCharCode(65 + i);
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>${sheetRows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => /^\d+(\.\d+)?$/.test(v) ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(v)}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files: Record<string, string> = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="Dependencies" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst>${strings.map((s) => `<si><t>${s.replace(/&/g, '&amp;')}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': sheet,
  };
  files['xl/sharedStrings.xml'] = `<sst>${strings.map((s) => `<si><t>${s.replace(/&/g, '&amp;')}</t></si>`).join('')}</sst>`;
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const central: Uint8Array[] = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text); const nm = enc.encode(name);
    const data = deflate ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()) : raw;
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, deflate ? 8 : 0, true); lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nm.length, true);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, deflate ? 8 : 0, true); ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    parts.push(new Uint8Array(lh.buffer), nm, data); central.push(new Uint8Array(ch.buffer), nm); off += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const eocd = new DataView(new ArrayBuffer(22)); eocd.setUint32(0, 0x06054b50, true); eocd.setUint16(8, Object.keys(files).length, true); eocd.setUint16(10, Object.keys(files).length, true); eocd.setUint32(12, cdSize, true); eocd.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(eocd.buffer)]; const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

test('encore: XLSX reading (stored and deflated entries) feeds the same interpreter', async () => {
  const rows = [['ISIC Unique code', 'ISIC Class', 'Water supply', 'Water flow regulation'], ['2011', 'Manufacture of basic chemicals', 'H', 'M'], ['1311', 'Spinning & weaving', 'VH', 'L']];
  for (const deflate of [false, true]) {
    const buf = await makeXlsx(rows, deflate);
    assert.equal(unzipEntries(buf).size, 4);
    const sheets = await readXlsx(buf);
    assert.equal(sheets[0].name, 'Dependencies'); assert.deepEqual(sheets[0].rows, rows);
    const t = interpretEncore(sheets[0].rows)!;
    assert.deepEqual(filterByIsic(t.records, '1311').map((r) => r.rating), ['VH', 'L']);
  }
  assert.throws(() => unzipEntries(new Uint8Array(40)), /not a zip/);
});

// ---------- synthetic ENCORE-style fixture (test/fixtures/encore-synthetic; not ENCORE data) ----------
const fixture = (f: string) => readFileSync(new URL(`./fixtures/encore-synthetic/${f}`, import.meta.url), 'utf8');
const SERVICES = (read('../data/nature/checklist-encore-services.json').groups as any[]).flatMap((g) => g.services.map((x: any) => x.nameEn));

test('encore fixture: wide dependency layout with "ISIC level used for analysis" resolves group and class rows', async () => {
  const rows = parseCsv(fixture('dependencies-wide.csv'));
  assert.match(rows[0][0], /^SYNTHETIC TEST FIXTURE/);
  for (const sheet of [rows, (await readXlsx(await makeXlsx(rows, true)))[0].rows]) {
    const t = interpretEncore(sheet)!;
    assert.equal(t.layout, 'wide'); assert.equal(t.kind, 'dependency');
    assert.equal(t.levelColumn, 'ISIC level used for analysis');
    assert.equal(t.activityColumn, 'Description');
    assert.deepEqual(t.itemColumns, SERVICES, 'the 25 ecosystem services, and no ISIC or level column');
    // Four activities × 25 services; NA and ND are kept as ratings.
    assert.equal(t.records.length, 100);
    assert.deepEqual([...new Set(t.records.map((r) => r.isicDigits))], ['2011', '202', '0111', '3600'], 'class code for class rows, group code for the group row');
    assert.equal(filterByIsic(t.records, '2011').length, 25);
    assert.equal(filterByIsic(t.records, '2023').length, 25, 'class 2023 falls under group 202');
    assert.deepEqual(filterByIsic(t.records, '2011').slice(0, 7).map((r) => r.rating), ['VH', 'H', 'M', 'L', 'VL', 'N/A', 'ND']);
  }
});

test('encore fixture: long pressure layout reads item and rating columns; rows without a rating are skipped', () => {
  const t = interpretEncore(parseCsv(fixture('pressures-long.csv')), 'pressure')!;
  assert.equal(t.layout, 'long'); assert.equal(t.kind, 'pressure');
  assert.equal(t.levelColumn, 'ISIC level used for analysis');
  assert.deepEqual(t.itemColumns, ['Pressure']);
  assert.equal(t.records.length, 12); assert.equal(t.skippedRows, 1);
  assert.deepEqual(filterByIsic(t.records, '202').map((r) => `${r.item}:${r.rating}`), ['Synthetic pressure item 1:H', 'Synthetic pressure item 2:L', 'Synthetic pressure item 3:N/A']);
  assert.equal(interpretEncore(parseCsv(fixture('pressures-long.csv')))!.kind, 'pressure', 'kind from the item header without a hint');
});

test('encore: unrecognised files are diagnosed (empty, no ISIC column, no rating columns, no valid ratings)', () => {
  assert.deepEqual(diagnoseEncore([]), { ok: false, problem: 'empty', headers: [] });
  const noIsic = diagnoseEncore(parseCsv('Activity,Water supply\nFarming,H\n'));
  assert.equal(noIsic.ok, false); assert.equal(!noIsic.ok && noIsic.problem, 'no-isic'); assert.deepEqual(!noIsic.ok && noIsic.headers, ['Activity', 'Water supply']);
  assert.equal((diagnoseEncore(parseCsv('ISIC code,Water supply\nn/a,H\n')) as any).problem, 'no-isic', 'ISIC header without codes');
  const noRatings = diagnoseEncore(parseCsv('ISIC code,Comment\n2011,text\n'));
  assert.equal((noRatings as any).problem, 'no-ratings'); assert.equal((noRatings as any).isicColumn, 'ISIC code');
  assert.equal((diagnoseEncore(parseCsv('ISIC code,Pressure,Rating\n2011,Water use,\n')) as any).problem, 'no-records');
  const ok = diagnoseEncore(parseCsv(fixture('dependencies-wide.csv')));
  assert.equal(ok.ok, true);
});

// ---------- ISIC, guidance, data files ----------
test('isic: 21 sections and 88 divisions with Korean titles; lookups and sector guidance', () => {
  assert.equal(ISIC.sections.length, 21); assert.equal(ISIC.divisions.length, 88);
  for (const d of ISIC.divisions) { assert.ok(ISIC.sections.some((s) => s.code === d.section)); assert.ok(d.nameKo.length > 1); }
  assert.equal(parseIsicCode('20.11'), '2011'); assert.equal(parseIsicCode('2'), null); assert.equal(parseIsicCode('abc'), null);
  assert.equal(isicLookup(ISIC, '2011')!.division.code, '20'); assert.equal(isicLookup(ISIC, '2011')!.section.code, 'C');
  assert.equal(isicLookup(ISIC, '04'), null);
  assert.deepEqual(guidanceFor(SG.guidance, '2011').map((g) => g.id), ['chemicals']);
  assert.deepEqual(guidanceFor(SG.guidance, '1410').map((g) => g.id), ['apparel']);
  assert.deepEqual(guidanceFor(SG.guidance, '62'), []);
});

test('data: every bundled nature dataset lists source URL, version, licence, attribution and access date; licences are redistributable', () => {
  const m = read('../data/nature/manifest.json');
  const allowed = /^(CC BY 4\.0|CC BY-SA 4\.0|Public [Dd]omain|Open Government Licence v3\.0|이용허락범위 제한 없음|Eurostat re-use policy)/;
  for (const d of m.datasets) {
    assert.match(d.url, /^https:\/\//, d.id); assert.ok(d.version && d.attribution && d.accessed, d.id);
    assert.match(d.licence, allowed, `${d.id}: ${d.licence}`);
  }
  assert.ok(!JSON.stringify(m).match(/gbAuthoritative|GADM 4|WDPA data|IBAT data/));
  const encore = read('../data/nature/checklist-encore-services.json');
  assert.equal(encore.licence, 'CC BY-SA 4.0'); assert.equal(encore.groups.flatMap((g: any) => g.services).length, 25);
  const tnfd = read('../data/nature/checklist-tnfd-pressures.json');
  assert.equal(tnfd.drivers.length, 5); assert.equal(tnfd.drivers.flatMap((d: any) => d.categories).length, 12);
});

test('data: nature files are within the size budget', () => {
  const r = checkSize();
  assert.ok(r.ok, r.lines.join('\n'));
});
