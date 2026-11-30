import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeEmissions, computeTarget, targetYearsFor, computeMarketBased, normaliseInstruments, energyBreakdown, mwhPerFactorUnit, joulesPer,
  computeFingerprint, buildVerificationPackage, verifyPackage, buildFacts, fillQuestionnaire,
} from '../src/core/index.ts';
import type { CalculationSpec, EmissionFactor, EnergyContentData, Instrument, QuestionnaireDef, TargetRule } from '../src/core/index.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const F = read('../data/factors.kr.json');
const kr: EmissionFactor[] = F.profiles['kr-ets4-sar'].factors;
const us: EmissionFactor[] = read('../data/factors.us.json').profiles['us-epa-hub-2025'].factors;
const uk: EmissionFactor[] = read('../data/factors.uk.json').profiles['uk-desnz-2026'].factors;
const E: EnergyContentData = read('../data/energy-content.json');
const rules: TargetRule[] = read('../data/target-rules.json');
const vsme: QuestionnaireDef = read('../data/questionnaires/vsme-b3.json');
const fv = (id: string) => kr.find((f) => f.id === id)!.tco2ePerUnit;

// ---------- target table ----------
test('target: v4.1 table gives target years 2030–2037 and the Table 1 minimum for each', () => {
  const v41 = rules.find((r) => r.id === 'sbti-sme-near-term-v4.1')!;
  assert.deepEqual(targetYearsFor(v41, 2025), [2030, 2031, 2032, 2033, 2034, 2035, 2036, 2037]);
  assert.equal(computeTarget(v41, 2025, 2039.5).targetEmissions, 1611.205);
  assert.equal(computeTarget(v41, 2025, 1000, 2035).reductionPct, 42);
  assert.equal(computeTarget(v41, 2015, 1000, 2037).reductionPct, 92.4);
  assert.throws(() => computeTarget(v41, 2025, 1000, 2040), /target year 2040/);
  assert.throws(() => computeTarget(v41, 2014, 1000), /base year 2014/);
  const legacy = rules.find((r) => r.id === 'sbti-sme-near-term-v1')!;
  assert.deepEqual(targetYearsFor(legacy, 2020), [2030]);
  assert.deepEqual(targetYearsFor(legacy, 2016), []);
  assert.throws(() => computeTarget(legacy, 2020, 1000, 2031));
});

test('target rules: every rule is sourced; net-zero cites FAQ v6.2, legacy is marked retired', () => {
  for (const r of rules) assert.ok(r.source.url.startsWith('https://') && r.source.version, r.id);
  const nz = rules.find((r) => r.id === 'sbti-sme-net-zero-2050')!;
  assert.match(nz.source.version!, /6\.2/);
  assert.equal(computeTarget(nz, 2015, 100).targetEmissions, 10);
  assert.match(rules.find((r) => r.id === 'sbti-sme-near-term-v1')!.label, /구 기준/);
});

// ---------- energy ----------
test('energy data: Korean NCVs match the Energy Act annex values used in the factor notes', () => {
  const want: Record<string, number> = { 'city-gas': 38.5, 'diesel-stationary': 35.3, 'diesel-mobile': 35.3, 'gasoline-mobile': 30.1, 'kerosene-stationary': 34.1, 'bunker-c-stationary': 39.3, 'lpg-propane-stationary': 46.2 };
  for (const f of E.fuels.KR) {
    assert.equal(f.energyPerBaseUnit, want[f.factorId], f.factorId);
    assert.equal(f.basis, 'NCV');
    const factor = kr.find((x) => x.id === f.factorId)!;
    assert.ok(factor, `${f.factorId} exists in the KR factor set`);
    assert.match(factor.note!, new RegExp(`순발열량 ${f.energyPerBaseUnit} MJ`), f.factorId);
  }
  for (const [k, s] of Object.entries(E.sources)) assert.ok(s.url.startsWith('https://') && s.version, k);
  for (const c of ['KR', 'US', 'UK']) for (const f of E.fuels[c]) if (f.source) assert.ok(E.sources[f.source], `${c}/${f.factorId}`);
  assert.equal(joulesPer(E, 'mmBtu'), 1_055_056_000);
  assert.equal(joulesPer(E, 'kL'), undefined);
});

