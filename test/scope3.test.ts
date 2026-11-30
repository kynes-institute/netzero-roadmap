import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeScope3, buildScope3Factors, normaliseScope3, usedScope3Factors, scope3FormulaText, spendFormulaText, allScopesNetZero, SCOPE3_CATEGORY_NUMBERS,
  computeFingerprint, fingerprintPayload, buildVerificationPackage, verifyPackage, buildFacts, fillQuestionnaire, precheckSbtiSme, computeEmissions,
} from '../src/core/index.ts';
import type { CalculationSpec, EmissionFactor, QuestionnaireDef, Scope3Data, Scope3Input, SbtiCriteriaSet } from '../src/core/index.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const S3: Scope3Data = read('../data/scope3.json');
const kr: EmissionFactor[] = read('../data/factors.kr.json').profiles['kr-ets4-sar'].factors;
const uk: EmissionFactor[] = read('../data/factors.uk.json').profiles['uk-desnz-2026'].factors;
const us: EmissionFactor[] = read('../data/factors.us.json').profiles['us-epa-hub-2025'].factors;
const sbti: SbtiCriteriaSet = read('../data/sbti-sme-criteria.json');
const krF = buildScope3Factors(S3, 'KR', kr, 'SAR');
const ukF = buildScope3Factors(S3, 'UK', uk, 'AR5');
const usF = buildScope3Factors(S3, 'US', us, 'AR5');
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));

