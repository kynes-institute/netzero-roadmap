import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeEmissions, buildLedger, formulaText, plainNumber, toCsv, csvText,
  canonicalJson, sha256Hex, computeFingerprint, buildVerificationPackage, verifyPackage, diffFactors,
} from '../src/core/index.ts';
import type { CalculationSpec, EmissionFactor } from '../src/core/index.ts';

const F = JSON.parse(readFileSync(new URL('../data/factors.kr.json', import.meta.url), 'utf8'));
const factors: EmissionFactor[] = F.profiles['kr-ets4-sar'].factors;
const ar5: EmissionFactor[] = F.profiles['kr-inventory-ar5'].factors;

const spec = (over: Partial<CalculationSpec> = {}): CalculationSpec => ({
  engineVersion: '0.4.0-dev', country: 'KR', profile: 'kr-ets4-sar', gwp: 'SAR',
  dataset: { id: F.dataset, version: F.version }, baseYear: 2025,
  inputs: [{ factorId: 'electricity', amount: 3200 }, { factorId: 'city-gas', amount: 210 }, { factorId: 'diesel-mobile', amount: 40 }],
  ...over,
});

test('ledger: one row per line with factor, source, version and formula', () => {
  const em = computeEmissions([{ factorId: 'electricity:elec-2023', amount: 120 }, { factorId: 'city-gas', amount: 210 }], factors);
  const rows = buildLedger(em.lines, factors, { profile: 'kr-ets4-sar', gwp: 'SAR' });
  assert.equal(rows.length, 2);
  const e = rows[0];
  assert.equal(e.factorValue, 0.4173);
  assert.equal(e.factorUnit, 'tCO2e/MWh');
  assert.equal(e.scope, 2);
  assert.equal(e.factorStatus, 'verified');
  assert.equal(e.sourceVersion, '2025-12-18');
  assert.ok(e.sourceUrl.startsWith('https://'));
  assert.equal(e.formula, '120 MWh × 0.4173 tCO2e/MWh = 50.076 tCO2e');
  assert.equal(rows[1].gwp, 'SAR');
  assert.equal(rows[1].tco2e, em.lines[1].tco2e);
});

test('ledger: formula text has no floating noise or locale separators', () => {
  assert.equal(plainNumber(210.00000000000003), '210');
  assert.equal(formulaText(3200, 'MWh', 0.4544, 1454.08), '3200 MWh × 0.4544 tCO2e/MWh = 1454.08 tCO2e');
  assert.throws(() => plainNumber(Number.NaN));
});

test('csv: quotes, BOM and CRLF', () => {
  assert.equal(toCsv([['a', 'b"c'], [1, null]]), '﻿"a","b""c"\r\n"1",""');
  // CSV injection: text that a spreadsheet would evaluate gets a leading apostrophe; numbers and numeric text do not.
  assert.equal(csvText('=HYPERLINK("http://x","y")'), `'=HYPERLINK("http://x","y")`);
  for (const t of ['+1+2', '-2+3', '@SUM(A1)', '\tx', '\rx']) assert.equal(csvText(t), `'${t}`);
  for (const t of ['-12.5', '+3', '1e-3', 'ACME', '(120 − 0) MWh', '—', '']) assert.equal(csvText(t), t);
  assert.equal(csvText(-12.5), '-12.5');
  assert.equal(toCsv([['=1+1', -2]]), '﻿"\'=1+1","-2"');
});

test('canonical JSON: key order does not matter, arrays keep order, undefined dropped', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: true, c: 'x' }], u: undefined }), '{"a":[2,{"c":"x","d":true}],"b":1}');
  assert.equal(canonicalJson({ a: 1, b: 2 }), canonicalJson({ b: 2, a: 1 }));
  assert.throws(() => canonicalJson({ a: Number.POSITIVE_INFINITY }));
  assert.equal(canonicalJson(-0), '0');
});

