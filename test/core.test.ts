import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeEmissions, computeTarget, buildPathway, buildMilestonePathway, firstMeasureYear, invalidMeasureStartYears, checkMeasureStartYears, clampMeasureStartYears, simplePayback, cashflow, cashflowStartYear, breakEvenYear } from '../src/core/index.ts';
import type { EmissionFactor, Measure, TargetRule } from '../src/core/index.ts';

const F = JSON.parse(readFileSync(new URL('../data/factors.kr.json', import.meta.url), 'utf8'));
const factors: EmissionFactor[] = F.profiles['kr-ets4-sar'].factors;
const rules: TargetRule[] = JSON.parse(readFileSync(new URL('../data/target-rules.json', import.meta.url), 'utf8'));
const sbti = rules.find((r) => r.id === 'sbti-sme-near-term-v1')!; // legacy Corporate Manual v2.1 option

test('emissions: electricity uses the ETS-4 fixed factor', () => {
  const r = computeEmissions([{ factorId: 'electricity', amount: 1000 }], factors);
  assert.equal(r.scope2, 454.4);
  assert.equal(r.scope1, 0);
  assert.equal(r.total, 454.4);
});

test('emissions: scope split, zero lines skipped, partial factors warned', () => {
  const r = computeEmissions([
    { factorId: 'electricity', amount: 3200 },
    { factorId: 'city-gas', amount: 210 },
    { factorId: 'diesel-mobile', amount: 40 },
    { factorId: 'gasoline-mobile', amount: 0 },
  ], factors);
  assert.equal(r.lines.length, 3);
  assert.equal(r.scope2, 1454.08);
  // 210 천Nm3 × 2.161852 = 453.989; 40 kL × 2.661299 = 106.452 (each line rounded to 3 decimals, then summed).
  assert.deepEqual(r.lines.map((l) => l.tco2e), [1454.08, 453.989, 106.452]);
  assert.equal(r.scope1, 560.441);
  assert.equal(r.total, 2014.521);
  assert.deepEqual(r.warnings, ['diesel-mobile']);
});

test('emissions: unknown factor and negative amount throw', () => {
  assert.throws(() => computeEmissions([{ factorId: 'nope', amount: 1 }], factors));
  assert.throws(() => computeEmissions([{ factorId: 'electricity', amount: -1 }], factors));
});

test('target: SBTi SME options by base year', () => {
  assert.equal(computeTarget(sbti, 2018, 1000).targetEmissions, 500);
  assert.equal(computeTarget(sbti, 2019, 1000).reductionPct, 46);
  const t = computeTarget(sbti, 2020, 2000);
  assert.equal(t.targetEmissions, 1160);
  assert.equal(t.confirmed, true);
  assert.equal(computeTarget(sbti, 2025, 2000).confirmed, false);
  assert.throws(() => computeTarget(sbti, 2017, 1000));
});

const measures: Measure[] = [
  { id: 'a', name: 'A', startYear: 2026, reductionT: 200, capex: 100_000_000, annualSaving: 50_000_000, origin: 'user' },
  { id: 'b', name: 'B', startYear: 2028, reductionT: 300, capex: 400_000_000, annualSaving: 80_000_000, origin: 'user' },
];

test('pathway: linear target path, measures from start year, gap', () => {
  const t = computeTarget(sbti, 2025, 2000);
  const p = buildPathway(t, measures);
  assert.equal(p.points.length, 6);
  assert.equal(p.points[0].plannedPath, 2000);
  assert.equal(p.points[1].plannedPath, 1800);
  assert.equal(p.points[3].plannedPath, 1500);
  assert.equal(p.points[5].targetPath, 1160);
  assert.equal(p.gapT, 340);
  assert.equal(p.totalMeasureReductionT, 500);
});

test('pathway: growth raises the planned path', () => {
  const t = computeTarget(sbti, 2025, 1000);
  const p = buildPathway(t, [], 10);
  assert.equal(p.points[1].plannedPath, 1100);
});

test('finance: payback with and without subsidy; no saving → null', () => {
  assert.equal(simplePayback(100, 50), 2);
  assert.equal(simplePayback(100, 50, 50), 1);
  assert.equal(simplePayback(100, 0), null);
  assert.throws(() => simplePayback(100, 50, 120), /between 0 and 100/);
  assert.throws(() => simplePayback(100, 50, -5), /between 0 and 100/);
  assert.throws(() => cashflow(measures, 2026, 2030, 101), /between 0 and 100/);
});

test('measures: start year must be after the base year; pathway rejects earlier starts; clamp moves them to base year + 1', () => {
  assert.equal(firstMeasureYear(2025), 2026);
  const ms: Measure[] = [
    { id: 'a', name: 'A', startYear: 2025, reductionT: 1, capex: 0, annualSaving: 0, origin: 'user' },
    { id: 'b', name: 'B', startYear: 2026, reductionT: 1, capex: 0, annualSaving: 0, origin: 'user' },
    { id: 'c', name: 'C', startYear: 2020.5, reductionT: 1, capex: 0, annualSaving: 0, origin: 'user' },
  ];
  assert.deepEqual(invalidMeasureStartYears(2025, ms).map((m) => m.id), ['a', 'c']);
  assert.throws(() => checkMeasureStartYears(2025, ms), /must be 2026 or later \(after the base year 2025\): A \(2025\), C \(2020\.5\)/);
  assert.doesNotThrow(() => checkMeasureStartYears(2025, [ms[1]]));
  assert.throws(() => buildMilestonePathway(2025, 1000, [{ year: 2030, emissions: 580 }], ms), /must be 2026 or later/);
  const { measures: fixed, adjusted } = clampMeasureStartYears(2025, ms);
  assert.deepEqual(fixed.map((m) => m.startYear), [2026, 2026, 2026]);
  assert.deepEqual(adjusted.map((m) => m.id), ['a', 'c']);
  assert.equal(ms[0].startYear, 2025, 'input is not mutated');
  const same = clampMeasureStartYears(2025, [ms[1]]);
  assert.equal(same.adjusted.length, 0);
  assert.equal(buildMilestonePathway(2025, 1000, [{ year: 2030, emissions: 580 }], fixed).totalMeasureReductionT, 3);
});

test('finance: a measure started in or before the base year keeps its investment in the cash flow', () => {
  const early: Measure[] = [{ id: 'e', name: 'early', startYear: 2025, reductionT: 10, capex: 100, annualSaving: 40, origin: 'user' }];
  assert.equal(cashflowStartYear(2025, early), 2025);
  assert.equal(cashflowStartYear(2025, []), 2026);
  assert.equal(cashflowStartYear(2025, [{ startYear: 2028 }]), 2026);
  const cf = cashflow(early, cashflowStartYear(2025, early), 2030);
  assert.deepEqual(cf.map((p) => p.cumulative), [-100, -60, -20, 20, 60, 100]);
  assert.equal(breakEvenYear(cf), 2028);
  // Starting the table after the base year would drop the investment and show no break-even at all.
  assert.equal(breakEvenYear(cashflow(early, 2026, 2030)), null);
});

test('finance: cumulative cash flow and break-even year', () => {
  const cf = cashflow(measures, 2026, 2032, 50);
  assert.equal(cf[0].investment, 50_000_000);
  assert.equal(cf[0].saving, 0);
  assert.equal(cf[1].saving, 50_000_000);
  assert.equal(cf[2].investment, 200_000_000);
  assert.equal(cf[3].saving, 130_000_000);
  assert.equal(breakEvenYear(cf), 2030);
});
