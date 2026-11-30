import './styles.css';
import { computeEmissions, computeTarget, buildMilestonePathway, cashflow, breakEvenYear, simplePayback, estimateFromEnergy, buildLedger, canonicalJson, fingerprintPayload, computeFingerprint, buildVerificationPackage, verifyPackage, buildFacts, fillQuestionnaire, precheckSbtiSme } from '../src/core/index.ts';
import type { ActivityInput, CalculationSpec, EmissionFactor, Measure, TargetRule, QuestionnaireDef, SbtiCriteriaSet, PrecheckItem, VerificationResult } from '../src/core/index.ts';
import qGeneric from '../data/questionnaires/generic-supplier.json' with { type: 'json' };
import qVsme from '../data/questionnaires/vsme-b3.json' with { type: 'json' };
import qKssb from '../data/questionnaires/kssb-s2.json' with { type: 'json' };
import qCdp from '../data/questionnaires/cdp-sme.json' with { type: 'json' };
import sbtiData from '../data/sbti-sme-criteria.json' with { type: 'json' };
import rulesData from '../data/target-rules.json' with { type: 'json' };
import measureTemplates from '../data/measures.kr.json' with { type: 'json' };
import sample from '../design/sample-company.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };
import { hbar, lines, columns, esc } from './charts.ts';
import { downloadCsv, downloadXlsx, downloadText, ledgerCsv, ledgerSheet, questionnaireSheet, precheckSheet } from './export.ts';
import { DICT, detectLang, type Lang } from './i18n.ts';
import { COUNTRIES, countryList, type Country } from './countries.ts';

export interface UIMeasure { id: string; name: string; startYear: number; reductionT: number; capex: number; saving: number }
export interface State {
  v: 2; step: number; isSample: boolean; country: string; profile: string; ruleId: string;
  company: { name: string; sector: string; sites: number; baseYear: number; employees?: number; revenue?: number; assets?: number; eurRate?: number; boundary?: string };
  sbti?: Partial<Record<'fiOg' | 'sector' | 'subsidiary' | 'flag', string>>;
  /** Market-based Scope 2 entered by the user; not calculated by the tool. */
  scope2Market?: number;
  activity: Record<string, number>; measures: UIMeasure[]; subsidyPct: number; growthPct: number; longTerm?: boolean;
  prices?: Record<string, number | undefined>;
  helper?: { row: number; changes: Record<string, number>; elecAdd: number };
}

const KEY = 'kynes-roadmap-v1';
const rules = rulesData as (TargetRule & { labelEn?: string; noteEn?: string })[];
const QUESTIONNAIRES = [qGeneric, qVsme, qKssb, qCdp] as QuestionnaireDef[];
const sbtiSet = sbtiData as SbtiCriteriaSet;
let L: Lang = detectLang();
let T = DICT[L];

const defaultCountry = () => { const n = (navigator.language || '').toLowerCase(); return n.startsWith('ko') ? 'KR' : n.endsWith('-gb') || n === 'en-gb' ? 'UK' : L === 'ko' ? 'KR' : 'US'; };

