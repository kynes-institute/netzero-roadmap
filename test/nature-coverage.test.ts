/**
 * Protected-area coverage for the UK (England, Natural England), the US (PAD-US GAP 1–2) and Japan (A10 2015,
 * Okayama excluded): ring encoding, coverage gaps, known points inside and outside, build helpers and licences.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { encodeRingDelta, decodeRingDelta, decodeProtectedDataset, coverageOf, locateSite, pointInRings, ringAreaKm2 } from '../src/core/index.ts';
import type { NatureCountryGeo, AqueductData, ProtectedDataset } from '../src/core/index.ts';
import { compactKeep } from '../scripts/nature/common.ts';
import { readShpPolygons, readDbf } from '../scripts/nature/shapefile.ts';
import { checkLicencePage, PREF_JA, EXCLUDED_PREF } from '../scripts/nature/build-jp-a10.ts';
import { toleranceFor, TOLERANCE_TIERS, MIN_ACRES } from '../scripts/nature/build-us-padus.ts';
import { stripHtml, isoDate } from '../scripts/nature/arcgis.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const MANIFEST = read('../data/nature/manifest.json');
const AQ: AqueductData = read('../data/nature/aqueduct-bws.json');
const raw = (id: string) => read(`../data/nature/protected/${id}.json`);
const geoOf = (cc: 'UK' | 'US' | 'JP'): NatureCountryGeo => ({ ...read(`../data/nature/${MANIFEST.countries[cc].geo}`), protected: MANIFEST.countries[cc].protected.map((f: string) => decodeProtectedDataset(read(`../data/nature/${f}`))) });
const UK = geoOf('UK'), US = geoOf('US'), JP = geoOf('JP');

const locate = (geo: NatureCountryGeo, country: string, lat: number, lon: number, adm1Iso?: string) => locateSite({ id: 's', name: 's', country, lat, lon, adm1Iso }, geo, AQ);
const hitsOf = (r: ReturnType<typeof locate>) => r.protectedScreened.flatMap((d) => d.hits);
const inside = (r: ReturnType<typeof locate>, re: RegExp) => hitsOf(r).some((h) => h.proximity === 'inside' && re.test(h.name));

// ---------- codec ----------
test('codec: delta encoding round-trips at the stored precision; plain files pass through; unknown encodings fail', () => {
  const ring = [-110.8281, 44.4605, -110.8, 44.47, -110.79, 44.4512, -110.8281, 44.4605];
  const enc = encodeRingDelta(ring, 4);
  assert.deepEqual(enc.slice(0, 4), [-1108281, 444605, 281, 95]);
  assert.ok(enc.every(Number.isInteger));
  assert.deepEqual(decodeRingDelta(enc, 4), ring);
  const plain = { id: 'p', title: 't', coverage: 'c', provenance: {} as any, areas: [{ id: 'a', name: 'a', designation: 'd', bbox: [0, 0, 1, 1] as [number, number, number, number], rings: [[0, 0, 1, 0, 1, 1]] }] };
  assert.equal(decodeProtectedDataset(plain), plain);
  const encoded = { ...plain, encoding: 'delta-e4', areas: [{ ...plain.areas[0], rings: [encodeRingDelta([0, 0, 1, 0, 1, 1], 4)] }] };
  const dec = decodeProtectedDataset(encoded);
  assert.deepEqual(dec.areas[0].rings[0], [0, 0, 1, 0, 1, 1]);
  assert.equal('encoding' in dec, false);
  assert.throws(() => decodeProtectedDataset({ ...plain, encoding: 'gzip' } as any), /unknown ring encoding/);
});

// ---------- coverage ----------
test('coverage: datasets without gaps cover everything; listed units are gaps; unknown province with gaps is "unknown"', () => {
  const gaps = [{ iso: 'GB-SCT', name: 'Scotland', reason: 'r' }];
  assert.deepEqual(coverageOf({}, undefined), { status: 'full' });
  assert.deepEqual(coverageOf({ coverageGaps: gaps }, 'GB-ENG'), { status: 'full' });
  assert.equal(coverageOf({ coverageGaps: gaps }, 'GB-SCT').status, 'gap');
  assert.equal(coverageOf({ coverageGaps: gaps }, 'GB-SCT').gap?.name, 'Scotland');
  assert.equal(coverageOf({ coverageGaps: gaps }, undefined).status, 'unknown');
});

// ---------- known points ----------
test('UK: Lake District and Peak District points are inside the national parks and designated sites; England city site is not inside', () => {
  const scafell = locate(UK, 'UK', 54.4542, -3.2115); // Scafell Pike summit
  assert.equal(scafell.adm1?.iso, 'GB-ENG');
  assert.equal(scafell.protectedScreened[0].coverage, 'full');
  assert.ok(inside(scafell, /^LAKE DISTRICT$/i), 'Lake District National Park');
  assert.ok(inside(scafell, /Scafell Pikes/), 'Scafell Pikes SSSI');
  const kinder = locate(UK, 'UK', 53.385, -1.873); // Kinder Scout plateau
  assert.ok(inside(kinder, /^PEAK DISTRICT$/i), 'Peak District National Park');
  assert.ok(hitsOf(kinder).some((h) => h.proximity === 'inside' && h.designationEn === 'Special Protection Area'));
  const brum = locate(UK, 'UK', 52.4797, -1.9026); // Birmingham city centre
  assert.equal(hitsOf(brum).filter((h) => h.proximity === 'inside').length, 0);
});

test('UK: Scotland, Wales and Northern Ireland are reported as not screened (coverage gap), without a nearest English site', () => {
  for (const [lat, lon, iso] of [[55.9533, -3.1883, 'GB-SCT'], [51.4816, -3.1791, 'GB-WLS'], [54.5973, -5.9301, 'GB-NIR']] as const) {
    const r = locate(UK, 'UK', lat, lon);
    assert.equal(r.adm1?.iso, iso);
    assert.equal(r.protectedScreened[0].coverage, 'gap', iso);
    assert.equal(r.protectedScreened[0].nearest, null);
  }
});

test('US: Yellowstone (Old Faithful) and Everglades are inside the national parks; Chicago Loop is outside every bundled area', () => {
  const of = locate(US, 'US', 44.4605, -110.8281);
  assert.equal(of.adm1?.iso, 'US-WY');
  assert.ok(inside(of, /^Yellowstone National Park$/));
  const ev = locate(US, 'US', 25.1415, -80.9241);
  assert.ok(inside(ev, /^Everglades National Park$/));
  const chi = locate(US, 'US', 41.8786, -87.6251);
  assert.equal(hitsOf(chi).length, 0);
  assert.ok(chi.protectedScreened[0].nearest && chi.protectedScreened[0].nearest.distanceKm > 5);
});

test('JP: Lake Ashi (Hakone) and the Mt Fuji summit are inside natural park areas of 富士箱根伊豆国立公園; Tokyo Station is not', () => {
  const ashi = locate(JP, 'JP', 35.205, 139.005);
  assert.ok(inside(ashi, /^自然公園地域（神奈川県）$/));
  assert.equal(ashi.protectedScreened[0].coverage, 'unknown', 'no prefecture geometry: Okayama exclusion cannot be ruled out from coordinates');
  const fuji = locate(JP, 'JP', 35.3606, 138.7274, 'JP-22');
  assert.equal(fuji.protectedScreened[0].coverage, 'full');
  assert.ok(inside(fuji, /^特別保護地区（静岡県）$/), 'summit lies in the special protection zone');
  const tokyo = locate(JP, 'JP', 35.6812, 139.7671, 'JP-13');
  assert.equal(hitsOf(tokyo).length, 0);
});

test('JP: Okayama is excluded from the bundle and a site in Okayama is reported as not screened', () => {
  const d = raw('jp-a10');
  assert.equal(d.areas.filter((a: any) => a.prefecture === `JP-${EXCLUDED_PREF}` || a.id.startsWith(`JP-A10-${EXCLUDED_PREF}-`)).length, 0);
  assert.deepEqual(d.coverageGaps.map((g: any) => g.iso), ['JP-33']);
  assert.equal(PREF_JA[+EXCLUDED_PREF - 1], '岡山県');
  assert.equal(new Set(d.areas.map((a: any) => a.prefecture)).size, 46);
  const r = locate(JP, 'JP', 34.6551, 133.9195, 'JP-33');
  assert.equal(r.protectedScreened[0].coverage, 'gap');
  assert.match(d.coverage, /2015년도판/);
  assert.match(d.coverageEn, /2015 edition/);
});

// ---------- data files ----------
test('data: GB, US and JP protected-area files carry provenance, licence, selection rule and are listed per country', () => {
  assert.deepEqual(MANIFEST.countries.UK.protected, ['protected/gb-ne.json']);
  assert.deepEqual(MANIFEST.countries.US.protected, ['protected/us-padus.json']);
  assert.deepEqual(MANIFEST.countries.JP.protected, ['protected/jp-a10.json']);
  const gb = raw('gb-ne'), us = raw('us-padus'), jp = raw('jp-a10');
  for (const d of [gb, us, jp]) {
    for (const k of ['source', 'url', 'version', 'licence', 'attribution', 'accessed', 'simplification']) assert.ok(d.provenance[k], `${d.id} ${k}`);
    assert.equal(d.encoding, 'delta-e4');
    assert.ok(d.areas.length > 0);
    assert.ok(MANIFEST.datasets.some((x: any) => x.id === d.id && x.licence === d.provenance.licence));
  }
  assert.match(gb.provenance.attribution, /© Natural England copyright\. Contains Ordnance Survey data © Crown copyright and database right/);
  assert.ok(gb.layers.every((l: any) => /Open Government Licence/.test(l.licence)));
  assert.deepEqual(gb.coverageGaps.map((g: any) => g.iso).sort(), ['GB-NIR', 'GB-SCT', 'GB-WLS']);
  assert.deepEqual(new Set(gb.areas.map((a: any) => a.id.split('-')[1])), new Set(['SSSI', 'NNR', 'SAC', 'SPA', 'NP', 'AONB']));
  assert.equal(us.selection.rule, `GAP_Sts IN ('1','2') AND GIS_Acres >= ${MIN_ACRES}`);
  assert.ok(us.areas.every((a: any) => /\(GAP [12](·2)?\)$/.test(a.designationEn)), 'only GAP 1–2 areas');
  assert.match(us.provenance.licence, /Public domain/);
  assert.match(jp.provenance.licence, /CC BY 4\.0/);
  assert.match(jp.provenance.attribution, /国土数値情報（自然公園地域データ）/);
});

// ---------- build helpers ----------
test('build: compactKeep keeps a small site that collapses at the coarse tolerance; degenerate rings are dropped', () => {
  // A 60 m × 40 m rectangle collapses to two vertices at a 100 m tolerance.
  const small = [0, 51, 0.00086, 51, 0.00086, 51.00036, 0, 51.00036];
  const r = compactKeep([small, [0, 0, 0, 0, 0, 0]], 100, 5);
  assert.equal(r.rings.length, 1);
  assert.equal(r.refined, 1);
  assert.equal(r.dropped, 1);
  assert.ok(Math.abs(ringAreaKm2(r.rings[0])) > 0);
});

test('build: PAD-US tolerance tiers by unit size', () => {
  assert.deepEqual(TOLERANCE_TIERS, [[1000, 200], [Infinity, 400]]);
  assert.equal(toleranceFor(10), 200);
  assert.equal(toleranceFor(999.9), 200);
  assert.equal(toleranceFor(1000), 400);
});

test('build: A10 licence check accepts the 2015 statement and rejects a page without the Okayama restriction', () => {
  const ok = '<td>このデータの使用許諾条件</td><td>オープンデータ（CC_BY_4.0（一部制限））<br>【重要：データ利用時の注意事項】 <span>岡山県のみ非商用</span></td>';
  assert.match(checkLicencePage(ok), /岡山県のみ非商用/);
  assert.throws(() => checkLicencePage('<td>非商用</td>'), /licence must be re-checked/);
});

test('build: ArcGIS helpers strip HTML licence text and format dates', () => {
  assert.equal(stripHtml("<p>Use is subject to the <a href='x'>Open Government Licence</a>&nbsp;v3 &amp; terms</p>"), 'Use is subject to the Open Government Licence v3 & terms');
  assert.equal(isoDate(1749568875089), '2025-06-10');
});

test('build: shapefile reader reads polygon parts and dBASE rows (Shift_JIS)', () => {
  // One polygon record with two parts (outer square and a hole), closing vertices repeated as in the format.
  const parts = [[0, 0, 0, 10, 10, 10, 10, 0, 0, 0], [3, 3, 7, 3, 7, 7, 3, 7, 3, 3]];
  const nPts = parts.reduce((a, p) => a + p.length / 2, 0);
  const content = 44 + 4 * parts.length + 16 * nPts;
  const buf = new ArrayBuffer(100 + 8 + content); const dv = new DataView(buf);
  dv.setInt32(0, 9994, false); dv.setInt32(24, (100 + 8 + content) / 2, false); dv.setInt32(28, 1000, true); dv.setInt32(32, 5, true);
  dv.setInt32(100, 1, false); dv.setInt32(104, content / 2, false);
  const c = 108; dv.setInt32(c, 5, true); dv.setInt32(c + 36, parts.length, true); dv.setInt32(c + 40, nPts, true);
  dv.setInt32(c + 44, 0, true); dv.setInt32(c + 48, parts[0].length / 2, true);
  let k = c + 44 + 4 * parts.length;
  for (const p of parts) for (let i = 0; i < p.length; i++, k += 8) dv.setFloat64(k, p[i], true);
  const polys = readShpPolygons(new Uint8Array(buf));
  assert.equal(polys.length, 1);
  assert.deepEqual(polys[0][0], [0, 0, 0, 10, 10, 10, 10, 0]);
  assert.equal(pointInRings(5, 5, polys[0]), false);
  assert.equal(pointInRings(1, 1, polys[0]), true);
  assert.throws(() => readShpPolygons(new Uint8Array(100)), /not a shapefile/);
  // dBASE: two fields (LAYER_NO numeric 5, NAME character 8), two records, the second deleted.
  const name = Uint8Array.from([0x93, 0x8c, 0x8b, 0x9e]); // 東京 in Shift_JIS
  const hdr = 32 + 32 * 2 + 1, rec = 1 + 5 + 8; const d = new Uint8Array(hdr + rec * 2 + 1); const dd = new DataView(d.buffer);
  d[0] = 3; dd.setUint32(4, 2, true); dd.setUint16(8, hdr, true); dd.setUint16(10, rec, true);
  const field = (o: number, n: string, t: string, len: number) => { for (let i = 0; i < n.length; i++) d[o + i] = n.charCodeAt(i); d[o + 11] = t.charCodeAt(0); d[o + 16] = len; };
  field(32, 'LAYER_NO', 'N', 5); field(64, 'NAME', 'C', 8); d[96] = 0x0d;
  const put = (o: number, del: boolean, layer: string) => { d[o] = del ? 0x2a : 0x20; d.set(new TextEncoder().encode(layer.padStart(5)), o + 1); d.set(name, o + 6); d.fill(0x20, o + 10, o + 14); };
  put(hdr, false, '11'); put(hdr + rec, true, '12');
  const rows = readDbf(d, 'shift_jis');
  assert.deepEqual(rows[0], { LAYER_NO: '11', NAME: '東京' });
  assert.equal(rows[1]._deleted, '1');
});
