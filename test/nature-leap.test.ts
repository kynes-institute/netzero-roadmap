import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  c10, c21, c30, computeCoreMetrics, metricStatusCounts, metricClause, coreDefs,
  evaluatePriorities, checklistKind,
  checkEntry, summariseRegister, groupEntries,
  buildDisclosureDrafts, disclosureStatus, DISCLOSURE_IDS, DISCLOSURE_COVERAGE,
  normaliseNature, natureResults, NATURE_SCHEMA,
  tnfdQuestionnaire, tnfdFacts, tnfdFactKey, fillQuestionnaire,
  computeFingerprint, buildVerificationPackage, verifyPackage, canonicalJson,
} from '../src/core/index.ts';
import type { MetricsData, MetricSite, RegisterEntry, RoCategory, NatureSpec, DraftContext, CalculationSpec, EmissionFactor } from '../src/core/index.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const M = read('../data/nature/tnfd-core-metrics.json') as MetricsData & { source: { title: string; url: string; version: string; licence: string } };
const FW = read('../data/nature/tnfd-framework.json');
const CATS: RoCategory[] = FW.categories;

// ---------- data files against the source text ----------
test('core metrics file: ids, order and units match Annex 1 (Oct 2026), no C6.x', () => {
  assert.deepEqual(M.metrics.map((m) => m.id), ['GHG', 'C1.0', 'C1.1', 'C2.0', 'C2.1', 'C2.2', 'C2.3', 'C2.4', 'C3.0', 'C3.1', 'C4.0', 'C5.0', 'C5.1', 'C5.2', 'C7.0', 'C7.1', 'C7.2', 'C7.3', 'C7.4']);
  const unit = Object.fromEntries(M.metrics.map((m) => [m.id, m.unit]));
  assert.equal(unit['C1.0'], 'km²'); assert.equal(unit['C2.1'], 'm³'); assert.equal(unit['C3.0'], 'm³'); assert.equal(unit['C2.2'], 't'); assert.equal(unit['C4.0'], '%');
  const page = Object.fromEntries(M.metrics.map((m) => [m.id, m.page]));
  assert.deepEqual([page['C1.0'], page['C2.1'], page['C2.3'], page['C3.0'], page['C5.0'], page['C7.0']], [99, 100, 101, 102, 103, 104]);
  assert.ok(M.metrics.find((m) => m.id === 'C3.0')!.metric.startsWith('Water withdrawal and consumption (m3) from areas of water scarcity'));
  assert.equal(metricClause(M.metrics[1]), 'TNFD Recommendations (Oct 2026) Annex 1 Table 3, p. 99');
  for (const m of M.metrics) assert.ok(m.metric && m.metricKo && m.indicator && m.indicatorEn, m.id);
  assert.equal(M.source.licence, 'CC BY 4.0');
});

test('framework file: 14 recommended disclosures in TNFD order; risk and opportunity categories with page references', () => {
  assert.deepEqual(FW.disclosures.map((d: any) => d.id), [...DISCLOSURE_IDS]);
  assert.equal(FW.disclosures.length, 14);
  assert.deepEqual(Object.keys(DISCLOSURE_COVERAGE), [...DISCLOSURE_IDS]);
  const groups = (g: string) => CATS.filter((c) => c.group === g).map((c) => c.id);
  assert.deepEqual(groups('physical'), ['acute', 'chronic']);
  assert.deepEqual(groups('transition'), ['policy', 'market', 'technology', 'reputational', 'liability']);
  assert.deepEqual(groups('systemic'), ['ecosystem-stability', 'financial-stability']);
  assert.deepEqual(groups('business-performance'), ['markets', 'capital-flow', 'resource-efficiency', 'products-services', 'reputational-capital']);
  assert.deepEqual(groups('sustainability-performance'), ['sustainable-use', 'ecosystem-protection']);
  for (const c of FW.categories) assert.ok(c.text && c.textKo && c.ref, c.id);
  assert.equal(FW.provenance.recommendations.licence, 'CC BY 4.0');
});

// ---------- metric calculations ----------
const sites: MetricSite[] = [
  { id: 'a', areaHa: 4.2, withdrawalM3: 52000, dischargeM3: 41000, waterSource: 'third-party', waterScarce: false },
  { id: 'b', areaHa: 6.8, withdrawalM3: 86000, dischargeM3: 63000, waterSource: 'groundwater', waterScarce: true },
];