test('energy: unit conversions (MJ, mmBtu, MWh) and unknown fuels', () => {
  assert.equal(Number(mwhPerFactorUnit(E, 'KR', 'city-gas', '천Nm3')!.mwh.toFixed(9)), Number((38.5 * 1000 / 3600).toFixed(9)));
  assert.equal(Number(mwhPerFactorUnit(E, 'US', 'natural-gas', 'mmBtu')!.mwh.toFixed(9)), 0.293071111);
  assert.equal(mwhPerFactorUnit(E, 'UK', 'electricity', 'MWh')!.mwh, 1);
  assert.equal(mwhPerFactorUnit(E, 'UK', 'diesel-mobile', 'kL'), null);
  assert.equal(mwhPerFactorUnit(E, 'KR', 'refrigerant-r-410a', 'kg'), null);
});

test('energy breakdown: Korean sample fuels in MWh with formula; refrigerants excluded', () => {
  const em = computeEmissions([{ factorId: 'electricity', amount: 3200 }, { factorId: 'city-gas', amount: 210 }, { factorId: 'diesel-mobile', amount: 40 }, { factorId: 'refrigerant-r-410a', amount: 14.5 }], kr);
  const e = energyBreakdown(em.lines, E, 'KR');
  assert.equal(e.fuels.total, 2638.056); // 210 000 Nm3 × 38.5 MJ + 40 000 L × 35.3 MJ = 9 497 000 MJ
  assert.equal(e.fuels.renewable, 0);
  assert.equal(e.electricity.total, 3200);
  assert.equal(e.electricity.renewable, 0);
  assert.equal(e.total.total, 5838.056);
  const gas = e.rows.find((r) => r.factorId === 'city-gas')!;
  assert.equal(gas.formula, '210 천Nm3 × 1000 Nm3/천Nm3 × 38.5 MJ/Nm3 (NCV) = 2245.833 MWh');
  assert.equal(e.rows.some((r) => r.factorId.startsWith('refrigerant')), false);
});

test('energy breakdown: renewable electricity from on-site and purchased instruments, capped at grid use', () => {
  const em = computeEmissions([{ factorId: 'electricity', amount: 1000 }], kr);
  const e = energyBreakdown(em.lines, E, 'KR', { onsiteRenewableMWh: 200, purchasedRenewableMWh: 1500 });
  assert.deepEqual(e.electricity, { renewable: 1200, nonRenewable: 0, total: 1200, gridMWh: 1000, onsiteRenewableMWh: 200, purchasedRenewableMWh: 1000 });
});

test('energy breakdown: a fuel without a sourced calorific value leaves fuel totals "not calculated"', () => {
  const em = computeEmissions([{ factorId: 'electricity', amount: 850 }, { factorId: 'natural-gas', amount: 1200 }, { factorId: 'diesel-mobile', amount: 18 }], uk);
  const e = energyBreakdown(em.lines, E, 'UK');
  assert.equal(e.fuels.total, null);
  assert.equal(e.total.total, null);
  assert.equal(e.electricity.total, 850);
  const u = energyBreakdown(computeEmissions([{ factorId: 'natural-gas', amount: 100 }, { factorId: 'propane', amount: 2 }], us).lines, E, 'US');
  assert.equal(u.fuels.total, Number((100 * 0.29307111111 + 2 * 1000 * 0.091 * 0.29307111111).toFixed(3)));
});