// ---------- data ----------
test('data: 15 categories in order, each with Korean and English name and description; screening criteria from Table 6.1', () => {
  assert.deepEqual(S3.categories.map((c) => c.n), [...SCOPE3_CATEGORY_NUMBERS]);
  for (const c of S3.categories) for (const k of ['name', 'nameEn', 'description', 'descriptionEn'] as const) assert.ok(c[k].length >= 2, `${c.n} ${k}`);
  assert.deepEqual(S3.categories.filter((c) => c.stream === 'upstream').map((c) => c.n), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(S3.screeningCriteria.items.length, 7);
  assert.match(S3.screeningCriteria.ref, /Table 6\.1/);
});

test('data: every bundled factor has a known source with URL and version, a row/table reference, categories and a unit; ids are unique', () => {
  const ids = new Set<string>();
  for (const [country, pack] of Object.entries(S3.packs)) {
    for (const f of pack) {
      assert.ok(!ids.has(f.id), `duplicate ${f.id}`); ids.add(f.id);
      const s = S3.sources[f.source];
      assert.ok(s && s.url.startsWith('https://') && s.version, `${country} ${f.id} source`);
      assert.ok(f.ref.length > 5 && f.unit && f.gwp, `${f.id} ref/unit/gwp`);
      assert.ok(f.categories.length && f.categories.every((n) => n >= 1 && n <= 15), `${f.id} categories`);
      assert.ok(['verified', 'derived', 'partial'].includes(f.status));
      assert.ok(f.tco2ePerUnit > 0 && Number.isFinite(f.tco2ePerUnit));
    }
  }
  assert.ok(S3.sources.DESNZ2026.license?.includes('Open Government Licence'));
  assert.ok(S3.sources.EPAHUB2025.license?.includes('public domain'));
});

test('data: DESNZ factors equal the source value (kg CO2e) ÷ 1000, and the row reference is a DESNZ flat-file ID', () => {
  for (const f of S3.packs.UK) {
    assert.ok(f.sourceValue !== undefined && f.sourceUnit?.startsWith('kg CO2e/'), f.id);
    assert.ok(close(f.tco2ePerUnit, f.sourceValue! / 1000), `${f.id}: ${f.tco2ePerUnit} vs ${f.sourceValue}`);
    assert.match(f.ref, /^Factors by Category, ID \d+_\d+_\d+_\d+_\d+: Scope 3 > /, f.id);
  }
  const hgv = S3.packs.UK.find((f) => f.id === 'uk-freight-hgv-avg')!;
  assert.equal(hgv.sourceValue, 0.10356);
  assert.match(hgv.ref, /27_304_3140_14_1/);
  const hotel = S3.packs.UK.find((f) => f.id === 'uk-hotel-korea')!;
  assert.equal(hotel.sourceValue, 55.8);
  // Aviation: without radiative forcing (direct gases only)
  for (const f of S3.packs.UK.filter((x) => /air/.test(x.id))) assert.match(f.ref, /Without RF$/, f.id);
});

test('data: EPA Tables 8 and 10 factors are CO2 + CH4 × 28 + N2O × 265 (g → kg), Table 9 waste factors are CO2e per short ton', () => {
  for (const f of S3.packs.US) {
    if (f.gases) {
      const kg = f.gases.co2Kg + (f.gases.ch4G * 28) / 1000 + (f.gases.n2oG * 265) / 1000;
      assert.ok(close(f.tco2ePerUnit, Number((kg / 1000).toPrecision(12))), f.id);
      assert.match(f.ref, /^Table (8|10), /);
      assert.equal(f.status, 'derived');
    } else {
      assert.match(f.ref, /^Table 9, /);
      assert.equal(f.unit, 'short ton');
      assert.equal(f.tco2ePerUnit, f.sourceValue);
    }
  }
  const truck = S3.packs.US.find((f) => f.id === 'us-freight-truck-tonmile')!;
  assert.deepEqual(truck.gases, { co2Kg: 0.186, ch4G: 0.0016, n2oG: 0.0054 });
  assert.equal(truck.tco2ePerUnit, 0.0001874758);
});

// ---------- factor sets ----------
test('buildScope3Factors: Korea gets fuel-based factors from its own Scope 1 profile plus UK factors marked as proxy', () => {
  const fuel = krF.find((f) => f.id === 'fuel:diesel-mobile')!;
  assert.equal(fuel.tco2ePerUnit, kr.find((f) => f.id === 'diesel-mobile')!.tco2ePerUnit);
  assert.equal(fuel.method, 'fuel-based');
  assert.deepEqual(fuel.categories, [4, 6, 7, 9]);
  assert.equal(fuel.gwp, 'SAR');
  const proxy = krF.filter((f) => f.status === 'proxy');
  assert.equal(proxy.length, S3.packs.UK.length);
  assert.ok(proxy.every((f) => f.proxyOf === 'UK' && f.label.startsWith('[영국 계수 대용]') && f.labelEn!.startsWith('[UK proxy]')));
  assert.equal(krF.filter((f) => f.id.startsWith('us-')).length, 0);
  // UK and US: own pack, no proxies
  assert.ok(ukF.every((f) => f.status !== 'proxy'));
  assert.ok(usF.every((f) => f.status !== 'proxy') && usF.some((f) => f.id === 'us-air-long'));
  assert.equal(usF.find((f) => f.id === 'fuel:gasoline-mobile')!.unit, 'kgal');
  assert.throws(() => buildScope3Factors({ ...S3, packs: { X: [{ ...S3.packs.UK[0], source: 'NOPE' }] } }, 'X', []), /Unknown Scope 3 source/);
});

// ---------- calculation ----------
const input: Scope3Input = {
  screening: [
    { category: 1, relevance: 'relevant', reason: 'packaging' },
    { category: 4, relevance: 'relevant', reason: 'inbound freight paid by us' },
    { category: 6, relevance: 'relevant' },
    { category: 15, relevance: 'not-relevant', reason: 'no investments' },
  ],
  activities: [
    { category: 4, factorId: 'uk-freight-hgv-avg', amount: 12000 },
    { category: 6, factorId: 'uk-air-international', amount: 20000 },
    { category: 6, factorId: 'uk-hotel-korea', amount: 10 },
  ],
  spend: [],
};

test('computeScope3: activity × factor per line, per-category totals, flags for relevant-but-not-calculated and not screened', () => {
  const r = computeScope3(input, krF);
  assert.equal(r.lines.length, 3);
  assert.equal(r.lines[0].formula, '12000 tkm × 0.00010356 tCO2e/tkm = 1.243 tCO2e');
  assert.equal(r.lines[0].tco2e, 1.243);
  assert.equal(r.lines[1].tco2e, 1.684);
  assert.equal(r.lines[2].tco2e, 0.558);
  assert.equal(r.total, 3.485);
  assert.deepEqual(r.calculatedCategories, [4, 6]);
  assert.deepEqual(r.relevantNotCalculated, [1]);
  assert.equal(r.screeningComplete, false);
  const c6 = r.categories.find((c) => c.category === 6)!;
  assert.equal(c6.tco2e, 2.242);
  assert.deepEqual(c6.methods, ['distance-based']);
  assert.ok(c6.flags.includes('proxy'));
  assert.equal(r.categories.find((c) => c.category === 2)!.tco2e, null);
  assert.ok(r.categories.find((c) => c.category === 2)!.flags.includes('not-screened'));
  assert.equal(r.categories.find((c) => c.category === 15)!.reason, 'no investments');
  assert.ok(r.warnings.includes('uk-freight-hgv-avg'));
  // UK users: same factor is verified, no warning
  assert.deepEqual(computeScope3(input, ukF).warnings, []);
});

test('computeScope3: a line in a category marked not relevant is flagged; complete screening is detected', () => {
  const all = SCOPE3_CATEGORY_NUMBERS.map((n) => ({ category: n, relevance: n === 5 ? 'not-relevant' as const : 'relevant' as const }));
  const r = computeScope3({ screening: all, activities: [{ category: 5, factorId: 'uk-waste-ci-landfill', amount: 2 }], spend: [] }, ukF);
  assert.equal(r.screeningComplete, true);
  assert.ok(r.categories[4].flags.includes('calculated-not-relevant'));
  assert.equal(r.lines[0].tco2e, 1.041);
});

test('computeScope3: spend-based lines use only the user factor and source, and carry status "user"', () => {
  const r = computeScope3({ screening: [], activities: [], spend: [{ category: 1, amount: 5_000_000, currency: 'KRW', kgco2ePerCurrency: 0.0004, factorSource: 'Supplier EEIO table 2024', factorYear: 2024 }] }, krF);
  assert.equal(r.lines[0].method, 'spend-based');
  assert.equal(r.lines[0].status, 'user');
  assert.equal(r.lines[0].tco2e, 2);
  assert.equal(r.lines[0].formula, '5000000 KRW × 0.0004 kgCO2e/KRW ÷ 1000 = 2 tCO2e');
  assert.ok(r.categories[0].flags.includes('spend-based'));
  assert.throws(() => computeScope3({ screening: [], activities: [], spend: [{ category: 1, amount: 1, currency: 'KRW', kgco2ePerCurrency: 0.1, factorSource: ' ' }] }, krF), /source/);
  assert.throws(() => computeScope3({ screening: [], activities: [], spend: [{ category: 1, amount: 1, currency: 'KRW', kgco2ePerCurrency: 0, factorSource: 'x' }] }, krF), /positive user factor/);
});

test('computeScope3: rejects unknown factors, factors outside their categories, bad categories and negative amounts', () => {
  const one = (a: Scope3Input['activities'][number]) => computeScope3({ screening: [], activities: [a], spend: [] }, krF);
  assert.throws(() => one({ category: 4, factorId: 'nope', amount: 1 }), /Unknown Scope 3 factor/);
  assert.throws(() => one({ category: 7, factorId: 'uk-freight-hgv-avg', amount: 1 }), /not for category 7/);
  assert.throws(() => one({ category: 16, factorId: 'uk-freight-hgv-avg', amount: 1 }), /Invalid Scope 3 category/);
  assert.throws(() => one({ category: 4, factorId: 'uk-freight-hgv-avg', amount: -1 }), /Invalid amount/);
  assert.equal(one({ category: 4, factorId: 'uk-freight-hgv-avg', amount: 0 }).lines.length, 0);
});

test('formula helpers print plain numbers', () => {
  assert.equal(scope3FormulaText(0.1 + 0.2, 'pkm', 0.0000842, 0), '0.3 pkm × 0.0000842 tCO2e/pkm = 0 tCO2e');
  assert.equal(spendFormulaText(1000, 'USD', 0.25, 0.25), '1000 USD × 0.25 kgCO2e/USD ÷ 1000 = 0.25 tCO2e');
});

test('normaliseScope3: drops unknown answers, reasons and zero lines, sorts, and returns undefined when empty', () => {
  assert.equal(normaliseScope3(undefined), undefined);
  assert.equal(normaliseScope3({ screening: [{ category: 3, relevance: 'unknown' }], activities: [{ category: 4, factorId: 'x', amount: 0 }], spend: [] }), undefined);
  const n = normaliseScope3({ ...input, activities: [...input.activities].reverse() })!;
  assert.deepEqual(n.screening[0], { category: 1, relevance: 'relevant' });
  assert.deepEqual(n.activities.map((a) => a.factorId), ['uk-freight-hgv-avg', 'uk-air-international', 'uk-hotel-korea']);
  assert.deepEqual(usedScope3Factors(n, krF).map((f) => f.id), ['uk-air-international', 'uk-freight-hgv-avg', 'uk-hotel-korea']);
});

// ---------- fingerprint and package ----------
const spec: CalculationSpec = {
  engineVersion: '0.4.0-dev', country: 'KR', profile: 'kr-ets4-sar', gwp: 'SAR', dataset: { id: 'korea-ghg-factors', version: 'x' }, baseYear: 2025,
  inputs: [{ factorId: 'electricity', amount: 3200 }],
};

test('fingerprint: unchanged without Scope 3; changes with Scope 3 inputs but not with reasons or entry order', async () => {
  const base = await computeFingerprint(spec, kr);
  assert.equal((await computeFingerprint({ ...spec, scope3: { screening: [], activities: [], spend: [] } }, kr, krF)).hex, base.hex);
  const a = await computeFingerprint({ ...spec, scope3: input }, kr, krF);
  assert.notEqual(a.hex, base.hex);
  const reordered = { ...input, screening: input.screening.map((s) => ({ ...s, reason: 'other text' })).reverse(), activities: [...input.activities].reverse() };
  assert.equal((await computeFingerprint({ ...spec, scope3: reordered }, kr, krF)).hex, a.hex);
  const changed = { ...input, activities: [{ ...input.activities[0], amount: 12001 }, ...input.activities.slice(1)] };
  assert.notEqual((await computeFingerprint({ ...spec, scope3: changed }, kr, krF)).hex, a.hex);
  const payload = fingerprintPayload({ ...spec, scope3: input }, kr, krF);
  assert.deepEqual(payload.scope3Factors!.map((f) => f.status), ['proxy', 'proxy', 'proxy']);
});

test('verification package: stores Scope 3 factors and results, verifies, and detects a changed Scope 3 factor', async () => {
  const pkg = await buildVerificationPackage({ spec: { ...spec, scope3: input }, factors: kr, scope3Factors: krF, createdAt: '2026-11-30T00:00:00Z', app: { name: 't', version: '0', url: '' } });
  assert.equal(pkg.results.scope3!.total, 3.485);
  assert.deepEqual(pkg.results.scope3!.categories, [{ category: 4, tco2e: 1.243 }, { category: 6, tco2e: 2.242 }]);
  assert.equal(pkg.scope3Factors!.length, 3);
  const cur = { factors: kr, engineVersion: '0.4.0-dev', dataset: spec.dataset, scope3Factors: krF };
  const ok = await verifyPackage(JSON.parse(JSON.stringify(pkg)), cur);
  assert.equal(ok.ok, true);
  assert.equal(ok.current!.resultsMatch, true);
  assert.equal(ok.current!.fingerprintMatch, true);
  const changedF = krF.map((f) => (f.id === 'uk-hotel-korea' ? { ...f, tco2ePerUnit: 0.06 } : f));
  const diff = await verifyPackage(JSON.parse(JSON.stringify(pkg)), { ...cur, scope3Factors: changedF });
  assert.equal(diff.current!.resultsMatch, false);
  assert.deepEqual(diff.factorDiffs.map((d) => [d.factorId, d.kind, d.scope3]), [['uk-hotel-korea', 'value', true]]);
  const tampered = JSON.parse(JSON.stringify(pkg)); tampered.results.scope3.total = 1;
  assert.equal((await verifyPackage(tampered)).resultsReproduced, false);
  // A package without Scope 3 has no scope3 fields
  const plain = await buildVerificationPackage({ spec, factors: kr, createdAt: 'x', app: { name: 't', version: '0', url: '' } });
  assert.equal(plain.results.scope3, undefined);
  assert.equal(plain.scope3Factors, undefined);
});

// ---------- questionnaires and SBTi ----------
test('questionnaires: Scope 3 rows are filled only when Scope 3 was calculated, otherwise "not calculated"', () => {
  const em = computeEmissions(spec.inputs, kr);
  const base = { baseYear: 2025, emissions: em, factorBasis: 'x', gwp: 'SAR', factorsUsed: 'x', method: 'x', tool: 't' };
  const r = computeScope3(input, krF);
  const facts = buildFacts({ ...base, scope3: r, scope3CategoriesText: '4 (1.243 tCO2e); 6 (2.242 tCO2e)', scope3ScreeningText: 'relevant: 1, 4, 6', scope3MethodText: 'distance-based' });
  for (const [file, ids] of [['cdp-sme', ['20.7']], ['kssb-s2', ['29⑴㈎③', '29⑴㈔①', '29⑴㈔ / B38~B40']], ['vsme-b3', ['C-50~53', 'C-52']], ['generic-supplier', ['G16', 'G17', 'G18', 'G19']]] as const) {
    const def: QuestionnaireDef = read(`../data/questionnaires/${file}.json`);
    const filled = fillQuestionnaire(def, facts);
    const empty = fillQuestionnaire(def, buildFacts(base));
    for (const id of ids) {
      const row = filled.find((x) => x.id === id)!;
      assert.ok(row, `${file} ${id}`);
      assert.notEqual(row.status, 'not-calculated', `${file} ${id}`);
      assert.equal(empty.find((x) => x.id === id)!.status, 'not-calculated', `${file} ${id} empty`);
    }
  }
  const cdp = fillQuestionnaire(read('../data/questionnaires/cdp-sme.json'), facts);
  assert.equal(cdp.find((x) => x.id === '20.7')!.value, 3.485);
  assert.equal(facts['totalWithScope3']!.value, 1457.565);
  assert.equal(facts['scope3.screening']!.origin, 'user');
  // screening only, no lines: total stays not calculated
  const screeningOnly = buildFacts({ ...base, scope3: computeScope3({ ...input, activities: [] }, krF), scope3ScreeningText: 's' });
  assert.equal(screeningOnly['scope3.total'], undefined);
  assert.ok(screeningOnly['scope3.screening']);
});

test('SBTi pre-check: Scope 3 item stays "check" (commitment is declared at submission) and shows screening, measurement and the 40% recalculation trigger', () => {
  const base = { scope1: 600, scope2Location: 1400, scope2LocationBased: true, boundarySelected: true, baseYear: 2025, targetYear: 2030, reductionPct: 21 };
  const none = precheckSbtiSme(sbti, base).find((i) => i.id === 'scope3')!;
  assert.equal(none.status, 'check');
  assert.deepEqual(none.sub!.map((s) => [s.id, s.status]), [['screened', 'check'], ['measured', 'check'], ['commit', 'check']]);
  const partial = precheckSbtiSme(sbti, { ...base, scope3: { screeningComplete: false, answered: 4, calculatedCategories: [4, 6], relevantNotCalculated: [1], total: 500 } }).find((i) => i.id === 'scope3')!;
  assert.equal(partial.status, 'check');
  assert.equal(partial.observed, '500 tCO2e');
  assert.deepEqual(partial.sub!.map((s) => [s.id, s.status, s.observed]), [['screened', 'check', '4/15'], ['measured', 'check', '4, 6 / 1'], ['commit', 'check', '—'], ['recalc', 'met', '20% < 40%']]);
  const big = precheckSbtiSme(sbti, { ...base, scope3: { screeningComplete: true, answered: 15, calculatedCategories: [1, 4], relevantNotCalculated: [], total: 2000 } }).find((i) => i.id === 'scope3')!;
  assert.deepEqual(big.sub!.map((s) => [s.id, s.status]), [['screened', 'met'], ['measured', 'met'], ['commit', 'check'], ['recalc', 'check']]);
  assert.equal(big.sub![3].observed, '50% ≥ 40%');
  assert.equal(sbti.thresholds.scope3RecalcSharePct, 40);
  assert.match(sbti.criteria.find((c) => c.id === 'scope3')!.ref, /Q46/);
});

// ---------- long-term view ----------
test('allScopesNetZero: base is Scope 1·2 plus calculated Scope 3; target is −90% by 2050; measures reduce the combined path', () => {
  const r = allScopesNetZero({ baseYear: 2025, scope12: 2000, scope3: 500, reductionPct: 90, targetYear: 2050, measures: [{ id: 'a', name: 'a', startYear: 2030, reductionT: 1000, capex: 0, annualSaving: 0, origin: 'user', scope: '3' }] });
  assert.equal(r.base, 2500);
  assert.equal(r.targetEmissions, 250);
  assert.equal(r.path.points[0].plannedPath, 2500);
  assert.equal(r.path.points.at(-1)!.year, 2050);
  assert.equal(r.path.gapT, 1250);
  assert.throws(() => allScopesNetZero({ baseYear: 2025, scope12: 1, scope3: -1, reductionPct: 90, targetYear: 2050, measures: [] }), /non-negative/);
  assert.throws(() => allScopesNetZero({ baseYear: 2025, scope12: 1, scope3: 1, reductionPct: 120, targetYear: 2050, measures: [] }), /between 0 and 100/);
});
