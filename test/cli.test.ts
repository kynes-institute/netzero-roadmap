import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calc, verify } from '../cli/netzero-roadmap.ts';
import { buildVerificationPackage, computeEmissions } from '../src/core/index.ts';

const cli = fileURLToPath(new URL('../cli/netzero-roadmap.ts', import.meta.url));
const example = fileURLToPath(new URL('../examples/calc-input.kr.json', import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('cli calc: results, ledger and fingerprint as JSON; identical on repeat runs', () => {
  const a = execFileSync(process.execPath, [cli, 'calc', example], { encoding: 'utf8' });
  const b = execFileSync(process.execPath, [cli, 'calc', example], { encoding: 'utf8' });
  assert.equal(a, b);
  const out = JSON.parse(a);
  assert.equal(out.schema, 'kynes-netzero-calc/1');
  assert.equal(out.results.scope2LocationBased, 1454.08);
  assert.equal(out.ledger.length, 4);
  assert.equal(out.ledger.find((r: any) => r.factorId === 'electricity').formula, '3200 MWh × 0.4544 tCO2e/MWh = 1454.08 tCO2e');
  assert.match(out.fingerprint.hex, /^[0-9a-f]{64}$/);
  assert.ok(out.factorsUsed.every((f: any) => f.source.url.startsWith('https://')));
});

test('cli calc: input order does not change the fingerprint; default profile is used', async () => {
  const input = JSON.parse(readFileSync(example, 'utf8'));
  const a = await calc(input);
  const b = await calc({ ...input, profile: undefined, activity: [...input.activity].reverse() });
  assert.equal(a.fingerprint.hex, b.fingerprint.hex);
  const uk = await calc({ country: 'UK', baseYear: 2024, activity: [{ factorId: 'electricity', amount: 850 }] });
  assert.equal(uk.calculation.profile, 'uk-desnz-2026');
});

test('cli calc: errors for unknown country, profile or factor', async () => {
  await assert.rejects(calc({ country: 'XX', baseYear: 2025, activity: [] }), /Unknown country/);
  await assert.rejects(calc({ country: 'KR', profile: 'nope', baseYear: 2025, activity: [] }), /Unknown profile/);
  await assert.rejects(calc({ country: 'KR', baseYear: 2025, activity: [{ factorId: 'nope', amount: 1 }] }), /Unknown emission factor/);
  const r = run('calc');
  assert.equal(r.status, 2);
  assert.match(r.stdout, /Usage/);
});

test('cli verify: a package made by the engine verifies; exit code 1 when tampered', async () => {
  const out = await calc(JSON.parse(readFileSync(example, 'utf8')));
  const f = JSON.parse(readFileSync(new URL('../data/factors.kr.json', import.meta.url), 'utf8')).profiles['kr-ets4-sar'].factors;
  const pkg = await buildVerificationPackage({ spec: out.calculation, factors: f, createdAt: '2026-11-30T00:00:00Z', app: { name: 't', version: out.calculation.engineVersion, url: '' } });
  assert.equal(pkg.fingerprint.hex, out.fingerprint.hex);
  assert.equal((await verify(pkg)).ok, true);
  const dir = mkdtempSync(join(tmpdir(), 'nzr-'));
  writeFileSync(join(dir, 'ok.json'), JSON.stringify(pkg));
  assert.equal(run('verify', join(dir, 'ok.json')).status, 0);
  pkg.results.total = computeEmissions(out.calculation.inputs, f).total + 1;
  writeFileSync(join(dir, 'bad.json'), JSON.stringify(pkg));
  assert.equal(run('verify', join(dir, 'bad.json')).status, 1);
});

test('cli calc: instrument register gives a market-based Scope 2 and energy in MWh; empty register keeps the code', async () => {
  const input = JSON.parse(readFileSync(example, 'utf8'));
  const a = await calc(input);
  assert.equal(a.results.scope2MarketBased, a.results.scope2LocationBased);
  assert.equal(a.energyMWh.fuels.total, 2638.056); // (210 000 Nm3 × 38.5 + 40 000 L × 35.3) MJ ÷ 3600
  const b = await calc({ ...input, instruments: [{ type: 'rec', mwh: 1000, vintage: 2025, ref: 'REC-1', qualityConfirmed: true }] });
  assert.equal(b.results.scope2MarketBased, 999.68);
  assert.notEqual(b.fingerprint.hex, a.fingerprint.hex);
  assert.equal((await calc({ ...input, instruments: [] })).fingerprint.hex, a.fingerprint.hex);
  await assert.rejects(calc({ ...input, instruments: [{ type: 'offset', mwh: 1 } as any] }), /Unknown instrument type/);
});

test('cli calc: Scope 3 input gives per-category results, a proxy warning and a different fingerprint; the Scope 1·2 results are unchanged', async () => {
  const base = await calc(JSON.parse(readFileSync(example, 'utf8')));
  const s3in = JSON.parse(readFileSync(fileURLToPath(new URL('../examples/calc-input.kr.scope3.json', import.meta.url)), 'utf8'));
  const out = await calc(s3in);
  assert.equal(out.scope3!.total, 1.801);
  assert.deepEqual(out.scope3!.lines.map((l) => l.formula), ['12000 tkm × 0.00010356 tCO2e/tkm = 1.243 tCO2e', '10 room-night × 0.0558 tCO2e/room-night = 0.558 tCO2e']);
  assert.deepEqual(out.results, base.results);
  assert.notEqual(out.fingerprint.hex, base.fingerprint.hex);
  assert.ok(out.warnings.some((w) => w.includes('uk-freight-hgv-avg')));
  assert.equal((await calc({ ...s3in, scope3: { screening: [], activities: [], spend: [] } })).fingerprint.hex, base.fingerprint.hex);
  await assert.rejects(calc({ ...s3in, scope3: { activities: [{ category: 7, factorId: 'uk-freight-hgv-avg', amount: 1 }] } }), /not for category 7/);
});

test('cli verify: a package with Scope 3 verifies against the current data', async () => {
  const s3in = JSON.parse(readFileSync(fileURLToPath(new URL('../examples/calc-input.kr.scope3.json', import.meta.url)), 'utf8'));
  const out = await calc(s3in);
  const { buildScope3Factors } = await import('../src/core/index.ts');
  const kr = JSON.parse(readFileSync(fileURLToPath(new URL('../data/factors.kr.json', import.meta.url)), 'utf8')).profiles['kr-ets4-sar'];
  const s3f = buildScope3Factors(JSON.parse(readFileSync(fileURLToPath(new URL('../data/scope3.json', import.meta.url)), 'utf8')), 'KR', kr.factors, kr.gwp);
  const pkg = await buildVerificationPackage({ spec: out.calculation, factors: kr.factors, scope3Factors: s3f, createdAt: 'x', app: { name: 't', version: '0', url: '' } });
  assert.equal(pkg.fingerprint.hex, out.fingerprint.hex);
  const r = await verify(JSON.parse(JSON.stringify(pkg)));
  assert.equal(r.ok, true);
  assert.equal(r.current!.resultsMatch, true);
});
