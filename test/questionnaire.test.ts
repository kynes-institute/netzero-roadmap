import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { computeEmissions, buildFacts, fillQuestionnaire, energyTotals, precheckSbtiSme, minimumAmbitionPct, computeTarget, computeMarketBased } from '../src/core/index.ts';
import type { EmissionFactor, QuestionnaireDef, SbtiCriteriaSet, SbtiPrecheckInput, TargetRule } from '../src/core/index.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const kr: EmissionFactor[] = read('../data/factors.kr.json').profiles['kr-ets4-sar'].factors;
const uk: EmissionFactor[] = read('../data/factors.uk.json').profiles['uk-desnz-2026'].factors;
const qdir = new URL('../data/questionnaires/', import.meta.url);
const defs: QuestionnaireDef[] = readdirSync(qdir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, qdir), 'utf8')));
const byId = (id: string) => defs.find((d) => d.id === id)!;
const sbti: SbtiCriteriaSet = read('../data/sbti-sme-criteria.json');
const rules: TargetRule[] = read('../data/target-rules.json');

const em = computeEmissions([{ factorId: 'electricity', amount: 3200 }, { factorId: 'city-gas', amount: 210 }, { factorId: 'refrigerant-r-410a', amount: 14.5 }], kr);
const facts = buildFacts({ companyName: 'A', baseYear: 2025, emissions: em, factorBasis: 'K-ETS phase 4', gwp: 'SAR', factorsUsed: 'electricity 0.4544', method: 'activity × factor', fingerprint: 'abcdef123456', tool: 'KYNES', revenue: 12_000_000_000 });

test('questionnaire data: four mappings, cited, unique ids, known fact keys', () => {
  assert.deepEqual(defs.map((d) => d.id).sort(), ['cdp-sme', 'generic-supplier', 'kssb-s2', 'vsme-b3']);
  const knownKeys = new Set(Object.keys(facts).concat(['boundary', 'scope2Market', 'totalMarket', 'scope2.marketMethod', 'scope2.instruments', 'intensityEUR', 'target.text', 'target.emissions', 'initiatives']));
  for (const d of defs) {
    assert.ok(d.source.url.startsWith('https://') && d.source.version, d.id);
    assert.equal(new Set(d.fields.map((f) => f.id + f.name)).size, d.fields.length, d.id);
    for (const f of d.fields) {
      assert.ok(f.ref && f.name && f.nameEn, `${d.id}/${f.id}`);
      if (f.key) assert.ok(knownKeys.has(f.key), `${d.id}/${f.id}: unknown key ${f.key}`);
    }
  }
});

test('questionnaire: computed values are copied, uncomputed fields are blank and "not-calculated"', () => {
  const rows = fillQuestionnaire(byId('generic-supplier'), facts, 'ko', { currency: 'KRW' });
  const g = (id: string) => rows.find((r) => r.id === id)!;
  assert.equal(g('G04').value, em.scope1);
  assert.equal(g('G05').value, em.scope2);
  assert.equal(g('G07').value, em.total);
  assert.equal(g('G06').value, null);
  assert.equal(g('G06').status, 'not-calculated');
  assert.equal(g('G03').status, 'not-calculated');
  assert.equal(g('G01').status, 'user');
  assert.equal(g('G08').unit, 'tCO2e/백만 KRW');
  assert.equal(g('G08').value, Math.round((em.total / 12000) * 1e4) / 1e4);
  assert.equal(g('G14').value, 'abcdef123456');
});

test('questionnaire: VSME B3 energy split, no renewable guess, intensity only with EUR turnover', () => {
  const rows = fillQuestionnaire(byId('vsme-b3'), facts, 'en');
  const g = (id: string) => rows.find((r) => r.id === id)!;
  assert.equal(g('B3-29 Electricity · Total').value, 3200);
  assert.equal(g('B3-29 Electricity · Renewable').status, 'not-calculated');
  assert.equal(g('B3-29 Fuels · Total').status, 'not-calculated'); // city gas is in 천Nm3, not MWh
  assert.equal(g('B3-30(a)').value, em.scope1);
  assert.equal(g('B3-31').value, null);
  const withEur = fillQuestionnaire(byId('vsme-b3'), buildFacts({ baseYear: 2025, emissions: em, factorBasis: '', gwp: '', factorsUsed: '', method: '', tool: '', turnoverEur: 8_000_000 }), 'en');
  assert.equal(withEur.find((r) => r.id === 'B3-31')!.value, Number((em.total / 8_000_000).toPrecision(4)));
});

test('questionnaire: market-based Scope 2 and contractual instruments fill KSSB B31 and 29⑴㈓ as calculated', () => {
  const market = computeMarketBased(em.lines, [{ type: 'rec', mwh: 1000, vintage: 2025, ref: 'REC-1', qualityConfirmed: true }], { reportingYear: 2025, factorValue: () => 0.4544 });
  const f = buildFacts({ baseYear: 2025, emissions: em, factorBasis: '', gwp: '', factorsUsed: '', method: '', tool: '', market, instrumentsText: 'REC 1000 MWh (2025, REC-1)', marketMethod: 'm' });
  const rows = fillQuestionnaire(byId('kssb-s2'), f);
  const b31 = rows.find((r) => r.id === 'B31 시장기반')!;
  assert.equal(b31.value, market.scope2Market);
  assert.equal(b31.status, 'calculated');
  assert.equal(rows.find((r) => r.id === '29⑴㈓ 계약 상품')!.value, 'REC 1000 MWh (2025, REC-1)');
  assert.equal(rows.find((r) => r.id === '29⑴㈎③')!.status, 'not-calculated');
  const g = fillQuestionnaire(byId('generic-supplier'), f);
  assert.equal(g.find((r) => r.id === 'G07m')!.value, Math.round((em.scope1 + market.scope2Market) * 1000) / 1000);
});

