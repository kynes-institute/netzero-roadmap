import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeTarget, buildMilestonePathway, estimateFromEnergy } from '../src/core/index.ts';
import type { EmissionFactor, TargetRule } from '../src/core/index.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const factors: EmissionFactor[] = read('../data/factors.kr.json').profiles['kr-ets4-sar'].factors;
const rules: TargetRule[] = read('../data/target-rules.json');

test('net-zero 2050 rule: 90% from any supported base year', () => {
  const nz = rules.find((r) => r.id === 'sbti-sme-net-zero-2050')!;
  const t = computeTarget(nz, 2025, 2000);
  assert.equal(t.targetYear, 2050);
  assert.equal(t.targetEmissions, 200);
});

test('milestone pathway: piecewise target through 2030 and 2050', () => {
  const p = buildMilestonePathway(2025, 1000, [{ year: 2030, emissions: 580 }, { year: 2050, emissions: 100 }], []);
  assert.equal(p.points.length, 26);
  assert.equal(p.points.find((x) => x.year === 2030)!.targetPath, 580);
  assert.equal(p.points.find((x) => x.year === 2040)!.targetPath, 340);
  assert.equal(p.points.at(-1)!.targetPath, 100);
  assert.equal(p.gapT, 900);
});

test('milestone pathway rejects bad inputs', () => {
  assert.throws(() => buildMilestonePathway(2025, 1000, [], []));
  assert.throws(() => buildMilestonePathway(2025, 1000, [{ year: 2025, emissions: 1 }], []));
});

test('energy estimate: electricity saving with user price', () => {
  const e = estimateFromEnergy([{ factorId: 'electricity', delta: -380 }], factors, { electricity: 170_000 });
  assert.equal(e.reductionT, 172.672);
  assert.equal(e.annualSavingKrw, 64_600_000);
  assert.deepEqual(e.missingPrices, []);
});

test('energy estimate: fuel switch nets out added electricity; missing price → null saving', () => {
  const e = estimateFromEnergy([{ factorId: 'city-gas', delta: -100 }, { factorId: 'electricity', delta: 300 }], factors, { electricity: 170_000 });
  const expected = 100 * factors.find((f) => f.id === 'city-gas')!.tco2ePerUnit - 300 * 0.4544;
  assert.ok(Math.abs(e.reductionT - expected) < 0.001);
  assert.equal(e.annualSavingKrw, null);
  assert.deepEqual(e.missingPrices, ['city-gas']);
});

test('data: rules, programs and templates are well-formed and cited', () => {
  for (const r of rules) {
    assert.ok(r.source.url.startsWith('https://'), r.id);
    for (const v of Object.values(r.reductionPctByBaseYear)) assert.ok(v > 0 && v <= 100);
  }
  const programs = read('../data/programs.kr.json') as { id: string; url: string; checked: string }[];
  assert.equal(new Set(programs.map((p) => p.id)).size, programs.length);
  for (const p of programs) {
    assert.ok(p.url.startsWith('https://'), p.id);
    assert.match(p.checked, /^\d{4}-\d{2}-\d{2}$/);
  }
  const tpl = read('../data/measures.kr.json').templates as { id: string; affects: string[] }[];
  assert.equal(new Set(tpl.map((t) => t.id)).size, tpl.length);
  const known = new Set(factors.map((f) => f.id).concat(['refrigerant']));
  for (const t of tpl) for (const a of t.affects) assert.ok(known.has(a), `${t.id} → ${a}`);
});