test('VSME B3: energy matrix filled from the breakdown', () => {
  const em = computeEmissions([{ factorId: 'electricity', amount: 3200 }, { factorId: 'city-gas', amount: 210 }], kr);
  const energy = energyBreakdown(em.lines, E, 'KR', { onsiteRenewableMWh: 100, purchasedRenewableMWh: 300 });
  const rows = fillQuestionnaire(vsme, buildFacts({ baseYear: 2025, emissions: em, factorBasis: '', gwp: '', factorsUsed: '', method: '', tool: '', energy }), 'en');
  const g = (id: string) => rows.find((r) => r.id === id)!.value;
  assert.equal(g('B3-29 Electricity · Renewable'), 400);
  assert.equal(g('B3-29 Electricity · Non-renewable'), 2900);
  assert.equal(g('B3-29 Electricity · Total'), 3300);
  assert.equal(g('B3-29 Fuels · Non-renewable'), 2245.833);
  assert.equal(g('B3-29 Total'), 5545.833);
});

// ---------- market-based Scope 2 ----------
const em = computeEmissions([{ factorId: 'electricity', amount: 3200 }, { factorId: 'city-gas', amount: 210 }], kr);
const opts = { reportingYear: 2025, factorValue: fv };

test('market-based: empty register equals location-based (location factor as disclosed fallback)', () => {
  const m = computeMarketBased(em.lines, [], opts);
  assert.equal(m.scope2Market, m.scope2Location);
  assert.equal(m.scope2Location, 1454.08);
  assert.equal(m.residualFactorBasis, 'location-based');
  assert.equal(m.ledger[0].formula, '3200 MWh × 0.4544 tCO2e/MWh = 1454.08 tCO2e');
});

test('market-based: confirmed instruments at 0 t/MWh, rest at the fallback factor (Scope 2 Guidance Table 6.5)', () => {
  const ins: Instrument[] = [
    { type: 'rec', mwh: 1000, vintage: 2025, ref: 'REC-2025-001', qualityConfirmed: true },
    { type: 'green-premium', mwh: 500, vintage: 2025, ref: 'GP-7', qualityConfirmed: true },
  ];
  const m = computeMarketBased(em.lines, ins, opts);
  assert.equal(m.claimedMWh, 1500);
  assert.equal(m.scope2Market, 772.48); // 1700 MWh × 0.4544
  assert.equal(m.coveredShare, 0.46875);
  assert.equal(m.ledger[0].formula, '(3200 − 1500) MWh × 0.4544 tCO2e/MWh + 1500 MWh × 0 tCO2e/MWh = 772.48 tCO2e');
  assert.deepEqual(m.instruments.map((r) => r.status), ['applied', 'applied']);
  assert.deepEqual(m.instruments.map((r) => r.flags), [[], []]);
});

test('market-based: unconfirmed instruments are excluded; checks for id and vintage; claims capped at consumption', () => {
  const m = computeMarketBased(em.lines, [
    { type: 'ppa-direct', mwh: 3000, vintage: 2024, qualityConfirmed: true },
    { type: 'rec', mwh: 800, vintage: 2025, ref: 'X', qualityConfirmed: true },
    { type: 'ppa-third-party', mwh: 400, ref: 'Y' },
  ], opts);
  const [a, b, c] = m.instruments;
  assert.deepEqual(a.flags, ['no-ref', 'vintage-differs']);
  assert.equal(a.claimedMWh, 3000);
  assert.equal(b.claimedMWh, 200);
  assert.ok(b.flags.includes('exceeds-consumption'));
  assert.equal(c.status, 'excluded');
  assert.deepEqual(c.flags, ['not-confirmed', 'vintage-missing']);
  assert.equal(m.claimedMWh, 3200);
  assert.equal(m.excessMWh, 600);
  assert.equal(m.scope2Market, 0);
});