test('questionnaire: CDP SME numbers from the 2026 Bite-Sized Guidance; remaining topics flagged', () => {
  const rows = fillQuestionnaire(byId('cdp-sme'), facts, 'en');
  const g = (id: string) => rows.find((r) => r.id === id)!;
  assert.equal(g('20.4').value, em.scope1);
  assert.equal(g('20.4').idVerified, true);
  assert.equal(g('20.5 · location-based').value, em.scope2);
  assert.equal(g('20.16.1').idVerified, true);
  assert.equal(g('M20 · Exclusions').idVerified, false);
  assert.deepEqual(rows.filter((r) => !r.idVerified).map((r) => r.id), ['M20 · Emissions methodology', 'M20 · Exclusions', 'M20 · Breakdown by business activity']);
});

test('energy totals: UK gas in MWh counts as fuel energy; refrigerants are not energy', () => {
  const e = computeEmissions([{ factorId: 'electricity', amount: 850 }, { factorId: 'natural-gas', amount: 1200 }, { factorId: 'refrigerant-r-410a', amount: 6 }], uk);
  assert.deepEqual(energyTotals(e.lines), { electricityMWh: 850, fuelsMWh: 1200, totalMWh: 2050 });
});

const base: SbtiPrecheckInput = { scope1: 600, scope2Location: 1454, scope2LocationBased: true, boundarySelected: true, baseYear: 2025, targetYear: 2030, reductionPct: 42 };
const st = (items: ReturnType<typeof precheckSbtiSme>, id: string) => items.find((i) => i.id === id)!.status;

test('SBTi pre-check: thresholds and rates come from the cited documents', () => {
  assert.equal(sbti.thresholds.emissionsMaxT, 10000);
  assert.equal(sbti.thresholds.employeesMax, 250);
  assert.equal(sbti.thresholds.turnoverEurMax, 50_000_000);
  assert.equal(sbti.thresholds.assetsEurMax, 25_000_000);
  assert.equal(sbti.thresholds.earliestBaseYear, 2015);
  assert.match(sbti.sources.FAQ.version!, /6\.2/);
  assert.match(sbti.sources.CHECKLIST.version!, /4\.1/);
  // Checklist v4.1 Table 1 (all 96 cells) equals 4.2% × years; the v4.1 rule file carries the same numbers.
  const v41 = rules.find((r) => r.id === 'sbti-sme-near-term-v4.1')!;
  assert.equal(rules[0].id, 'sbti-sme-near-term-v4.1', 'v4.1 is the default (first) rule');
  for (const [y, pct] of Object.entries(v41.reductionPctByBaseYear)) assert.equal(pct, minimumAmbitionPct(sbti, +y, 2030), y);
  let cells = 0;
  for (const [b, row] of Object.entries(v41.reductionPctTable!)) for (const [t, pct] of Object.entries(row)) { cells++; assert.equal(pct, minimumAmbitionPct(sbti, +b, +t), `${b}→${t}`); }
  assert.equal(cells, 96);
  assert.equal(v41.reductionPctTable!['2025']['2035'], 42);
  assert.equal(minimumAmbitionPct(sbti, 2020, 2030), 42);
  assert.equal(minimumAmbitionPct(sbti, 2024, 2030), 25.2);
  assert.equal(computeTarget(v41, 2025, 1000).targetEmissions, 790);
});

test('SBTi pre-check: unknown inputs give "check", never a guess', () => {
  const r = precheckSbtiSme(sbti, base);
  assert.equal(r.length, sbti.criteria.length);
  assert.equal(st(r, 'elig-emissions'), 'met');
  assert.equal(st(r, 'elig-fi-og'), 'check');
  assert.equal(st(r, 'elig-size'), 'check');
  assert.equal(st(r, 'base-year'), 'met');
  assert.equal(st(r, 'ambition'), 'met');
  assert.equal(st(r, 'target-year'), 'met');
  assert.equal(st(r, 'scope3'), 'check');
});

test('SBTi pre-check: size test needs three of four; emissions and ambition limits', () => {
  const ok = precheckSbtiSme(sbti, { ...base, employees: 85, turnoverEur: 8e6, flagMandatory: false });
  assert.equal(st(ok, 'elig-size'), 'met');
  const two = precheckSbtiSme(sbti, { ...base, employees: 300, turnoverEur: 60e6, totalAssetsEur: 10e6 });
  assert.equal(st(two, 'elig-size'), 'not-met');
  const big = precheckSbtiSme(sbti, { ...base, scope1: 5000, scope2Location: 5000 });
  assert.equal(st(big, 'elig-emissions'), 'not-met');
  // The legacy 50% option for a 2018 base year is below the v4.1 minimum of 50.4%.
  const low = precheckSbtiSme(sbti, { ...base, baseYear: 2018, reductionPct: 50 });
  assert.equal(st(low, 'ambition'), 'not-met');
  assert.equal(low.find((i) => i.id === 'ambition')!.observed, '50% < 50.4%');
  assert.equal(st(precheckSbtiSme(sbti, { ...base, baseYear: 2014 }), 'base-year'), 'not-met');
  assert.equal(st(precheckSbtiSme(sbti, { ...base, fiOrOilGas: true }), 'elig-fi-og'), 'not-met');
});