test('C1.0: controlled area = Σ site ha / 100; user components are added; missing areas are listed', () => {
  const r = c10(sites);
  assert.equal(r.value, 0.11);
  assert.equal(r.formula, 'Σ 4.2 + 6.8 ha ÷ 100 = 0.11 km²');
  const def = M.metrics.find((m) => m.id === 'C1.0')!;
  const r2 = c10([...sites, { id: 'c', waterScarce: null }], { v: { disturbed: 0.02, restored: 0.005 } }, def);
  assert.equal(r2.value, 0.135);
  assert.deepEqual(r2.notes, ['sites-missing-area']);
  assert.deepEqual(r2.noteSites, ['c']);
  assert.equal(c10([{ id: 'x', waterScarce: null }]).value, null);
});

test('C2.1: total discharge = Σ site discharge; split that does not add up is flagged', () => {
  const def = M.metrics.find((m) => m.id === 'C2.1')!;
  assert.equal(c21(sites).value, 104000);
  assert.deepEqual(c21(sites, { v: { freshwater: 100000, other: 4000 } }, def).notes, []);
  assert.deepEqual(c21(sites, { v: { freshwater: 90000, other: 4000 } }, def).notes, ['split-mismatch']);
  assert.equal(c21([{ id: 'x', waterScarce: true }]).value, null);
});

test('C3.0: Σ withdrawal × water-scarce flag; consumption = withdrawal − discharge; sources of scarce sites', () => {
  const r = c30(sites);
  assert.equal(r.value, 86000);
  assert.deepEqual(r.parts.map((p) => p.value), [86000, 23000]);
  assert.deepEqual(r.sources, ['groundwater']);
  assert.equal(r.formula, 'Σ 52000 × 0 + 86000 × 1 = 86000 m³; Σ (86000 − 63000) = 23000 m³');
  // No scarce site: zero, with a note.
  const none = c30([sites[0]]);
  assert.equal(none.value, 0); assert.deepEqual(none.notes, ['no-scarce-sites']);
  // A site without a stress value is left out and listed; a scarce site without discharge leaves consumption empty.
  const mixed = c30([{ id: 'u', withdrawalM3: 10, waterScarce: null }, { id: 's', withdrawalM3: 5, waterScarce: true }]);
  assert.equal(mixed.value, 5);
  assert.equal(mixed.parts[1].value, null);
  assert.deepEqual(mixed.notes, ['undetermined-sites', 'missing-discharge']);
  assert.deepEqual(mixed.noteSites, ['u', 's']);
  assert.deepEqual(c30([{ id: 's', withdrawalM3: 5, dischargeM3: 8, waterScarce: true }]).notes, ['negative-consumption']);
  assert.equal(c30([{ id: 'x', waterScarce: true }]).calculated, false);
  // No site with withdrawal has a stress value: not determined (null), not 0, and no "no scarce sites" note.
  const undetermined = c30([{ id: 'u1', withdrawalM3: 10, dischargeM3: 4, waterScarce: null }, { id: 'u2', withdrawalM3: 7, waterScarce: null }]);
  assert.equal(undetermined.value, null);
  assert.deepEqual(undetermined.parts.map((p) => p.value), [null, null]);
  assert.equal(undetermined.calculated, false);
  assert.equal(undetermined.formula, '');
  assert.deepEqual(undetermined.notes, ['undetermined-sites']);
  assert.deepEqual(undetermined.noteSites, ['u1', 'u2']);
});