test('market-based: on-site generation is outside Scope 2; sold certificates are flagged and not counted', () => {
  const m = computeMarketBased(em.lines, [
    { type: 'onsite', mwh: 300, vintage: 2025, certificatesRetained: true },
    { type: 'onsite', mwh: 100, vintage: 2025, certificatesRetained: false },
    { type: 'rec', mwh: -5, qualityConfirmed: true, ref: 'Z', vintage: 2025 },
  ], opts);
  assert.equal(m.onsiteRenewableMWh, 300);
  assert.equal(m.instruments[1].status, 'excluded');
  assert.deepEqual(m.instruments[1].flags, ['certificates-sold']);
  assert.equal(m.instruments[2].status, 'excluded');
  assert.ok(m.instruments[2].flags.includes('invalid-amount'));
  assert.equal(m.scope2Market, m.scope2Location);
});

test('market-based: a residual mix, when given, replaces the location-based fallback', () => {
  const m = computeMarketBased(em.lines, [{ type: 'rec', mwh: 200, vintage: 2025, ref: 'R', qualityConfirmed: true }], { ...opts, residualMixTco2ePerMWh: 0.5 });
  assert.equal(m.residualFactorBasis, 'residual-mix');
  assert.equal(m.scope2Market, 1500);
});

// ---------- fingerprint and package ----------
const spec = (over: Partial<CalculationSpec> = {}): CalculationSpec => ({
  engineVersion: '0.4.0-dev', country: 'KR', profile: 'kr-ets4-sar', gwp: 'SAR', dataset: { id: F.dataset, version: F.version }, baseYear: 2025,
  inputs: [{ factorId: 'electricity', amount: 3200 }, { factorId: 'city-gas', amount: 210 }], ...over,
});

test('fingerprint: an empty register leaves the code unchanged; instruments change it; notes do not', async () => {
  const base = (await computeFingerprint(spec(), kr)).hex;
  assert.equal((await computeFingerprint(spec({ instruments: [] }), kr)).hex, base);
  const ins: Instrument[] = [{ type: 'rec', mwh: 1000, vintage: 2025, ref: 'REC-1', qualityConfirmed: true, note: 'a' }];
  const withIns = (await computeFingerprint(spec({ instruments: ins }), kr)).hex;
  assert.notEqual(withIns, base);
  assert.equal((await computeFingerprint(spec({ instruments: [{ ...ins[0], note: 'other note' }] }), kr)).hex, withIns);
  assert.notEqual((await computeFingerprint(spec({ instruments: [{ ...ins[0], qualityConfirmed: false }] }), kr)).hex, withIns);
  assert.deepEqual(normaliseInstruments([{ type: 'onsite', mwh: 1, certificatesRetained: true, qualityConfirmed: true }]), [{ type: 'onsite', mwh: 1, vintage: undefined, ref: undefined, qualityConfirmed: undefined, certificatesRetained: true }]);
});

test('verification package: market-based result is stored and re-verified; tampering is detected', async () => {
  const ins: Instrument[] = [{ type: 'ppa-third-party', mwh: 1200, vintage: 2025, ref: 'PPA-9', qualityConfirmed: true }];
  const pkg = await buildVerificationPackage({ spec: spec({ instruments: ins }), factors: kr, createdAt: 'x', app: { name: 't', version: '0', url: '' } });
  assert.equal(pkg.results.scope2Market, 908.8); // 2000 MWh × 0.4544
  const json = JSON.parse(JSON.stringify(pkg));
  const r = await verifyPackage(json, { factors: kr, engineVersion: '0.4.0-dev', dataset: spec().dataset });
  assert.equal(r.ok, true);
  assert.equal(r.current?.resultsMatch, true);
  json.results.scope2Market = 0;
  assert.equal((await verifyPackage(json)).resultsReproduced, false);
  const noIns = await buildVerificationPackage({ spec: spec(), factors: kr, createdAt: 'x', app: { name: 't', version: '0', url: '' } });
  assert.equal(noIns.results.scope2Market, undefined);
});