test('sha256: matches the standard test vector', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('fingerprint: same input gives the same hash', async () => {
  const a = await computeFingerprint(spec(), factors);
  const b = await computeFingerprint(spec(), factors);
  assert.equal(a.hex, b.hex);
  assert.match(a.hex, /^[0-9a-f]{64}$/);
  assert.equal(a.short, a.hex.slice(0, 12));
});

test('fingerprint: reordered inputs, reordered keys and zero lines give the same hash', async () => {
  const a = await computeFingerprint(spec(), factors);
  const reordered = spec({ inputs: [{ amount: 40, factorId: 'diesel-mobile' } as any, { factorId: 'city-gas', amount: 210 }, { factorId: 'gasoline-mobile', amount: 0 }, { factorId: 'electricity', amount: 3200 }] });
  const keys: CalculationSpec = JSON.parse(JSON.stringify({ inputs: reordered.inputs, baseYear: 2025, dataset: { version: F.version, id: F.dataset }, gwp: 'SAR', profile: 'kr-ets4-sar', country: 'KR', engineVersion: '0.4.0-dev' }));
  assert.equal((await computeFingerprint(reordered, factors)).hex, a.hex);
  assert.equal((await computeFingerprint(keys, [...factors].reverse())).hex, a.hex);
});

test('fingerprint: changed factor, input, profile or engine version gives a different hash', async () => {
  const a = (await computeFingerprint(spec(), factors)).hex;
  const changed = factors.map((f) => (f.id === 'electricity' ? { ...f, tco2ePerUnit: 0.4541 } : f));
  assert.notEqual((await computeFingerprint(spec(), changed)).hex, a);
  const newVersion = factors.map((f) => (f.id === 'electricity' ? { ...f, source: { ...f.source, version: '2026-11' } } : f));
  assert.notEqual((await computeFingerprint(spec(), newVersion)).hex, a);
  assert.notEqual((await computeFingerprint(spec({ inputs: [{ factorId: 'electricity', amount: 3201 }] }), factors)).hex, a);
  assert.notEqual((await computeFingerprint(spec({ engineVersion: '0.4.1' }), factors)).hex, a);
  // A factor that is not used does not affect the hash.
  const unused = factors.map((f) => (f.id === 'kerosene-stationary' ? { ...f, tco2ePerUnit: 9 } : f));
  assert.equal((await computeFingerprint(spec(), unused)).hex, a);
});

test('verification package: round trip reproduces results and fingerprint', async () => {
  const pkg = await buildVerificationPackage({ spec: spec(), factors, createdAt: '2026-11-30T00:00:00.000Z', app: { name: 'test', version: '0.4.0-dev', url: 'https://example.org' } });
  assert.equal(pkg.factors.length, 3);
  assert.equal(pkg.ledger.length, 3);
  assert.equal(pkg.results.total, computeEmissions(spec().inputs, factors).total);
  const json = JSON.parse(JSON.stringify(pkg));
  const r = await verifyPackage(json, { factors, engineVersion: '0.4.0-dev', dataset: spec().dataset });
  assert.equal(r.ok, true);
  assert.equal(r.resultsReproduced, true);
  assert.equal(r.fingerprintIntact, true);
  assert.equal(r.current?.resultsMatch, true);
  assert.equal(r.current?.fingerprintMatch, true);
  assert.deepEqual(r.factorDiffs, []);
});

test('verification package: tampered results or a changed dataset are detected', async () => {
  const pkg = await buildVerificationPackage({ spec: spec(), factors, createdAt: 'x', app: { name: 't', version: '0', url: '' } });
  const tampered = JSON.parse(JSON.stringify(pkg));
  tampered.results.total += 1;
  const t = await verifyPackage(tampered);
  assert.equal(t.resultsReproduced, false);
  assert.equal(t.ok, false);
  const forged = JSON.parse(JSON.stringify(pkg));
  forged.factors[0].tco2ePerUnit *= 2;
  assert.equal((await verifyPackage(forged)).fingerprintIntact, false);
  const r = await verifyPackage(pkg, { factors: ar5, engineVersion: '0.4.0-dev', dataset: spec().dataset });
  assert.equal(r.resultsReproduced, true);
  assert.equal(r.current?.resultsMatch, false);
  assert.equal(r.current?.fingerprintMatch, false);
  assert.ok(r.factorDiffs.some((d) => d.factorId === 'electricity' && d.kind === 'value' && d.before === '0.4544' && d.after === '0.4541'));
  assert.equal((await verifyPackage({ schema: 'other' })).errors[0], 'schema');
});

test('factor diff: missing factor is listed', () => {
  const d = diffFactors(factors.filter((f) => f.id === 'city-gas'), []);
  assert.deepEqual(d.map((x) => x.kind), ['missing']);
});