test('computeCoreMetrics: statuses — calculated, user input, not calculated, not applicable; GHG from the climate results', () => {
  const rows = computeCoreMetrics(M, {
    sites, ghg: { scope1: 587, scope2Location: 1453, scope3: 120.5 },
    entries: { 'C2.2': { v: { generatedHazardous: 120 } }, 'C4.0': { na: true, reason: '해당 활동 없음' }, 'C5.0': { text: '현장 조사 예정' }, 'C2.4': { v: { nox: 3.1 } } },
  });
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(rows.length, 19);
  assert.equal(by.GHG.status, 'calculated'); assert.equal(by.GHG.value, 2040);
  assert.deepEqual(by.GHG.parts.map((p) => [p.key, p.value]), [['scope1', 587], ['scope2Location', 1453], ['scope3', 120.5]]);
  assert.equal(by['C1.0'].status, 'calculated'); assert.equal(by['C1.0'].value, 0.11);
  assert.equal(by['C2.1'].status, 'calculated'); assert.equal(by['C3.0'].status, 'calculated'); assert.equal(by['C3.0'].value, 86000);
  assert.equal(by['C2.2'].status, 'user'); assert.equal(by['C2.2'].value, null);
  assert.equal(by['C2.4'].status, 'user');
  assert.equal(by['C4.0'].status, 'not-applicable'); assert.equal(by['C4.0'].reason, '해당 활동 없음');
  assert.equal(by['C5.0'].status, 'user'); assert.equal(by['C5.0'].text, '현장 조사 예정');
  assert.equal(by['C7.0'].status, 'not-calculated');
  assert.deepEqual(metricStatusCounts(rows), { calculated: 4, user: 3, 'not-calculated': 11, 'not-applicable': 1 });
  // No climate result: GHG is not calculated. Single-field user metrics give the value directly.
  const r2 = computeCoreMetrics(M, { sites: [], entries: { 'C4.0': { v: { share: 80 } } }, ghg: { scope1: 0, scope2Location: 0 } });
  assert.equal(r2[0].status, 'not-calculated');
  assert.equal(r2.find((r) => r.id === 'C4.0')!.value, 80);
  assert.equal(r2.find((r) => r.id === 'C3.0')!.status, 'not-calculated');
  // Scope 3 not calculated is noted.
  assert.deepEqual(computeCoreMetrics(M, { sites: [], entries: {}, ghg: { scope1: 1, scope2Location: 1 } })[0].notes, ['from-climate', 'scope3-not-calculated']);
});

// ---------- Evaluate ----------
test('evaluatePriorities: ENCORE VH/H and user marks are listed; lower ratings and "no" marks are counted, never scored', () => {
  const keys = ['svc:water-supply', 'svc:pollination', 'prs:water-use', 'prs:air'];
  assert.equal(checklistKind('svc:x'), 'dependency'); assert.equal(checklistKind('prs:x'), 'pressure'); assert.equal(checklistKind('x'), null);
  const [a, b] = evaluatePriorities({
    sites: [{ id: 'a' }, { id: 'b' }],
    encoreBySite: { a: [
      { file: 'dep.csv', kind: 'dependency', item: 'Water supply', rating: 'H' },
      { file: 'dep.csv', kind: 'dependency', item: 'Pollination', rating: 'VL' },
      { file: 'prs.csv', kind: 'pressure', item: 'Water use', rating: 'VH' },
      { file: 'dep.csv', kind: 'dependency', item: 'Flood mitigation', rating: 'VH' },
    ] },
    checklist: { a: { 'prs:air': 'yes', 'svc:pollination': 'no' }, b: { 'svc:water-supply': 'yes' } },
    checklistKeys: keys,
  });
  assert.equal(a.encoreUsed, true);
  assert.deepEqual(a.items.map((i) => [i.kind, i.source, i.rating ?? '', i.item]), [
    ['dependency', 'encore', 'VH', 'Flood mitigation'], ['dependency', 'encore', 'H', 'Water supply'],
    ['pressure', 'encore', 'VH', 'Water use'], ['pressure', 'user', '', 'prs:air'],
  ]);
  assert.deepEqual(a.counts, { encoreRated: 4, encoreBelow: 1, userYes: 1, userNo: 1, userUnknown: 2 });
  assert.equal(b.encoreUsed, false);
  assert.deepEqual(b.items, [{ kind: 'dependency', item: 'svc:water-supply', source: 'user' }]);
});

// ---------- Assess ----------
const entry = (o: Partial<RegisterEntry> = {}): RegisterEntry => ({ id: 'r1', type: 'risk', category: 'chronic', description: '용수 공급 제약', likelihood: 'medium', magnitude: 'high', horizon: 'medium', valueChain: 'direct', siteIds: ['b'], response: '재이용 설비 검토', ...o });