function sampleState(): State {
  const nm = (m: any) => (L === 'en' ? m.nameEn ?? m.name : m.name);
  return {
    v: 2, step: 3, isSample: true, country: 'KR', profile: 'kr-ets4-sar', ruleId: rules[0].id,
    company: { name: L === 'en' ? sample.company.nameEn : sample.company.name, sector: L === 'en' ? sample.company.sectorEn : sample.company.sector, sites: 1, baseYear: sample.baseYear, employees: sample.company.employees, revenue: sample.company.revenue_krw_100m * 10000 },
    activity: { electricity: sample.activity.electricity_MWh * 1000, 'city-gas': sample.activity.cityGas_thousandNm3 * 1000, 'diesel-mobile': sample.activity.diesel_kL * 1000, 'refrigerant-r-410a': 14.5 },
    measures: [
      ...sample.measures.map((m, i) => ({ id: `m${i}`, name: nm(m), startYear: m.startYear, reductionT: m.reduction_t, capex: m.capex_10k_krw, saving: m.saving_10k_krw_per_yr })),
      { id: 'm-re', name: L === 'en' ? `Renewable electricity purchase (about ${sample.renewablePurchase2030_MWh} MWh)` : `재생에너지 전력 구매 (약 ${sample.renewablePurchase2030_MWh} MWh)`, startYear: 2030, reductionT: 94, capex: 0, saving: 0 },
    ],
    subsidyPct: sample.subsidyRatePct_assumed, growthPct: 0, longTerm: false,
    prices: { electricity: 170, 'city-gas': 1000, 'diesel-mobile': 1500 },
  };
}
function blankState(country = defaultCountry()): State {
  const c = COUNTRIES[country] ?? COUNTRIES.KR;
  return { v: 2, step: 1, isSample: false, country: c.id, profile: c.defaultProfile, ruleId: rules[0].id, company: { name: '', sector: '', sites: 1, baseYear: 2025 }, activity: {}, measures: [], subsidyPct: 0, growthPct: 0 };
}
/** Accepts v1 (Korea-only) and v2 states. */
export function migrate(s: any): State | null {
  if (!s || !s.company || !s.activity) return null;
  if (s.v === 2) return s as State;
  if (s.v !== 1) return null;
  const map: Record<string, string> = { elec: 'electricity', gas: 'city-gas', diesel: 'diesel-mobile' };
  const prices: Record<string, number | undefined> = {};
  for (const [k, v] of Object.entries(s.prices ?? {})) prices[map[k] ?? k] = v as number;
  return { ...s, v: 2, country: 'KR', profile: s.profile ?? 'kr-ets4-sar', measures: (s.measures ?? []).map((m: any) => ({ id: m.id, name: m.name, startYear: m.startYear, reductionT: m.reductionT, capex: m.capexMan ?? m.capex ?? 0, saving: m.savingMan ?? m.saving ?? 0 })), prices, helper: undefined };
}
function load(): State | null { try { return migrate(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return null; } }
let S: State = load() ?? { ...blankState(), step: 0 };
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

const C = (): Country => COUNTRIES[S.country] ?? COUNTRIES.KR;
const numLocale = () => (L === 'ko' ? 'ko-KR' : 'en-US');
const n = (v: number, d = 0) => (Number.isFinite(v) ? v : 0).toLocaleString(numLocale(), { maximumFractionDigits: d, minimumFractionDigits: d });
const money = (v: number) => new Intl.NumberFormat(numLocale(), { style: 'currency', currency: C().currency, notation: 'compact', maximumFractionDigits: 1 }).format(v);
const moneyUnit = () => (L === 'ko' ? C().money.ko : C().money.en);
const chartScale = () => (C().currency === 'KRW' ? (L === 'ko' ? { div: 1e8, label: '억원' } : { div: 1e6, label: 'KRW m' }) : { div: 1e3, label: `${C().currency === 'GBP' ? '£' : '$'}k` });
const profile = () => C().profiles[S.profile] ?? C().profiles[C().defaultProfile];
const factors = (): EmissionFactor[] => profile().factors;
const flabel = (f: { label: string; labelEn?: string }) => (L === 'en' ? f.labelEn ?? f.label : f.label);
const rule = () => rules.find((r) => r.id === S.ruleId) ?? rules[0];
const rlabel = (r: (typeof rules)[number]) => (L === 'en' ? r.labelEn ?? r.label : r.label);
const rnote = (r: (typeof rules)[number]) => (L === 'en' ? r.noteEn ?? r.note : r.note) ?? '';

/** Activity in factor units; 12 significant digits remove unit-conversion floating noise. */
function calcInputs(): ActivityInput[] {
  return C().inputs.filter((i) => (S.activity[i.factorId] ?? 0) > 0).map((i) => ({ factorId: i.factorId, amount: Number((S.activity[i.factorId] * i.toFactor).toPrecision(12)) }));
}
function spec(): CalculationSpec {
  const c = C();
  return { engineVersion: pkg.version, country: c.id, profile: C().profiles[S.profile] ? S.profile : c.defaultProfile, gwp: profile().gwp ?? '', dataset: { id: c.datasetId, version: c.datasetVersion }, baseYear: S.company.baseYear, inputs: calcInputs() };
}

export function calc() {
  const c = C();
  const inputs = calcInputs();
  const em = computeEmissions(inputs, factors());
  em.lines.forEach((l) => { const f = factors().find((x) => x.id === l.factorId); if (f) l.label = flabel(f); });
  let target = null; let targetError = '';
  try { target = computeTarget(rule(), S.company.baseYear, em.total); } catch (e) { targetError = (e as Error).message; }
  const mult = c.money.mult;
  const measures: Measure[] = S.measures.map((m) => ({ id: m.id, name: m.name, startYear: m.startYear, reductionT: m.reductionT, capex: m.capex * mult, annualSaving: m.saving * mult, origin: 'user' }));
  const nzRule = rules.find((r) => r.id === 'sbti-sme-net-zero-2050');
  let longTarget = null;
  if (S.longTerm && nzRule && target && target.targetYear < nzRule.targetYear) { try { longTarget = computeTarget(nzRule, S.company.baseYear, em.total); } catch { longTarget = null; } }
  const milestones = target ? [{ year: target.targetYear, emissions: target.targetEmissions }, ...(longTarget ? [{ year: longTarget.targetYear, emissions: longTarget.targetEmissions }] : [])] : [];
  const path = target ? buildMilestonePathway(target.baseYear, em.total, milestones, measures, S.growthPct) : null;
  const nearGap = path && target ? Math.max(0, (path.points.find((p) => p.year === target.targetYear)?.plannedPath ?? 0) - target.targetEmissions) : 0;
  const cf = target ? cashflow(measures, target.baseYear + 1, target.targetYear + 5, S.subsidyPct) : [];
  return { em, target, longTarget, targetError, measures, path, nearGap, cf, be: breakEvenYear(cf) };
}

const ledger = (em = calc().em) => buildLedger(em.lines, factors(), { profile: spec().profile, gwp: profile().gwp ?? '' });

// Reproducibility code: computed asynchronously (Web Crypto) and written into [data-fp] elements.
let fpCache = { key: '', hex: '' };
function fingerprintShort(): string {
  const sp = spec(); const f = factors();
  const key = canonicalJson(fingerprintPayload(sp, f));
  if (fpCache.key === key) return fpCache.hex.slice(0, 12);
  void computeFingerprint(sp, f).then((fp) => { fpCache = { key, hex: fp.hex }; document.querySelectorAll('[data-fp]').forEach((el) => { el.textContent = fp.short; }); });
  return '';
}
const fpTag = () => { const v = fingerprintShort(); return `<code class="fp" data-fp>${v || T.fp.pending}</code>`; };
async function fingerprintAsync(): Promise<string> { return (await computeFingerprint(spec(), factors())).short; }

const toEur = (v?: number) => (v && S.company.eurRate && S.company.eurRate > 0 ? (v * C().money.mult) / S.company.eurRate : undefined);

function questionnaireFacts(fp: string) {
  const { em, target } = calc(); const c = S.company; const prof = profile();
  const rows = ledger(em);
  const boundary = c.boundary ? T.extra.boundaryOpts[c.boundary] : '';
  return buildFacts({
    companyName: c.name, period: T.q.period(c.baseYear), baseYear: c.baseYear, boundary: boundary || undefined, emissions: em,
    scope2Market: S.scope2Market, revenue: c.revenue ? c.revenue * C().money.mult : undefined, turnoverEur: toEur(c.revenue),
    target: target ? { text: `${T.q.targetText(target.baseYear, target.targetYear, target.reductionPct)} (${rlabel(rule())})`, emissions: target.targetEmissions } : undefined,
    factorBasis: `${flabel(prof)} · ${C().dataset}`, gwp: prof.gwp ?? '',
    factorsUsed: rows.map((r) => `${r.factorId}: ${r.factorValue} ${r.factorUnit} (${r.sourceTitle}, ${r.sourceVersion})`).join('; '),
    method: T.q.method(boundary, flabel(prof)), initiatives: S.measures.map((m) => m.name).join('; ') || undefined,
    fingerprint: fp || undefined, tool: T.q.tool(pkg.version),
  });
}

function precheck(): PrecheckItem[] {
  const { em, target } = calc(); const c = S.company; const sb = S.sbti ?? {};
  const yn = (v?: string) => (v === 'yes' ? true : v === 'no' ? false : undefined);
  return precheckSbtiSme(sbtiSet, {
    scope1: em.scope1, scope2Location: em.scope2, scope2LocationBased: em.lines.some((l) => l.scope === 2),
    employees: c.employees, turnoverEur: toEur(c.revenue), totalAssetsEur: toEur(c.assets),
    flagMandatory: yn(sb.flag), fiOrOilGas: yn(sb.fiOg), sectorSpecific: yn(sb.sector), subsidiaryOfCorporate: yn(sb.subsidiary),
    boundarySelected: !!c.boundary, baseYear: c.baseYear, targetYear: target?.targetYear, reductionPct: target?.reductionPct,
  });
}
const SUB_LABEL: Record<string, (t: SbtiCriteriaSet['thresholds']) => string> = {
  employees: (t) => T.sb.sub.employees(t.employeesMax), turnover: (t) => T.sb.sub.turnover(t.turnoverEurMax), assets: (t) => T.sb.sub.assets(t.assetsEurMax), flag: () => T.sb.sub.flag(),
};
const stBadge = (s: string) => `<span class="st st--${s === 'met' ? 'verified' : s === 'not-met' ? 'bad' : 'partial'}">${T.sb.status[s]}</span>`;

function precheckPanel(): string {
  const items = precheck(); const sb = S.sbti ?? {};
  const sel = (k: keyof typeof T.sb.qs) => `<label>${T.sb.qs[k]}<select data-bind="sbti.${k}">${Object.entries(T.sb.opt).map(([v, l]) => `<option value="${v}" ${(sb[k] ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const rows = items.map((it) => `<tr data-crit="${it.id}" data-status="${it.status}"><td>${esc(L === 'en' ? it.labelEn : it.label)}${it.sub ? `<ul class="sub">${it.sub.map((x) => `<li>${stBadge(x.status)} ${esc(SUB_LABEL[x.id](sbtiSet.thresholds))} <span class="src">${esc(x.observed)}</span></li>`).join('')}</ul>` : ''}</td><td>${stBadge(it.status)}</td><td class="tab">${esc(it.observed)}</td><td class="src">${esc(it.ref)}</td></tr>`).join('');
  const src = Object.values(sbtiSet.sources).map((x) => `<a href="${x.url}" target="_blank" rel="noopener">${esc(x.title)}</a> (${esc(x.version ?? '')})`).join(' · ');
  return `<section class="card precheck" id="sbti-precheck"><h2>${T.sb.h}</h2><p class="hint">${T.sb.hint}</p>
    <div class="form form--inline">${sel('fiOg')}${sel('sector')}${sel('subsidiary')}${sel('flag')}</div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${T.sb.th.c}</th><th>${T.sb.th.s}</th><th>${T.sb.th.o}</th><th>${T.sb.th.r}</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="src">${T.sb.eurNote} ${esc(T.sb.ruleNote(rlabel(rule())))}</p><p class="src">${T.tg.source}: ${src}</p></section>`;
}

function ledgerTable(): string {
  const rows = ledger();
  if (!rows.length) return `<p class="empty">${T.em.empty}</p>`;
  const th = T.lg.th;
  return `<div class="table-wrap"><table class="table table--ledger" id="ledger"><thead><tr><th>${th.src}</th><th>${th.scope}</th><th>${th.formula}</th><th>${th.gwp}</th><th>${th.status}</th><th>${th.source}</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.label)}<div class="cell-help">${esc(r.factorId)}</div></td><td>Scope ${r.scope}</td><td class="tab formula">${esc(r.formula)}</td><td>${esc(r.gwp)}</td><td><span class="st st--${r.factorStatus}">${T.status[r.factorStatus]}</span></td><td class="src"><a href="${r.sourceUrl}" target="_blank" rel="noopener">${esc(r.sourceTitle)}</a><br>${esc(r.sourceVersion)}</td></tr>`).join('')}
  </tbody></table></div>`;
}

let verifyState: { res: VerificationResult; stated: string; recomputed: string; meta: string; note: string } | null = null;
function verifyPanel(): string {
  if (!verifyState) return '';
  const { res, meta, note } = verifyState; const v = T.vp;
  const yes = (b: boolean | undefined) => `<span class="st st--${b ? 'verified' : 'bad'}">${b ? v.match : v.mismatch}</span>`;
  const cur = res.current;
  return `<section class="card verify no-print" id="verify-result" data-ok="${res.ok}"><h3>${v.h}</h3><p>${res.ok ? v.summaryOk : v.summaryBad}</p><p class="src">${meta}</p>
    <dl class="vlist"><dt>${v.reproduced}</dt><dd data-v="reproduced">${yes(res.resultsReproduced)}</dd><dt>${v.intact}</dt><dd data-v="intact">${yes(res.fingerprintIntact)} <span class="src">${v.stated} <code>${esc(verifyState.stated)}</code></span></dd>
    ${cur ? `<dt>${v.current}</dt><dd data-v="current">${yes(cur.resultsMatch)}</dd><dt>${v.currentCode}</dt><dd data-v="current-code">${yes(cur.fingerprintMatch)} <span class="src">${v.recomputed} <code>${esc(cur.fingerprint.slice(0, 12))}</code></span></dd>` : ''}</dl>
    ${note ? `<p class="warn">${esc(note)}</p>` : ''}
    ${cur ? (res.factorDiffs.length ? `<h4>${v.diffs}</h4><div class="table-wrap"><table class="table" id="factor-diffs"><thead><tr><th>${v.diffTh.id}</th><th>${v.diffTh.kind}</th><th>${v.diffTh.before}</th><th>${v.diffTh.after}</th></tr></thead><tbody>${res.factorDiffs.map((d) => `<tr><td>${esc(d.factorId)}</td><td>${v.kind[d.kind]}</td><td class="tab">${esc(d.before)}</td><td class="tab">${esc(d.after)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="hint">${v.noDiffs}</p>`) : ''}
    ${res.errors.length ? `<p class="warn">${esc(res.errors.join('; '))}</p>` : ''}</section>`;
}

async function checkPackage(text: string) {
  let data: any;
  try { data = JSON.parse(text); } catch { alert(T.vp.bad); return; }
  const country = COUNTRIES[data?.calculation?.country];
  const prof = country?.profiles[data?.calculation?.profile];
  const res = await verifyPackage(data, prof ? { factors: prof.factors, engineVersion: pkg.version, dataset: { id: country.datasetId, version: country.datasetVersion } } : undefined);
  if (res.errors[0] === 'schema' || res.errors[0] === 'incomplete') { alert(T.vp.bad); return; }
  const notes: string[] = [];
  if (!prof) notes.push(T.vp.noProfile);
  if (res.current?.engineChanged) notes.push(T.vp.engineChanged(data.calculation.engineVersion, pkg.version));
  if (res.current?.datasetChanged) notes.push(T.vp.datasetChanged(`${data.calculation.dataset.id} ${data.calculation.dataset.version}`, `${country.datasetId} ${country.datasetVersion}`));
  const meta = [data.company?.name ? `${T.vp.company}: ${esc(data.company.name)}` : '', `${T.vp.created}: ${esc(String(data.createdAt ?? ''))}`, `${esc(data.calculation.country)} · ${esc(data.calculation.profile)} · ${esc(data.calculation.dataset?.id ?? '')} ${esc(data.calculation.dataset?.version ?? '')} · v${esc(data.calculation.engineVersion ?? '')}`].filter(Boolean).join(' · ');
  verifyState = { res, stated: String(data.fingerprint?.hex ?? '').slice(0, 12), recomputed: res.current?.fingerprint.slice(0, 12) ?? '', meta, note: notes.join(' ') };
  render();
  document.getElementById('verify-result')?.scrollIntoView({ block: 'start' });
}

async function saveVerificationPackage() {
  const p = await buildVerificationPackage({ spec: spec(), factors: factors(), createdAt: new Date().toISOString(), app: { name: 'KYNES Net-Zero Roadmap', version: pkg.version, url: 'https://github.com/kynes-institute/netzero-roadmap' }, company: { name: S.company.name || undefined, sector: S.company.sector || undefined } });
  downloadText(JSON.stringify(p, null, 2), 'application/json', fileName(T.vp.file, 'json'));
}

async function saveXlsx() {
  const fp = await fingerprintAsync();
  const { em } = calc(); const facts = questionnaireFacts(fp);
  const extra = [
    ledgerSheet(ledger(em), T, { meta: T.lg.meta(flabel(profile()), profile().gwp ?? '', C().dataset, pkg.version), fp, total: em.total }),
    ...QUESTIONNAIRES.map((d) => ({ name: L === 'en' ? d.sheetEn : d.sheet, rows: questionnaireSheet(d, fillQuestionnaire(d, facts, L, { currency: C().currency }), T, L, fp) })),
    { name: T.sb.sheet, rows: precheckSheet(precheck(), T, L, sbtiSet, (id) => SUB_LABEL[id](sbtiSet.thresholds)) },
  ];
  await downloadXlsx(S, calc(), T, fileName(T.csv.xfile, 'xlsx'), extra);
}

async function saveLedgerCsv() {
  const fp = await fingerprintAsync();
  downloadText(ledgerCsv(ledger(), T, { meta: T.lg.meta(flabel(profile()), profile().gwp ?? '', C().dataset, pkg.version), fp, total: calc().em.total }), 'text/csv;charset=utf-8', fileName(T.lg.file, 'csv'));
}

const head = () => `<div class="step-head"><div class="step-meta"><span class="step-count">${T.stepCount(S.step, T.steps.length - 1)}</span>${S.isSample ? `<span class="badge badge--sample">${esc(T.sampleBadge(S.company.name))}</span>` : ''}</div><h1 class="step-title">${T.stepTitle[S.step]}</h1><p class="step-desc">${T.stepDesc[S.step]}</p></div>`;
const card = (label: string, value: string, sub = '') => `<div class="kpi"><div class="kpi__label">${label}</div><div class="kpi__value">${value}</div>${sub ? `<div class="kpi__sub">${sub}</div>` : ''}</div>`;

function viewStart(): string {
  const sName = L === 'en' ? sample.company.nameEn : sample.company.name;
  const pts = Object.entries(sample.pathway_tCO2e).map(([y, v], i, a) => ({ year: +y, b: v as number, a: sample.emissions_tCO2e.total + ((sample.target.target_tCO2e - sample.emissions_tCO2e.total) * i) / (a.length - 1) }));
  return `<section class="hero"><div class="hero__text">
    <p class="eyebrow">${T.start.eyebrow}</p><h1>${T.appName}</h1><p class="lead">${T.start.lead}</p>
    <div class="actions"><button class="btn btn--primary" data-act="sample">${T.start.sample}</button><button class="btn" data-act="new">${T.start.new}</button>${load() && !S.isSample ? `<button class="btn btn--ghost" data-act="resume">${T.start.resume}</button>` : ''}</div>
    <div class="notice">${T.start.notice}</div>
    <p class="countries">${T.start.countries}: ${countryList().map((c) => `<span class="pill">${L === 'en' ? c.nameEn : c.name}</span>`).join(' ')}</p>
  </div><div class="hero__chart panel"><div class="panel__head"><span>${esc(T.start.chartTitle(sName))}</span><span class="badge badge--sample">${T.sample}</span></div>
    ${lines(pts, { a: T.rm.lt, b: T.rm.lp })}<div class="legend"><span class="lg lg--target">${T.rm.legendT}</span><span class="lg lg--plan">${T.rm.legendP}</span></div></div></section>
  <section class="steps-overview"><h2>${T.start.order}</h2><ol>${T.steps.slice(1).map((s, i) => `<li><span class="num">${i + 1}</span><div><strong>${s}</strong><p>${T.stepDesc[i + 1]}</p></div></li>`).join('')}</ol></section>
  <section class="foot-note">${T.start.foot}</section>`;
}

function viewCompany(): string {
  const c = S.company; const co = C();
  return `${head()}<div class="form card">
    <label>${T.company.country}<select data-bind="country">${countryList().map((x) => `<option value="${x.id}" ${x.id === S.country ? 'selected' : ''}>${L === 'en' ? x.nameEn : x.name}</option>`).join('')}</select></label>
    <label>${T.company.name}<input data-bind="company.name" value="${esc(c.name)}" placeholder="${esc(T.company.namePh)}"></label>
    <label>${T.company.sector}<input data-bind="company.sector" value="${esc(c.sector)}" placeholder="${esc(T.company.sectorPh)}"></label>
    <label>${T.company.sites}<input type="number" min="1" data-bind="company.sites" value="${c.sites}"></label>
    <label>${T.company.baseYear}<select data-bind="company.baseYear">${[2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y) => `<option ${y === c.baseYear ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
    <label>${T.company.profile}<select data-bind="profile">${Object.entries(co.profiles).map(([id, p]) => `<option value="${id}" ${id === S.profile ? 'selected' : ''}>${esc(flabel(p))}</option>`).join('')}</select></label>
  </div><p class="hint">${T.company.hint}</p>
  <section class="card extra"><h2>${T.extra.h}</h2><p class="hint">${T.extra.hint}</p><div class="form">
    <label>${T.extra.boundary}<select data-bind="company.boundary">${Object.entries(T.extra.boundaryOpts).map(([v, l]) => `<option value="${v}" ${(c.boundary ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${optNum('company.employees', T.extra.employees, c.employees)}
    ${optNum('company.revenue', T.extra.revenue(moneyUnit()), c.revenue)}
    ${optNum('company.assets', T.extra.assets(moneyUnit()), c.assets)}
    ${optNum('company.eurRate', T.extra.eurRate(co.currency), c.eurRate)}
    ${optNum('scope2Market', T.extra.s2m, S.scope2Market)}
  </div><p class="hint">${T.extra.s2mHint}</p></section>`;
}
const optNum = (bind: string, label: string, v: number | undefined) => `<label>${label}<input type="number" min="0" step="any" data-bind="${bind}" value="${v ?? ''}"></label>`;

function viewEnergy(): string {
  const f = factors();
  return `${head()}<p class="hint">${T.energy.hint(S.company.baseYear)}</p>
  <div class="table-wrap"><table class="table table--form"><thead><tr><th>${T.energy.item}</th><th class="r">${T.energy.amount}</th><th>${T.energy.unit}</th><th>${T.energy.factor}</th></tr></thead><tbody>
  ${C().inputs.map((i) => { const fac = f.find((x) => x.id === i.factorId)!; const [label, help] = L === 'en' ? i.en : i.ko; return `<tr><td><div class="cell-title">${label}</div><div class="cell-help">${help}</div></td>
    <td class="r"><input type="number" min="0" step="any" class="num-input" data-act-input="${i.factorId}" value="${S.activity[i.factorId] ?? ''}" aria-label="${esc(label)}"></td><td>${i.unit}</td>
    <td class="src">${fac.tco2ePerUnit} tCO2e/${fac.unit} · <span class="st st--${fac.status}">${T.status[fac.status]}</span><br><a href="${fac.source.url}" target="_blank" rel="noopener">${esc(fac.source.title)}</a></td></tr>`; }).join('')}
  </tbody></table></div>`;
}

function viewEmissions(): string {
  const { em } = calc();
  if (!em.total) return `${head()}<p class="empty">${T.em.empty}</p>`;
  const items = [...em.lines].sort((a, b) => b.tco2e - a.tco2e).map((l) => ({ label: l.label, value: l.tco2e, tag: `Scope ${l.scope}` }));
  const top = items[0];
  return `${head()}<div class="kpis">${card(T.em.total, `${n(em.total)} <small>tCO2e</small>`, T.em.yearScope(S.company.baseYear))}${card(T.em.s1, `${n(em.scope1)} <small>tCO2e</small>`, `${n((em.scope1 / em.total) * 100)}%`)}${card(T.em.s2, `${n(em.scope2)} <small>tCO2e</small>`, `${n((em.scope2 / em.total) * 100)}%`)}${card(T.em.top, esc(top.label.split(' (')[0]), `${n((top.value / em.total) * 100)}%`)}</div>
  <div class="panel"><div class="panel__head"><span>${T.em.bySource}</span></div>${hbar(items, { unit: 'tCO2e' })}</div>
  ${em.warnings.length ? `<p class="warn">${esc(T.em.warn(em.warnings.map((id) => { const f = factors().find((x) => x.id === id); return f ? flabel(f) : id; }).join(', ')))}</p>` : ''}`;
}

function viewTarget(): string {
  const { em, target, targetError } = calc();
  const r = rule();
  const nz = rules.find((x) => x.id === 'sbti-sme-net-zero-2050');
  const lt = S.longTerm && nz ? (() => { try { return computeTarget(nz, S.company.baseYear, em.total); } catch { return null; } })() : null;
  return `${head()}<div class="form card"><label>${T.tg.rule}<select data-bind="ruleId">${rules.filter((x) => x.targetYear <= 2030).map((x) => `<option value="${x.id}" ${x.id === S.ruleId ? 'selected' : ''}>${esc(rlabel(x))}</option>`).join('')}</select></label></div>
  ${target ? `<div class="kpis kpis--3">${card(T.tg.base, `${n(em.total)} <small>tCO2e</small>`, String(target.baseYear))}${card(T.tg.rate, `${target.reductionPct}%`, target.confirmed ? T.tg.confirmed : `<span class="st st--partial">${T.tg.toConfirm}</span>`)}${card(T.tg.targetAt(target.targetYear), `${n(target.targetEmissions)} <small>tCO2e</small>`, T.tg.need(n(em.total - target.targetEmissions)))}</div>` : `<p class="warn">${esc(targetError)}</p>`}
  <p class="hint">${esc(rnote(r))}</p><p class="src">${T.tg.source}: <a href="${r.source.url}" target="_blank" rel="noopener">${esc(r.source.title)}</a> (${esc(r.source.version ?? '')})</p>
  ${nz ? `<div class="card longterm"><label class="check"><input type="checkbox" data-bind="longTerm" ${S.longTerm ? 'checked' : ''}> ${T.tg.longToggle}</label>
    ${lt ? `<p>${T.tg.longLine(lt.targetYear, n(lt.targetEmissions), lt.reductionPct)}</p>` : ''}
    <p class="hint">${esc(rnote(nz))}</p><p class="src">${T.tg.source}: <a href="${nz.source.url}" target="_blank" rel="noopener">${esc(nz.source.title)}</a> (${esc(nz.source.version ?? '')})</p></div>` : ''}
  ${em.total ? precheckPanel() : ''}`;
}

function viewMeasures(): string {
  const tpl = (measureTemplates as { templates: { id: string; name: string; nameEn: string; category: string; categoryEn: string }[] }).templates;
  const mu = moneyUnit();
  const rows = S.measures.map((m, i) => { const pb = simplePayback(m.capex, m.saving), pb2 = simplePayback(m.capex, m.saving, S.subsidyPct);
    return `<tr><td><input class="txt-input" data-m="${i}" data-k="name" value="${esc(m.name)}" aria-label="${T.ms.col.name}"><span class="badge badge--user">${T.ms.user}</span></td>
      <td class="r"><input type="number" class="num-input sm" data-m="${i}" data-k="startYear" value="${m.startYear}" aria-label="${T.ms.col.start}"></td>
      <td class="r"><input type="number" class="num-input sm" data-m="${i}" data-k="reductionT" value="${m.reductionT}" aria-label="${T.ms.col.red}"></td>
      <td class="r"><input type="number" class="num-input" data-m="${i}" data-k="capex" value="${m.capex}" aria-label="${esc(T.ms.col.capex(mu))}"></td>
      <td class="r"><input type="number" class="num-input" data-m="${i}" data-k="saving" value="${m.saving}" aria-label="${esc(T.ms.col.saving(mu))}"></td>
      <td class="r tab">${pb === null ? '–' : n(pb, 1)}</td><td class="r tab strong">${pb2 === null ? '–' : n(pb2, 1)}</td>
      <td><button class="icon-btn" data-del="${i}" aria-label="${T.ms.del}">${T.ms.del}</button></td></tr>`; }).join('');
  return `${head()}<p class="hint">${T.ms.hint}</p>
  <div class="form form--inline"><label>${T.ms.subsidy}<input type="number" min="0" max="100" data-bind="subsidyPct" value="${S.subsidyPct}"></label>
  <label>${T.ms.addTpl}<select data-act-add><option value="">${T.ms.choose}</option>${tpl.map((t) => { const nm = L === 'en' ? t.nameEn : t.name; return `<option value="${esc(nm)}">${esc(L === 'en' ? t.categoryEn : t.category)} · ${esc(nm)}</option>`; }).join('')}</select></label><button class="btn" data-act="add-blank">${T.ms.addBlank}</button></div>
  <div class="table-wrap"><table class="table"><thead><tr><th>${T.ms.col.name}</th><th class="r">${T.ms.col.start}</th><th class="r">${T.ms.col.red}</th><th class="r">${esc(T.ms.col.capex(mu))}</th><th class="r">${esc(T.ms.col.saving(mu))}</th><th class="r">${T.ms.col.pb}</th><th class="r">${T.ms.col.pbSub(S.subsidyPct)}</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="8" class="empty">${T.ms.empty}</td></tr>`}</tbody></table></div>
  ${helperPanel()}`;
}

const helperState = () => S.helper ?? { row: 0, changes: {}, elecAdd: 0 };
function helperEstimate() {
  const h = helperState(); const c = C();
  const changes = c.helper.map((id) => { const inp = c.inputs.find((i) => i.factorId === id)!; return { factorId: id, delta: -(h.changes[id] || 0) * inp.toFactor + (id === 'electricity' ? (h.elecAdd || 0) * inp.toFactor : 0) }; });
  const prices: Record<string, number | undefined> = {};
  for (const id of c.helper) { const inp = c.inputs.find((i) => i.factorId === id)!; const p = S.prices?.[id]; prices[id] = p === undefined ? undefined : p / inp.toFactor; }
  return estimateFromEnergy(changes, factors(), prices);
}
function helperPanel(): string {
  const h = helperState(); const c = C(); const est = helperEstimate();
  const cur = c.currency === 'KRW' ? (L === 'ko' ? '원' : 'KRW') : c.currency === 'GBP' ? '£' : '$';
  const lbl = (id: string) => { const i = c.inputs.find((x) => x.factorId === id)!; return { name: (L === 'en' ? i.en : i.ko)[0], unit: i.unit }; };
  const field = (bind: string, label: string, unit: string, v: number | undefined) => `<label>${label}<span class="unit-input"><input type="number" min="0" step="any" data-bind="${bind}" value="${v ?? ''}"><span>${unit}</span></span></label>`;
  return `<section class="card helper"><h3>${T.hp.title}</h3><p class="hint">${T.hp.hint}</p>
    <div class="form form--inline"><label>${T.hp.target}<select data-bind="helper.row">${S.measures.map((m, i) => `<option value="${i}" ${i === h.row ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label></div>
    <div class="helper__grid"><div><h4>${T.hp.changes}</h4><div class="form">${c.helper.map((id) => { const x = lbl(id); return field(`helper.${id}`, T.hp.saving(x.name), x.unit + T.hp.perYear, h.changes[id] || undefined); }).join('')}${field('helper.elecAdd', T.hp.elecAdd, lbl('electricity').unit + T.hp.perYear, h.elecAdd || undefined)}</div></div>
    <div><h4>${T.hp.prices}</h4><div class="form">${c.helper.map((id) => { const x = lbl(id); return field(`prices.${id}`, x.name, `${cur}/${x.unit}`, S.prices?.[id]); }).join('')}</div></div></div>
    <div class="helper__out"><span>${T.hp.red} <strong>${n(est.reductionT, 1)}</strong> tCO2e${T.hp.perYear}</span><span>${T.hp.annual} <strong>${est.annualSaving === null ? T.hp.needPrice : money(est.annualSaving)}</strong></span>
    <button class="btn btn--primary" data-act="apply-helper" ${S.measures.length ? '' : 'disabled'}>${T.hp.apply}</button></div></section>`;
}

function viewRoadmap(): string {
  const { target, longTarget, path, nearGap, cf, be, measures } = calc();
  if (!target || !path) return `${head()}<p class="empty">${T.rm.empty}</p>`;
  const capex = measures.reduce((s, m) => s + m.capex, 0), saving = measures.reduce((s, m) => s + m.annualSaving, 0);
  const sc = chartScale();
  return `${head()}<div class="kpis">${card(T.rm.planAt(target.targetYear), `${n(path.points.find((p) => p.year === target.targetYear)!.plannedPath)} <small>tCO2e</small>`, T.rm.target(n(target.targetEmissions)) + (longTarget ? T.rm.gap2050(n(path.gapT)) : ''))}${card(T.rm.gapAt(target.targetYear), `${n(nearGap)} <small>t</small>`, nearGap > 0 ? T.rm.gapMore : T.rm.gapOk)}${card(T.rm.capex, money(capex), T.rm.selfPay(S.subsidyPct, money(capex * (1 - S.subsidyPct / 100))))}${card(T.rm.saving, money(saving), be ? T.rm.be(be) : '')}</div>
  <div class="grid2"><div class="panel"><div class="panel__head"><span>${T.rm.path}</span></div>${lines(path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: T.rm.lt, b: T.rm.lp })}<div class="legend"><span class="lg lg--target">${T.rm.legendT}</span><span class="lg lg--plan">${T.rm.legendP}</span></div></div>
  <div class="panel"><div class="panel__head"><span>${T.rm.cf} (${sc.label})</span></div>${columns(cf.map((p) => ({ label: String(p.year), value: p.cumulative / sc.div })), sc.label)}<p class="src">${T.rm.cfNote}</p></div></div>
  <div class="form form--inline"><label>${T.rm.growth}<input type="number" step="0.5" data-bind="growthPct" value="${S.growthPct}"></label></div>`;
}

function viewPrograms(): string {
  const ps = C().programs;
  if (!ps.length) return `${head()}<p class="empty">${T.pg.none}</p>`;
  const g = (p: any, k: string) => (L === 'en' ? p[`${k}En`] ?? p[k] : p[k]);
  return `${head()}<p class="hint">${T.pg.hint}</p><div class="cards">${ps.map((p) => `<article class="pcard"><h3>${esc(g(p, 'name'))}</h3><div class="pcard__org">${esc(g(p, 'org'))}</div><p>${esc(g(p, 'support'))}</p>${g(p, 'schedule') ? `<p class="pcard__meta">${esc(g(p, 'schedule'))}</p>` : ''}<div class="pcard__foot"><a href="${p.url}" target="_blank" rel="noopener">${T.pg.link}</a><span>${T.pg.checked(p.checked)}</span></div></article>`).join('')}</div>`;
}

function viewReport(): string {
  const { em, target, longTarget, path, nearGap, measures, be } = calc();
  const c = S.company; const mu = moneyUnit();
  return `<div class="no-print">${head()}</div><div class="report-actions no-print"><button class="btn btn--primary" data-act="print">${T.rp.pdf}</button><button class="btn" data-act="xlsx">${T.rp.xlsx}</button><button class="btn" data-act="csv">${T.rp.csv}</button><button class="btn" data-act="ledger-csv">${T.lg.csv}</button><button class="btn" data-act="vp-save">${T.vp.save}</button><button class="btn" data-act="vp-check">${T.vp.check}</button></div>
  <p class="hint no-print">${T.q.intro} ${T.vp.hint}</p>${verifyPanel()}
  <article class="report"><header class="report__cover"><div class="report__eyebrow">${T.rp.title} ${S.isSample ? T.rp.sampleTag : ''}</div><h1>${esc(c.name || T.rp.noName)}</h1><p>${esc(T.rp.meta(c.sector, c.baseYear, new Date().toISOString().slice(0, 10)))}</p><p class="fp-line">${T.fp.label} ${fpTag()}</p></header>
  <h2>${T.rp.h1}</h2><div class="table-wrap"><table class="table"><thead><tr><th>${T.rp.th.src}</th><th>${T.rp.th.scope}</th><th class="r">${T.rp.th.act}</th><th class="r">${T.rp.th.t}</th><th>${T.rp.th.fsrc}</th></tr></thead><tbody>${em.lines.map((l) => `<tr><td>${esc(l.label)}</td><td>Scope ${l.scope}</td><td class="r tab">${n(l.amount, 2)} ${l.unit}</td><td class="r tab">${n(l.tco2e, 1)}</td><td class="src">${esc(l.source.title)} · ${T.status[l.factorStatus]}</td></tr>`).join('')}<tr class="total"><td colspan="3">${T.rp.sum(n(em.scope1), n(em.scope2))}</td><td class="r tab">${n(em.total, 1)}</td><td></td></tr></tbody></table></div>
  <h2>${T.lg.h}</h2><p class="small">${T.lg.hint}</p><p class="small">${esc(T.lg.meta(flabel(profile()), profile().gwp ?? '', C().dataset, pkg.version))}</p>${ledgerTable()}
  <p class="small">${T.fp.label} ${fpTag()} — ${T.fp.hint}</p>
  ${target ? `<h2>${T.rp.h2}</h2><p>${esc(T.rp.target(rlabel(rule()), target.baseYear, target.targetYear, target.reductionPct, n(target.targetEmissions), target.confirmed))}</p>` : ''}
  <h2>${T.rp.h3}</h2><div class="table-wrap"><table class="table"><thead><tr><th>${T.rp.th.m}</th><th class="r">${T.rp.th.start}</th><th class="r">${T.rp.th.red}</th><th class="r">${esc(T.rp.th.capex(mu))}</th><th class="r">${esc(T.rp.th.saving(mu))}</th></tr></thead><tbody>${S.measures.map((m) => `<tr><td>${esc(m.name)}</td><td class="r">${m.startYear}</td><td class="r tab">${n(m.reductionT)}</td><td class="r tab">${n(m.capex)}</td><td class="r tab">${n(m.saving)}</td></tr>`).join('')}</tbody></table></div>
  ${path && target ? `<h2>${T.rp.h4}</h2>${lines(path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: T.rm.lt, b: T.rm.lp })}<p>${esc(T.rp.gapLine(target.targetYear, n(nearGap), longTarget ? n(path.gapT) : null, money(measures.reduce((s, m) => s + m.capex, 0)), S.subsidyPct, be))}</p>` : ''}
  <h2>${T.rp.h5}</h2><ul class="small">${T.rp.limits.map((x) => `<li>${x}</li>`).join('')}<li>${esc(T.rp.calcBy(pkg.version, C().dataset))}</li></ul>
  </article>
  <section class="contact no-print"><h3>${T.rp.contactH}</h3><p>${T.rp.contact}</p><p><a href="mailto:j.park@kynes.institute">j.park@kynes.institute</a></p></section>`;
}

const VIEWS = [viewStart, viewCompany, viewEnergy, viewEmissions, viewTarget, viewMeasures, viewRoadmap, viewPrograms, viewReport];

function aside(): string {
  const { em, target, path, nearGap, longTarget } = calc();
  const plan = target ? path?.points.find((p) => p.year === target.targetYear)?.plannedPath : undefined;
  const row = (k: string, v: string) => `<div class="sum__row"><span>${k}</span><strong>${v}</strong></div>`;
  const msg = !em.total ? T.side.msgEmpty : !path || !target ? T.side.msgRule : nearGap > 0 ? T.side.msgGap(target.targetYear, n(nearGap)) : T.side.msgOk(target.targetYear) + (longTarget ? T.side.msgLt(n(path.gapT)) : '');
  return `<aside class="side no-print"><section class="sum card"><div class="sum__head"><span>${T.side.sum}</span><span>${esc(S.company.name || T.rp.noName)}</span></div>
    ${row(T.side.base(S.company.baseYear), `${n(em.total)} <small>tCO2e</small>`)}
    ${target ? row(T.side.target(target.targetYear), `${n(target.targetEmissions)} <small>tCO2e</small>`) : ''}
    ${plan !== undefined && target ? row(T.side.plan(target.targetYear), `${n(plan)} <small>tCO2e</small>`) : ''}
    ${path ? row(T.side.gap, `${n(nearGap)} <small>tCO2e</small>`) : ''}
    ${longTarget ? row(T.side.nz(longTarget.targetYear), `${n(longTarget.targetEmissions)} <small>tCO2e</small>`) : ''}
    <div class="sum__msg">${msg}</div></section>
    <section class="card store"><h3><span class="dot"></span>${T.side.store}</h3><p>${T.side.storeText}</p><div class="store__btns"><button class="btn btn--sm" data-act="save-file">${T.side.saveFile}</button><button class="btn btn--sm" data-act="load-file">${T.side.loadFile}</button><button class="btn btn--sm btn--quiet" data-act="clear">${T.side.clear}</button></div></section></aside>`;
}

function chrome() {
  document.documentElement.lang = L;
  document.title = L === 'ko' ? 'KYNES 감축 로드맵 · 협력사 감축목표·이행 로드맵 작성 도구' : 'KYNES Net-Zero Roadmap · open-source SBTi target and roadmap tool for SME suppliers';
  const set = (id: string, html: string) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  set('brand-name', T.appName); set('brand-sub', T.appSub); set('pill-local', T.pillLocal); set('sample-pill', T.sample); set('oss-link', T.oss);
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === L)));
}

function render() {
  chrome();
  document.getElementById('sample-pill')!.hidden = !S.isSample || S.step === 0;
  const app = document.getElementById('app')!;
  const nav = document.getElementById('stepper')!;
  nav.innerHTML = S.step === 0 ? '' : T.steps.slice(1).map((s, i) => `<button class="steptab ${S.step === i + 1 ? 'is-active' : ''} ${S.step > i + 1 ? 'is-done' : ''}" data-go="${i + 1}" ${S.step === i + 1 ? 'aria-current="step"' : ''}><span class="steptab__n">${S.step > i + 1 ? '✓' : i + 1}</span>${s}</button>`).join('');
  nav.hidden = S.step === 0;
  const prev = S.step === 1 ? `<button class="btn" data-act="home">${T.nav.home}</button>` : `<button class="btn" data-go-rel="-1">${T.nav.prev}</button>`;
  const next = S.step < T.steps.length - 1 ? `<button class="btn btn--primary" data-go-rel="1">${T.nav.next(T.steps[S.step + 1])}</button>` : '';
  const pager = S.step === 0 ? '' : `<div class="pager no-print">${prev}${next}</div>`;
  app.className = S.step === 0 ? 'container' : 'container layout';
  app.innerHTML = S.step === 0 ? `<div class="view">${VIEWS[0]()}</div>` : `<div class="main"><div class="view">${VIEWS[S.step]()}</div>${pager}</div>${S.step === 8 ? '' : aside()}`;
}

function setPath(path: string, raw: string) {
  const num = (v: string) => (v === '' ? 0 : Number(v));
  if (path === 'country') {
    if (raw === S.country) return;
    const dirty = Object.keys(S.activity).length || S.measures.length;
    if (dirty && !confirm(T.company.switchConfirm)) return;
    const c = COUNTRIES[raw]; S = { ...S, country: c.id, profile: c.defaultProfile, activity: {}, measures: [], prices: {}, helper: undefined, isSample: false };
  } else if (path === 'profile') S.profile = raw;
  else if (path === 'ruleId') S.ruleId = raw;
  else if (path === 'subsidyPct') S.subsidyPct = Math.min(100, Math.max(0, num(raw)));
  else if (path === 'growthPct') S.growthPct = num(raw);
  else if (path === 'longTerm') S.longTerm = raw === 'true';
  else if (path.startsWith('prices.')) { S.prices ??= {}; S.prices[path.slice(7)] = raw === '' ? undefined : num(raw); }
  else if (path === 'helper.row') { S.helper = { ...helperState(), row: num(raw) }; }
  else if (path === 'helper.elecAdd') { S.helper = { ...helperState(), elecAdd: num(raw) }; }
  else if (path.startsWith('helper.')) { const h = helperState(); S.helper = { ...h, changes: { ...h.changes, [path.slice(7)]: num(raw) } }; }
  else if (path === 'company.boundary') { if (raw) S.company.boundary = raw; else delete S.company.boundary; }
  else if (['company.employees', 'company.revenue', 'company.assets', 'company.eurRate'].includes(path)) { const k = path.split('.')[1] as 'employees'; const v = Number(raw); if (raw === '' || !Number.isFinite(v) || v < 0) delete S.company[k]; else S.company[k] = v; }
  else if (path === 'scope2Market') { const v = Number(raw); if (raw === '' || !Number.isFinite(v) || v < 0) delete S.scope2Market; else S.scope2Market = v; }
  else if (path.startsWith('sbti.')) { S.sbti = { ...(S.sbti ?? {}), [path.slice(5)]: raw }; }
  else if (path.startsWith('company.')) { const k = path.split('.')[1] as keyof State['company']; (S.company as any)[k] = k === 'name' || k === 'sector' ? raw : num(raw); }
}

function fileName(suffix: string, ext: string) { return `${(S.company.name || 'kynes-roadmap').replace(/[^\p{L}\p{N}]+/gu, '_')}_${suffix}.${ext}`; }

document.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!t) return;
  const act = t.dataset.act;
  if (t.dataset.lang) { L = t.dataset.lang as Lang; T = DICT[L]; localStorage.setItem('kynes-roadmap-lang', L); render(); return; }
  if (act === 'sample') S = sampleState();
  else if (act === 'new') S = blankState();
  else if (act === 'resume') S = load() ?? S;
  else if (act === 'home') S.step = 0;
  else if (act === 'clear') { if (confirm(T.side.clearConfirm)) { localStorage.removeItem(KEY); S = { ...blankState(), step: 0 }; } else return; }
  else if (act === 'add-blank') S.measures.push({ id: `m${Date.now()}`, name: T.ms.newName, startYear: S.company.baseYear + 1, reductionT: 0, capex: 0, saving: 0 });
  else if (act === 'apply-helper') { const m = S.measures[helperState().row]; if (!m) return; const est = helperEstimate(); m.reductionT = Math.round(est.reductionT * 10) / 10; if (est.annualSaving !== null) m.saving = Math.round(est.annualSaving / C().money.mult); }
  else if (act === 'save-file') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })); a.download = fileName(T.side.fileSuffix, 'json'); a.click(); return; }
  else if (act === 'load-file') { (document.getElementById('file-input') as HTMLInputElement).click(); return; }
  else if (act === 'print') { window.print(); return; }
  else if (act === 'csv') { void fingerprintAsync().then((fp) => downloadCsv(S, calc(), T, fileName(T.csv.file, 'csv'), pkg.version, fp)); return; }
  else if (act === 'xlsx') { void saveXlsx(); return; }
  else if (act === 'ledger-csv') { void saveLedgerCsv(); return; }
  else if (act === 'vp-save') { void saveVerificationPackage(); return; }
  else if (act === 'vp-check') { (document.getElementById('verify-input') as HTMLInputElement).click(); return; }
  else if (t.dataset.go) S.step = +t.dataset.go;
  else if (t.dataset.goRel) S.step = Math.min(T.steps.length - 1, Math.max(1, S.step + +t.dataset.goRel));
  else if (t.dataset.del) S.measures.splice(+t.dataset.del, 1);
  else return;
  save(); render(); window.scrollTo({ top: 0 });
});