test('register: entry checks, summary by TNFD group and horizon, grouping keeps the user order', () => {
  assert.deepEqual(checkEntry(entry(), CATS, ['a', 'b']), []);
  assert.deepEqual(checkEntry(entry({ description: ' ', category: 'x', likelihood: 'unknown', response: '', siteIds: ['z'] }), CATS, ['a', 'b']), ['no-description', 'no-category', 'likelihood-unknown', 'no-response', 'unknown-site']);
  assert.deepEqual(checkEntry(entry({ type: 'opportunity' }), CATS, ['b']), ['category-type-mismatch']);
  const list = [entry(), entry({ id: 'r2', category: 'policy', horizon: 'long', response: '' }), entry({ id: 'o1', type: 'opportunity', category: 'resource-efficiency', horizon: 'short' }), entry({ id: 'r3', category: 'acute' })];
  const s = summariseRegister(list, CATS, ['a', 'b']);
  assert.deepEqual([s.risks, s.opportunities, s.incomplete, s.withResponse], [3, 1, 1, 3]);
  assert.deepEqual(s.byGroup, { physical: 2, transition: 1, systemic: 0, 'business-performance': 1, 'sustainability-performance': 0 });
  assert.deepEqual(s.byHorizon, { short: 1, medium: 2, long: 1, unknown: 0 });
  assert.deepEqual(groupEntries(list, CATS).map((g) => [g.group, g.entries.map((e) => e.id)]), [['physical', ['r1', 'r3']], ['transition', ['r2']], ['business-performance', ['o1']]]);
});

// ---------- Prepare ----------
const draftCtx = (o: Partial<DraftContext> = {}): DraftContext => ({
  lang: 'ko', company: '예시화학(주)', year: 2025,
  sites: [
    { id: 'a', name: '양주 공장', protectedHit: { name: '북한산국립공원', proximity: 'within5km' }, protectedScreened: true, waterScarce: false, priorities: { dependency: 1, pressure: 2 } },
    { id: 'b', name: '전주 공장', protectedHit: null, protectedScreened: true, waterScarce: true, priorities: { dependency: 1, pressure: 0 } },
  ],
  register: [entry(), entry({ id: 'o1', type: 'opportunity', category: 'resource-efficiency', description: '공정수 재이용', horizon: 'short', response: '' })],
  categories: CATS, categoryName: (id) => FW.categories.find((c: any) => c.id === id)?.name ?? id,
  horizons: { short: '1년 이내', medium: '1~5년', long: '5년 초과' },
  metrics: computeCoreMetrics(M, { sites, entries: { 'C7.2': { na: true, reason: '해당 없음' } } }), metricName: (id) => M.metrics.find((m) => m.id === id)!.indicator,
  encoreUsed: false, screeningData: ['국립공원 공원경계(국립공원공단)', 'WRI Aqueduct 4.0'],
  ...o,
});

test('disclosure drafts: 14 items in TNFD order; statuses follow the available inputs; wording is built from inputs', () => {
  const d = buildDisclosureDrafts(draftCtx());
  assert.deepEqual(d.map((x) => x.id), [...DISCLOSURE_IDS]);
  const by = Object.fromEntries(d.map((x) => [x.id, x]));
  assert.deepEqual(['GOV-A', 'GOV-B', 'GOV-C', 'STR-C', 'RIM-A(ii)', 'RIM-C', 'MT-C'].map((id) => by[id].status), Array(7).fill('missing'));
  assert.deepEqual(['STR-A', 'STR-B', 'STR-D', 'RIM-A(i)', 'RIM-B', 'MT-A', 'MT-B'].map((id) => by[id].status), Array(7).fill('draft'));
  assert.match(by['GOV-A'].text, /\[작성 필요: 이사회/);
  assert.match(by['STR-A'].text, /예시화학\(주\)의 직접 운영 사업장 2곳/);
  assert.match(by['STR-A'].text, /생태계서비스 의존 2건과 영향 동인 2건/);
  assert.match(by['STR-A'].text, /위험 1건\(물리적 1건, 전환 0건, 시스템 0건\)과 기회 1건/);
  assert.match(by['STR-A'].text, /기간 정의: 단기 1년 이내, 중기 1~5년, 장기 5년 초과/);
  assert.match(by['STR-A'].text, /- \[위험·만성\] 용수 공급 제약 \(사업장: 전주 공장; 기간: 중기; 가능성: 중간; 영향 규모: 높음\)/);
  assert.match(by['STR-D'].text, /2곳 중 2곳/);
  assert.match(by['STR-D'].text, /양주 공장: 보호지역 북한산국립공원 5 km 이내/);
  assert.match(by['STR-D'].text, /전주 공장: 물 스트레스 높음 이상/);
  assert.match(by['STR-D'].text, /TNFD가 정한 값이 아닙니다/);
  assert.match(by['RIM-A(i)'].text, /등급은 합산하거나 점수로 바꾸지 않았습니다/);
  assert.doesNotMatch(by['RIM-A(i)'].text, /ENCORE/);
  assert.match(by['MT-B'].text, /C3\.0 .*: 계산됨 \(86,000 m³\)/);
  assert.match(by['MT-A'].text, /C7\.2 .*: 해당 없음 \(해당 없음\)/);
  assert.deepEqual(by['STR-D'].coverage, ['locate', 'evaluate']);
  // English, ENCORE used, no horizons, empty register.
  const en = Object.fromEntries(buildDisclosureDrafts(draftCtx({ lang: 'en', encoreUsed: true, horizons: {}, register: [] })).map((x) => [x.id, x]));
  assert.match(en['RIM-A(i)'].text, /rated Very High or High in the user-loaded ENCORE files/);
  assert.match(en['STR-A'].text, /\[To be written: definition of the short, medium and long term\]/);
  assert.equal(en['STR-B'].status, 'missing');
  // No sites at all: Strategy D and RIM A(i) are missing.
  const none = Object.fromEntries(buildDisclosureDrafts(draftCtx({ sites: [], register: [] })).map((x) => [x.id, x]));
  assert.equal(none['STR-D'].status, 'missing'); assert.equal(none['RIM-A(i)'].status, 'missing'); assert.equal(none['STR-A'].status, 'missing');
  // Edited text wins; unchanged or blank text keeps the template status.
  assert.equal(disclosureStatus(by['GOV-A'], '이사회 산하 ESG위원회가 반기마다 보고받습니다.'), 'edited');
  assert.equal(disclosureStatus(by['STR-A'], by['STR-A'].text), 'draft');
  assert.equal(disclosureStatus(by['GOV-A'], '  '), 'missing');
});

// ---------- package / fingerprint ----------
const F = read('../data/factors.kr.json');
const factors: EmissionFactor[] = F.profiles['kr-ets4-sar'].factors;
const natSpec = (o: Partial<NatureSpec> = {}): NatureSpec => ({
  schema: NATURE_SCHEMA, reportingYear: 2025, datasets: [{ id: 'kr-knps', version: '20231231' }, { id: 'aqueduct-bws', version: 'Aqueduct 4.0' }],
  metricsVersion: M.version, frameworkVersion: FW.version, metricDefs: coreDefs(M.metrics),
  sites: [
    { id: 'b', country: 'KR', lat: 35.8242, lon: 127.148, areaHa: 6.8, withdrawalM3: 86000, dischargeM3: 63000, waterSource: 'groundwater', locate: { adm1Iso: 'KR-45', waterLevel: 'province', waterGid: 'KOR.13_1', waterCat: 3, waterScarce: true, protected: [] } },
    { id: 'a', country: 'KR', lat: 37.75, lon: 127.06, areaHa: 4.2, withdrawalM3: 52000, dischargeM3: 41000, locate: { adm1Iso: 'KR-41', waterLevel: 'province', waterCat: 2, waterScarce: false, protected: [{ datasetId: 'kr-knps', id: 'bukhansan', proximity: 'within5km' }] } },
  ],
  entries: { 'C2.2': { v: { generatedHazardous: 120 } }, 'C7.0': {} },
  checklist: { a: { 'svc:water-supply': 'yes' }, ghost: { 'prs:air': 'yes' } },
  encore: {}, register: [entry({ siteIds: ['b'] })],
  ...o,
});
const climate = (o: Partial<CalculationSpec> = {}): CalculationSpec => ({ engineVersion: '0.4.0-dev', country: 'KR', profile: 'kr-ets4-sar', gwp: 'SAR', dataset: { id: F.dataset, version: F.version }, baseYear: 2025, inputs: [{ factorId: 'electricity', amount: 3200 }], ...o });

test('normaliseNature: sorted sites and datasets, empty entries and unknown-site marks dropped; no sites = no nature part', () => {
  const n = normaliseNature(natSpec())!;
  assert.deepEqual(n.sites.map((s) => s.id), ['a', 'b']);
  assert.deepEqual(n.datasets.map((d) => d.id), ['aqueduct-bws', 'kr-knps']);
  assert.deepEqual(Object.keys(n.entries), ['C2.2']);
  assert.deepEqual(Object.keys(n.checklist), ['a']);
  assert.equal(normaliseNature(natSpec({ sites: [] })), undefined);
  assert.equal(normaliseNature(undefined), undefined);
});

test('natureResults: metrics and priorities from the spec alone; GHG from the given climate result', () => {
  const r = natureResults(normaliseNature(natSpec())!, { scope1: 0, scope2Location: 1453 });
  const by = Object.fromEntries(r.metrics.map((m) => [m.id, m]));
  assert.equal(by.GHG.value, 1453); assert.equal(by['C3.0'].value, 86000); assert.equal(by['C1.0'].value, 0.11); assert.equal(by['C2.2'].status, 'user');
  assert.deepEqual(r.priorities, [{ siteId: 'a', items: [{ kind: 'dependency', item: 'svc:water-supply', source: 'user' }] }, { siteId: 'b', items: [] }]);
});

test('fingerprint: unchanged without nature input; nature inputs and dataset versions change it; site order does not', async () => {
  const base = await computeFingerprint(climate(), factors);
  assert.equal((await computeFingerprint(climate({ nature: undefined }), factors)).hex, base.hex);
  assert.equal((await computeFingerprint(climate({ nature: natSpec({ sites: [] }) }), factors)).hex, base.hex);
  const withN = await computeFingerprint(climate({ nature: natSpec() }), factors);
  assert.notEqual(withN.hex, base.hex);
  const reordered = natSpec(); reordered.sites.reverse();
  assert.equal((await computeFingerprint(climate({ nature: reordered }), factors)).hex, withN.hex);
  assert.notEqual((await computeFingerprint(climate({ nature: natSpec({ datasets: [{ id: 'kr-knps', version: '20241231' }, { id: 'aqueduct-bws', version: 'Aqueduct 4.0' }] }) }), factors)).hex, withN.hex);
  const moreWater = natSpec(); moreWater.sites[0].withdrawalM3 = 90000;
  assert.notEqual((await computeFingerprint(climate({ nature: moreWater }), factors)).hex, withN.hex);
});

test('verification package with nature: results reproduced; tampered nature results or inputs are detected', async () => {
  const p = await buildVerificationPackage({ spec: climate({ nature: natSpec() }), factors, createdAt: '2026-11-30T00:00:00Z', app: { name: 't', version: '0', url: '' } });
  assert.equal(p.results.nature!.metrics.find((m) => m.id === 'C3.0')!.value, 86000);
  assert.equal(p.results.nature!.metrics.find((m) => m.id === 'GHG')!.status, 'calculated');
  const ok = await verifyPackage(JSON.parse(JSON.stringify(p)));
  assert.equal(ok.ok, true);
  const t1 = JSON.parse(JSON.stringify(p)); t1.results.nature.metrics.find((m: any) => m.id === 'C3.0').value = 1;
  assert.equal((await verifyPackage(t1)).resultsReproduced, false);
  const t2 = JSON.parse(JSON.stringify(p)); t2.calculation.nature.sites[0].locate.waterScarce = true;
  const v2 = await verifyPackage(t2);
  assert.equal(v2.resultsReproduced, false); assert.equal(v2.fingerprintIntact, false);
  // A climate-only package has no nature results and is unchanged in shape.
  const c = await buildVerificationPackage({ spec: climate(), factors, createdAt: '2026-11-30T00:00:00Z', app: { name: 't', version: '0', url: '' } });
  assert.equal(c.results.nature, undefined); assert.equal(c.calculation.nature, undefined);
  assert.equal(canonicalJson(c).includes('nature'), false);
});

// ---------- questionnaire ----------
test('TNFD core metrics questionnaire: one row per Annex 1 metric with clause; facts fill calculated, user and not-applicable rows', () => {
  const def = tnfdQuestionnaire(M);
  assert.equal(def.sheet, 'TNFD 핵심지표'); assert.equal(def.fields.length, 19);
  assert.equal(def.fields[0].key, tnfdFactKey('GHG'));
  assert.ok(def.context![0].text.includes('준수 또는 설명'));
  const rows = computeCoreMetrics(M, { sites, entries: { 'C1.0': { v: { disturbed: 0.02 } }, 'C2.4': { v: { nox: 3.1 } }, 'C4.0': { na: true, reason: '해당 활동 없음' } }, ghg: { scope1: 10, scope2Location: 5 } });
  const facts = tnfdFacts(rows, (id, k) => `${id}:${k}`, '해당 없음');
  const q = Object.fromEntries(fillQuestionnaire(def, facts, 'ko').map((r) => [r.id, r]));
  assert.equal(q.GHG.value, 'GHG:scope1 10 tCO2e; GHG:scope2Location 5 tCO2e'); assert.equal(q.GHG.status, 'calculated');
  assert.equal(q['C1.0'].value, 'C1.0:_total 0.13 km²; C1.0:controlled 0.11 km²; C1.0:disturbed 0.02 km²');
  assert.equal(q['C3.0'].value, 'C3.0:withdrawal 86000 m³; C3.0:consumption 23000 m³');
  assert.equal(q['C2.4'].value, 'C2.4:nox 3.1 t'); assert.equal(q['C2.4'].status, 'user');
  assert.equal(q['C4.0'].value, '해당 없음: 해당 활동 없음');
  assert.equal(q['C7.1'].status, 'not-calculated'); assert.equal(q['C7.1'].value, null);
});

test('KSSB mapping carries the ISSB nature exposure draft as context only (no field keys)', () => {
  const k = read('../data/questionnaires/kssb-s2.json');
  assert.equal(k.context.length, 1);
  assert.match(k.context[0].textEn, /19 February 2027/);
  assert.ok(k.fields.every((f: any) => !String(f.key ?? '').startsWith('tnfd')));
});

test('core metrics: C7.0 and C7.1 quote the TNFD Glossary entry "Vulnerability" (Recommendations Oct 2026, p. 163) and footnote 80', () => {
  const m = JSON.parse(readFileSync(new URL('../data/nature/tnfd-core-metrics.json', import.meta.url), 'utf8')).metrics as any[];
  const c70 = m.find((x) => x.id === 'C7.0'), c71 = m.find((x) => x.id === 'C7.1');
  assert.match(c70.guidanceEn, /"The propensity or predisposition to be adversely affected\. Vulnerability encompasses a variety of concepts and elements, including sensitivity or susceptibility to harm and lack of capacity to cope and adapt\."/);
  assert.match(c70.guidanceEn, /footnote 80, p\. 104/);
  assert.match(c70.guidance, /163쪽/);
  assert.match(c71.guidanceEn, /p\. 163/);
  assert.ok(c70.links.some((l: any) => l.url.endsWith('#page=163')));
});

test('disclosure drafts in Japanese and Chinese: same statuses and numbers as Korean; locale number format; no template text left in another language', () => {
  const ko = buildDisclosureDrafts(draftCtx());
  for (const lang of ['ja', 'zh'] as const) {
    const d = buildDisclosureDrafts(draftCtx({ lang }));
    assert.deepEqual(d.map((x) => [x.id, x.status, x.coverage]), ko.map((x) => [x.id, x.status, x.coverage]));
    const by = Object.fromEntries(d.map((x) => [x.id, x]));
    assert.match(by['GOV-A'].text, lang === 'ja' ? /\[要作成：取締役会/ : /\[待撰写：董事会/);
    assert.match(by['STR-A'].text, lang === 'ja' ? /リスク1件（物理的1件、移行0件、システミック0件）と機会1件/ : /登记风险 1 项（物理 1 项、转型 0 项、系统性 0 项）和机遇 1 项/);
    assert.match(by['STR-D'].text, lang === 'ja' ? /2拠点のうち2拠点/ : /2 处场所中有 2 处/);
    assert.match(by['MT-B'].text, /C3\.0 .*86,000 m³/);
    // No English or other-language template text (user inputs in this fixture are Korean names, which are allowed).
    const text = d.map((x) => x.text).join('\n');
    assert.doesNotMatch(text, /To be written|direct-operation|Time horizons|작성 필요|이 도구/);
    assert.doesNotMatch(text, lang === 'ja' ? /待撰写|本工具/ : /要作成|本ツール/);
  }
});