document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.dataset.bind) setPath(el.dataset.bind, (el as HTMLInputElement).type === 'checkbox' ? String((el as HTMLInputElement).checked) : el.value);
  else if (el.dataset.actInput) { const v = el.value === '' ? 0 : Math.max(0, Number(el.value)); if (v) S.activity[el.dataset.actInput] = v; else delete S.activity[el.dataset.actInput]; }
  else if (el.dataset.m) { const m = S.measures[+el.dataset.m] as any; const k = el.dataset.k!; m[k] = k === 'name' ? el.value : Number(el.value || 0); }
  else if ((el as HTMLSelectElement).hasAttribute('data-act-add') && el.value) { S.measures.push({ id: `m${Date.now()}`, name: el.value, startYear: S.company.baseYear + 1, reductionT: 0, capex: 0, saving: 0 }); }
  else return;
  save(); render();
});

document.getElementById('file-input')?.addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  try { const data = migrate(JSON.parse(await f.text())); if (!data) throw new Error('format'); S = { ...blankState(data.country), ...data, step: Math.max(1, data.step ?? 1) }; save(); render(); }
  catch { alert(T.side.badFile); }
  (e.target as HTMLInputElement).value = '';
});
document.getElementById('verify-input')?.addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  await checkPackage(await f.text());
  (e.target as HTMLInputElement).value = '';
});
document.getElementById('home')?.addEventListener('click', () => { S.step = 0; save(); render(); });
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
