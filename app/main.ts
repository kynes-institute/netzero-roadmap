import './styles.css';
import { computeEmissions, computeTarget, targetYearsFor, buildMilestonePathway, firstMeasureYear, clampMeasureStartYears, cashflow, cashflowStartYear, breakEvenYear, simplePayback, estimateFromEnergy, buildLedger, canonicalJson, fingerprintPayload, computeFingerprint, buildVerificationPackage, verifyPackage, buildFacts, fillQuestionnaire, precheckSbtiSme, computeMarketBased, energyBreakdown, plainNumber, INSTRUMENT_TYPES, computeScope3, buildScope3Factors, allScopesNetZero, SCOPE3_CATEGORY_NUMBERS, RELEVANCE, tnfdQuestionnaire } from '../src/core/index.ts';
import type { ActivityInput, CalculationSpec, EmissionFactor, Measure, TargetRule, QuestionnaireDef, SbtiCriteriaSet, PrecheckItem, VerificationResult, Instrument, InstrumentType, EnergyContentData, Scope3Data, Scope3Factor, Scope3Input, Relevance, GhgInput } from '../src/core/index.ts';
import tnfdMetrics from '../data/nature/tnfd-core-metrics.json' with { type: 'json' };
import scope3Data from '../data/scope3.json' with { type: 'json' };
import energyData from '../data/energy-content.json' with { type: 'json' };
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
import { downloadCsv, downloadXlsx, downloadText, ledgerCsv, ledgerSheet, questionnaireSheet, precheckSheet, instrumentSheet, energySheet, scope3Sheet } from './export.ts';
import { DICT, detectLang, type Lang } from './i18n.ts';
import { COUNTRIES, countryList, type Country } from './countries.ts';
import { natureNav, natureView, natureClick, natureChange, natureEncoreFile, natureFooter, natureStepsLabel, onNatureUpdate, setClimateBridge, natureSpec, natureEnsureGeo, natureFacts, natureDatasetNote, natureState, natureStart } from './nature.ts';
import { NDICT } from './i18n.nature.ts';
import { HOME } from './i18n.home.ts';

export interface UIMeasure { id: string; name: string; startYear: number; reductionT: number; capex: number; saving: number; scope?: '1-2' | '3' }
export interface UIScope3 {
  screening: Record<string, { relevance: Relevance; reason: string }>;
  activities: { id: string; category: number; factorId: string; amount: number }[];
  spend: { id: string; category: number; amount: number; currency: string; factor: number; source: string; year?: number }[];
}
export interface UIInstrument extends Instrument { id: string }
export interface State {
  v: 2; step: number; isSample: boolean; country: string; profile: string; ruleId: string;
  company: { name: string; sector: string; sites: number; baseYear: number; employees?: number; revenue?: number; assets?: number; eurRate?: number; boundary?: string };
  sbti?: Partial<Record<'fiOg' | 'sector' | 'subsidiary' | 'flag', string>>;
  /** Legacy (v0.4.0-dev round 1): market-based Scope 2 typed in by the user. No longer used; kept so old work files load. */
  scope2Market?: number;
  /** Scope 2 contractual instrument register. */
  instruments?: UIInstrument[];
  /** Near-term target year when the rule has a table (SBTi Checklist v4.1 Table 1). */
  targetYear?: number;
  activity: Record<string, number>; measures: UIMeasure[]; subsidyPct: number; growthPct: number; longTerm?: boolean;
  prices?: Record<string, number | undefined>;
  helper?: { row: number; changes: Record<string, number>; elecAdd: number };
  /** Scope 3 screening, activities and user spend lines (step 3). */
  scope3?: UIScope3;
  /** Long-term net-zero view including calculated Scope 3. */
  longTermScope3?: boolean;
  /** Step layout version. 3 = Scope 3 step inserted at index 3 (round 3); older states are shifted on load. */
  layout?: 3;
}

const KEY = 'kynes-roadmap-v1';
const TRACK_KEY = 'kynes-track';
let track: 'roadmap' | 'nature' = localStorage.getItem(TRACK_KEY) === 'nature' ? 'nature' : 'roadmap';
const setTrack = (t: 'roadmap' | 'nature') => { track = t; localStorage.setItem(TRACK_KEY, t); };
const rules = rulesData as (TargetRule & { labelEn?: string; noteEn?: string; labelJa?: string; noteJa?: string; labelZh?: string; noteZh?: string })[];
const QUESTIONNAIRES = [qGeneric, qVsme, qKssb, qCdp, tnfdQuestionnaire(tnfdMetrics as any)] as QuestionnaireDef[];
const sbtiSet = sbtiData as SbtiCriteriaSet;
const ENERGY = energyData as unknown as EnergyContentData;
const S3DATA = scope3Data as unknown as Scope3Data;
const REPORT_STEP = 9;
const BASE_YEARS = Array.from({ length: 11 }, (_, i) => 2015 + i);
let L: Lang = detectLang();
let T = DICT[L];

const defaultCountry = () => { const n = (navigator.language || '').toLowerCase(); return n.startsWith('ko') ? 'KR' : n.startsWith('ja') ? 'JP' : n.startsWith('zh') ? 'CN' : n.endsWith('-gb') || n === 'en-gb' ? 'UK' : ({ ko: 'KR', ja: 'JP', zh: 'CN', en: 'US' } as const)[L]; };

function sampleState(): State {
  const nm = (m: any) => (loc(m, 'name'));
  return {
    v: 2, layout: 3, step: 4, isSample: true, country: 'KR', profile: 'kr-ets4-sar', ruleId: rules[0].id,
    company: { name: loc(sample.company, 'name'), sector: loc(sample.company, 'sector'), sites: 1, baseYear: sample.baseYear, employees: sample.company.employees, revenue: sample.company.revenue_krw_100m * 10000 },
    activity: { electricity: sample.activity.electricity_MWh * 1000, 'city-gas': sample.activity.cityGas_thousandNm3 * 1000, 'diesel-mobile': sample.activity.diesel_kL * 1000, 'refrigerant-r-410a': 14.5 },
    measures: [
      ...sample.measures.map((m, i) => ({ id: `m${i}`, name: nm(m), startYear: m.startYear, reductionT: m.reduction_t, capex: m.capex_10k_krw, saving: m.saving_10k_krw_per_yr })),
      { id: 'm-re', name: T.loc.sampleRe(sample.renewablePurchase2030_MWh), startYear: 2030, reductionT: 94, capex: 0, saving: 0 },
    ],
    subsidyPct: sample.subsidyRatePct_assumed, growthPct: 0, longTerm: false,
    prices: { electricity: 170, 'city-gas': 1000, 'diesel-mobile': 1500 },
  };
}
function blankState(country = defaultCountry()): State {
  const c = COUNTRIES[country] ?? COUNTRIES.KR;
  return { v: 2, layout: 3, step: 1, isSample: false, country: c.id, profile: c.defaultProfile, ruleId: rules[0].id, company: { name: '', sector: '', sites: 1, baseYear: 2025 }, activity: {}, measures: [], subsidyPct: 0, growthPct: 0 };
}
const numOpt = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const numOr = (v: unknown, d: number): number => numOpt(v) ?? d;
const intOpt = (v: unknown): number | undefined => (Number.isInteger(v) ? (v as number) : undefined);
const strOr = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const objOr = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});
const arrOr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const numRecord = (v: unknown, min = -Infinity): Record<string, number> => Object.fromEntries(Object.entries(objOr(v)).filter(([, x]) => numOpt(x) !== undefined && (x as number) >= min));

/**
 * Measures whose start year was moved to the year after the base year (older work files, a base-year change or an
 * earlier year typed in). Shown on the measures step until the next change to the measure list.
 */
let startNotice: { year: number; names: string[] } | null = null;
function clampStarts<M extends UIMeasure>(baseYear: number, ms: M[]): M[] {
  const { measures, adjusted } = clampMeasureStartYears(baseYear, ms);
  if (adjusted.length) startNotice = { year: firstMeasureYear(baseYear), names: [...(startNotice?.year === firstMeasureYear(baseYear) ? startNotice.names : []), ...adjusted.map((m) => m.name)] };
  return measures;
}

/**
 * Work files come from outside (e.g. a supplier sends one). Every field is coerced to the type the screens expect,
 * so that no value from a file reaches the page as markup; unknown fields are dropped.
 */
function sanitiseState(x: any): State {
  const c = objOr(x.company);
  const country = COUNTRIES[strOr(x.country)] ? x.country as string : 'KR';
  const pack = COUNTRIES[country];
  const baseYear = BASE_YEARS.includes(c.baseYear) ? c.baseYear as number : 2025;
  const s3 = x.scope3 ? objOr(x.scope3) : null;
  const cat = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 15 ? v as number : 1);
  const helper = x.helper ? objOr(x.helper) : null;
  return {
    v: 2, layout: 3,
    step: Math.min(REPORT_STEP, Math.max(0, intOpt(x.step) ?? 1)),
    isSample: x.isSample === true,
    country,
    profile: pack.profiles[strOr(x.profile)] ? x.profile : pack.defaultProfile,
    ruleId: rules.some((r) => r.id === x.ruleId) ? x.ruleId : rules[0].id,
    company: {
      name: strOr(c.name), sector: strOr(c.sector), sites: Math.max(1, intOpt(c.sites) ?? 1), baseYear,
      ...Object.fromEntries((['employees', 'revenue', 'assets', 'eurRate'] as const).filter((k) => (numOpt(c[k]) ?? -1) >= 0).map((k) => [k, c[k]])),
      ...(typeof c.boundary === 'string' && c.boundary ? { boundary: c.boundary } : {}),
    },
    ...(x.sbti ? { sbti: Object.fromEntries(Object.entries(objOr(x.sbti)).filter(([k, v]) => ['fiOg', 'sector', 'subsidiary', 'flag'].includes(k) && typeof v === 'string' && /^[\w-]*$/.test(v))) } : {}),
    ...(numOpt(x.scope2Market) !== undefined ? { scope2Market: x.scope2Market } : {}),
    instruments: arrOr(x.instruments).map((i, k) => {
      const o = objOr(i); const type = INSTRUMENT_TYPES.includes(o.type) ? o.type as InstrumentType : 'rec';
      return { id: `i${k}`, type, mwh: Math.max(0, numOr(o.mwh, 0)), ...(intOpt(o.vintage) !== undefined ? { vintage: o.vintage } : {}),
        ...(typeof o.ref === 'string' ? { ref: o.ref } : {}), ...(typeof o.note === 'string' ? { note: o.note } : {}),
        qualityConfirmed: o.qualityConfirmed === true, ...(type === 'onsite' ? { certificatesRetained: o.certificatesRetained === true } : {}) };
    }),
    ...(intOpt(x.targetYear) !== undefined ? { targetYear: x.targetYear } : {}),
    activity: numRecord(x.activity, 0),
    // Measures start after the base year (owner decision, round 11); older files with earlier starts are moved to base year + 1.
    measures: clampStarts(baseYear, arrOr(x.measures).map((m, k) => {
      const o = objOr(m);
      return { id: `m${k}`, name: strOr(o.name), startYear: intOpt(o.startYear) ?? baseYear + 1, reductionT: numOr(o.reductionT, 0), capex: numOr(o.capex, 0), saving: numOr(o.saving, 0), ...(o.scope === '3' ? { scope: '3' as const } : {}) };
    })),
    subsidyPct: Math.min(100, Math.max(0, numOr(x.subsidyPct, 0))),
    growthPct: numOr(x.growthPct, 0),
    longTerm: x.longTerm === true,
    longTermScope3: x.longTermScope3 === true,
    ...(x.prices ? { prices: numRecord(x.prices) } : {}),
    ...(helper ? { helper: { row: Math.max(0, intOpt(helper.row) ?? 0), changes: numRecord(helper.changes), elecAdd: numOr(helper.elecAdd, 0) } } : {}),
    ...(s3 ? { scope3: {
      screening: Object.fromEntries(Object.entries(objOr(s3.screening)).filter(([k]) => /^(?:[1-9]|1[0-5])$/.test(k)).map(([k, v]) => {
        const o = objOr(v); return [k, { relevance: RELEVANCE.includes(o.relevance) ? o.relevance as Relevance : 'unknown', reason: strOr(o.reason) }];
      })),
      activities: arrOr(s3.activities).map((a, k) => { const o = objOr(a); return { id: `a${k}`, category: cat(o.category), factorId: strOr(o.factorId), amount: Math.max(0, numOr(o.amount, 0)) }; }),
      spend: arrOr(s3.spend).map((a, k) => { const o = objOr(a); return { id: `s${k}`, category: cat(o.category), amount: Math.max(0, numOr(o.amount, 0)), currency: strOr(o.currency), factor: Math.max(0, numOr(o.factor, 0)), source: strOr(o.source), ...(intOpt(o.year) !== undefined ? { year: o.year } : {}) }; }),
    } } : {}),
  };
}

/** Accepts v1 (Korea-only) and v2 states; the result is type-checked field by field (see sanitiseState). */
export function migrate(s: any): State | null {
  const out = migrateShape(s);
  return out ? sanitiseState(out) : null;
}
function migrateShape(s: any): State | null {
  if (!s || typeof s !== 'object' || !s.company || typeof s.company !== 'object' || !s.activity || typeof s.activity !== 'object') return null;
  // Round 3 inserted the Scope 3 step at index 3: move older states that were on step 3 or later by one.
  const relayout = (x: any): State => (x.layout === 3 ? x : { ...x, layout: 3, step: typeof x.step === 'number' && x.step >= 3 ? x.step + 1 : x.step });
  if (s.v === 2) return relayout(s);
  if (s.v !== 1) return null;
  const map: Record<string, string> = { elec: 'electricity', gas: 'city-gas', diesel: 'diesel-mobile' };
  const prices: Record<string, number | undefined> = {};
  for (const [k, v] of Object.entries(s.prices ?? {})) prices[map[k] ?? k] = v as number;
  return relayout({ ...s, v: 2, country: 'KR', profile: s.profile ?? 'kr-ets4-sar', measures: (s.measures ?? []).map((m: any) => ({ id: m.id, name: m.name, startYear: m.startYear, reductionT: m.reductionT, capex: m.capexMan ?? m.capex ?? 0, saving: m.savingMan ?? m.saving ?? 0 })), prices, helper: undefined });
}
function load(): State | null { try { return migrate(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return null; } }
let S: State = load() ?? { ...blankState(), step: 0 };
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

const C = (): Country => COUNTRIES[S.country] ?? COUNTRIES.KR;
const numLocale = () => ({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' })[L];
const n = (v: number, d = 0) => (Number.isFinite(v) ? v : 0).toLocaleString(numLocale(), { maximumFractionDigits: d, minimumFractionDigits: d });
const money = (v: number) => new Intl.NumberFormat(numLocale(), { style: 'currency', currency: C().currency, notation: 'compact', maximumFractionDigits: 1 }).format(v);
const moneyUnit = () => C().money[L] ?? C().money.en;
const chartScale = () => { const cs = C().chartScale; if (cs) return { div: cs.div, label: cs[L] }; return C().currency === 'KRW' ? (L === 'ko' ? { div: 1e8, label: '억원' } : { div: 1e6, label: 'KRW m' }) : { div: 1e3, label: `${C().currency === 'GBP' ? '£' : '$'}k` }; };
const profile = () => C().profiles[S.profile] ?? C().profiles[C().defaultProfile];
const factors = (): EmissionFactor[] => profile().factors;
const LSUF: Record<Lang, string> = { ko: '', en: 'En', ja: 'Ja', zh: 'Zh' };
/** Localised data field: Korean `key`; other languages `key`+Ja/Zh, falling back to `key`+En, then Korean. */
function loc(o: any, key: string): string {
  if (!o) return '';
  if (L === 'ko') return o[key];
  return o[key + LSUF[L]] ?? o[`${key}En`] ?? o[key];
}
const inLabel = (i: { ko: string[]; en: string[]; ja?: string[]; zh?: string[] }) => (L === 'ko' ? i.ko : L === 'en' ? i.en : i[L] ?? i.en);
const flabel = (f: { label: string; labelEn?: string }) => (loc(f, 'label'));
const scope3Factors = (): Scope3Factor[] => buildScope3Factors(S3DATA, C().id, factors(), profile().gwp ?? '');
const s3state = (): UIScope3 => (S.scope3 ??= { screening: {}, activities: [], spend: [] });
/** Scope 3 rows that can be calculated: amount > 0, factor fits the category; spend rows need a factor and a source. */
function scope3Input(): Scope3Input {
  const st = S.scope3; const fs = scope3Factors();
  if (!st) return { screening: [], activities: [], spend: [] };
  return {
    screening: SCOPE3_CATEGORY_NUMBERS.map((n) => ({ category: n, relevance: st.screening[n]?.relevance ?? 'unknown', reason: st.screening[n]?.reason ?? '' })),
    activities: st.activities.filter((a) => a.amount > 0 && fs.some((f) => f.id === a.factorId && f.categories.includes(a.category))).map((a) => ({ category: a.category, factorId: a.factorId, amount: a.amount })),
    spend: st.spend.filter((x) => x.amount > 0 && x.factor > 0 && x.source.trim() && x.currency.trim()).map((x) => ({ category: x.category, amount: x.amount, currency: x.currency.trim(), kgco2ePerCurrency: x.factor, factorSource: x.source.trim(), factorYear: x.year })),
  };
}
const rule = () => rules.find((r) => r.id === S.ruleId) ?? rules[0];
const rlabel = (r: (typeof rules)[number]) => (loc(r, 'label'));
const rnote = (r: (typeof rules)[number]) => (loc(r, 'note')) ?? '';

/** Activity in factor units; 12 significant digits remove unit-conversion floating noise. */
function calcInputs(): ActivityInput[] {
  return C().inputs.filter((i) => (S.activity[i.factorId] ?? 0) > 0).map((i) => ({ factorId: i.factorId, amount: Number((S.activity[i.factorId] * i.toFactor).toPrecision(12)) }));
}
function spec(): CalculationSpec {
  const c = C();
  return { engineVersion: pkg.version, country: c.id, profile: C().profiles[S.profile] ? S.profile : c.defaultProfile, gwp: profile().gwp ?? '', dataset: { id: c.datasetId, version: c.datasetVersion }, baseYear: S.company.baseYear, inputs: calcInputs(), instruments: instrumentsForCalc(), scope3: scope3Input(), nature: natureSpec() };
}

/** Instruments without UI ids; rows with no amount are ignored. */
function instrumentsForCalc(): Instrument[] {
  return (S.instruments ?? []).filter((i) => Number.isFinite(i.mwh) && i.mwh > 0).map(({ id: _id, ...rest }) => rest);
}
const targetYearOf = (r: TargetRule) => { const ys = targetYearsFor(r, S.company.baseYear); return S.targetYear !== undefined && ys.includes(S.targetYear) ? S.targetYear : r.targetYear; };
const factorValue = (id: string) => factors().find((f) => f.id === id)?.tco2ePerUnit ?? 0;

export function calc() {
  const c = C();
  const inputs = calcInputs();
  const em = computeEmissions(inputs, factors());
  em.lines.forEach((l) => { const f = factors().find((x) => x.id === l.factorId); if (f) l.label = flabel(f); });
  let target = null; let targetError = '';
  try { target = computeTarget(rule(), S.company.baseYear, em.total, targetYearOf(rule())); } catch (e) { targetError = (e as Error).message; }
  const mult = c.money.mult;
  const measures: Measure[] = S.measures.map((m) => ({ id: m.id, name: m.name, startYear: m.startYear, reductionT: m.reductionT, capex: m.capex * mult, annualSaving: m.saving * mult, origin: 'user', scope: m.scope === '3' ? '3' : '1-2' }));
  const measures12 = measures.filter((m) => m.scope !== '3');
  const nzRule = rules.find((r) => r.id === 'sbti-sme-net-zero-2050');
  let longTarget = null;
  if (S.longTerm && nzRule && target && target.targetYear < nzRule.targetYear) { try { longTarget = computeTarget(nzRule, S.company.baseYear, em.total); } catch { longTarget = null; } }
  const milestones = target ? [{ year: target.targetYear, emissions: target.targetEmissions }, ...(longTarget ? [{ year: longTarget.targetYear, emissions: longTarget.targetEmissions }] : [])] : [];
  const path = target ? buildMilestonePathway(target.baseYear, em.total, milestones, measures12, S.growthPct) : null;
  const nearGap = path && target ? Math.max(0, (path.points.find((p) => p.year === target.targetYear)?.plannedPath ?? 0) - target.targetEmissions) : 0;
  const cf = target ? cashflow(measures, cashflowStartYear(target.baseYear, measures), target.targetYear + 5, S.subsidyPct) : [];
  const market = computeMarketBased(em.lines, instrumentsForCalc(), { reportingYear: S.company.baseYear, factorValue });
  const energy = energyBreakdown(em.lines, ENERGY, c.id, { onsiteRenewableMWh: market.onsiteRenewableMWh, purchasedRenewableMWh: market.claimedMWh });
  const s3 = computeScope3(scope3Input(), scope3Factors());
  const allScopes = S.longTerm && S.longTermScope3 && nzRule && s3.total > 0
    ? allScopesNetZero({ baseYear: S.company.baseYear, scope12: em.total, scope3: s3.total, reductionPct: nzRule.reductionPctByBaseYear[String(S.company.baseYear)] ?? 90, targetYear: nzRule.targetYear, measures, bauGrowthPct: S.growthPct })
    : null;
  return { em, target, longTarget, targetError, measures, path, nearGap, cf, be: breakEvenYear(cf), market, energy, s3, allScopes };
}

/** GHG results for the TNFD GHG row (same rule as the verification package: market-based only with instruments). */
function ghgInput(): GhgInput | null {
  const { em, market, s3 } = calc();
  if (!(em.total > 0) && !(s3.total > 0)) return null;
  return { scope1: em.scope1, scope2Location: em.scope2, scope2Market: instrumentsForCalc().length ? market.scope2Market : undefined, scope3: s3.lines.length ? s3.total : null };
}

const ledger = (em = calc().em) => buildLedger(em.lines, factors(), { profile: spec().profile, gwp: profile().gwp ?? '' });

// Reproducibility code: computed asynchronously (Web Crypto) and written into [data-fp] elements.
let fpCache = { key: '', hex: '' };
function fingerprintShort(): string {
  const sp = spec(); const f = factors(); const f3 = scope3Factors();
  const key = canonicalJson(fingerprintPayload(sp, f, f3));
  if (fpCache.key === key) return fpCache.hex.slice(0, 12);
  void computeFingerprint(sp, f, f3).then((fp) => { fpCache = { key, hex: fp.hex }; document.querySelectorAll('[data-fp]').forEach((el) => { el.textContent = fp.short; }); });
  return '';
}
const fpTag = () => { const v = fingerprintShort(); return `<code class="fp" data-fp>${v || T.fp.pending}</code>`; };
async function fingerprintAsync(): Promise<string> { return (await computeFingerprint(spec(), factors(), scope3Factors())).short; }

const toEur = (v?: number) => (v && S.company.eurRate && S.company.eurRate > 0 ? (v * C().money.mult) / S.company.eurRate : undefined);

function questionnaireFacts(fp: string) {
  const { em, target, market, energy, s3 } = calc(); const c = S.company; const prof = profile();
  const rows = ledger(em);
  const boundary = c.boundary ? T.extra.boundaryOpts[c.boundary] : '';
  const facts = buildFacts({
    companyName: c.name, period: T.q.period(c.baseYear), baseYear: c.baseYear, boundary: boundary || undefined, emissions: em,
    market, marketMethod: marketMethodText(market), instrumentsText: instrumentsText(market) || undefined, energy, revenue: c.revenue ? c.revenue * C().money.mult : undefined, turnoverEur: toEur(c.revenue),
    target: target ? { text: `${T.q.targetText(target.baseYear, target.targetYear, target.reductionPct)} (${rlabel(rule())})`, emissions: target.targetEmissions } : undefined,
    factorBasis: `${flabel(prof)} · ${C().dataset}`, gwp: prof.gwp ?? '',
    factorsUsed: rows.map((r) => `${r.factorId}: ${r.factorValue} ${r.factorUnit} (${r.sourceTitle}, ${r.sourceVersion})`).join('; '),
    method: T.q.method(boundary, flabel(prof)), initiatives: S.measures.map((m) => m.name).join('; ') || undefined,
    fingerprint: fp || undefined, tool: T.q.tool(pkg.version),
    scope3: s3, scope3CategoriesText: s3CategoriesText(s3), scope3ScreeningText: s3ScreeningText(s3), scope3MethodText: s3MethodText(s3),
  });
  return { ...facts, ...natureFacts(L, ghgInput()) };
}
type S3Res = ReturnType<typeof calc>['s3'];
const s3CategoriesText = (r: S3Res) => r.categories.filter((c) => c.tco2e !== null).map((c) => T.s3.catsText(c.category, plainNumber(c.tco2e!))).join('; ');
function s3ScreeningText(r: S3Res): string {
  const by = (rel: Relevance) => r.categories.filter((c) => c.relevance === rel).map((c) => (c.reason ? `${c.category} (${c.reason})` : String(c.category))).join(', ');
  return T.s3.screeningText(by('relevant'), by('not-relevant'), by('unknown'));
}
function s3MethodText(r: S3Res): string {
  const methods = [...new Set(r.lines.map((l) => l.method))].map((m) => `${loc(S3DATA.methods[m], 'label')} (${S3DATA.methods[m].ref})`).join('; ');
  const fs = [...new Set(r.lines.map((l) => `${l.factorId}: ${plainNumber(l.factorValue)} ${l.factorUnit}${l.gwp ? `, GWP ${l.gwp}` : ''} (${l.sourceTitle}${l.sourceVersion ? `, ${l.sourceVersion}` : ''}; ${T.status[l.status]})`))].join('; ');
  return T.s3.methodText(`${methods}. ${fs}`);
}

const pct1 = (v: number) => plainNumber(Math.round(v * 1000) / 10);
function marketMethodText(m: ReturnType<typeof calc>['market']): string {
  const types = [...new Set(m.instruments.filter((r) => r.status === 'applied').map((r) => T.s2.types[r.type]))].join(', ');
  const f = [...new Set(m.ledger.map((r) => `${plainNumber(r.factorValue)} tCO2e/MWh`))].join(', ');
  return T.s2.method(types, pct1(m.coveredShare), f);
}
function instrumentsText(m: ReturnType<typeof calc>['market']): string {
  return m.instruments.map((r) => `${T.s2.item(T.s2.types[r.type], plainNumber(r.mwh), r.vintage ? String(r.vintage) : '', r.ref)} — ${T.s2.status[r.status]}`).join('; ');
}

function precheck(): PrecheckItem[] {
  const { em, target, s3 } = calc(); const c = S.company; const sb = S.sbti ?? {};
  const yn = (v?: string) => (v === 'yes' ? true : v === 'no' ? false : undefined);
  return precheckSbtiSme(sbtiSet, {
    scope1: em.scope1, scope2Location: em.scope2, scope2LocationBased: em.lines.some((l) => l.scope === 2),
    employees: c.employees, turnoverEur: toEur(c.revenue), totalAssetsEur: toEur(c.assets),
    flagMandatory: yn(sb.flag), fiOrOilGas: yn(sb.fiOg), sectorSpecific: yn(sb.sector), subsidiaryOfCorporate: yn(sb.subsidiary),
    boundarySelected: !!c.boundary, baseYear: c.baseYear, targetYear: target?.targetYear, reductionPct: target?.reductionPct,
    scope3: { screeningComplete: s3.screeningComplete, answered: s3.categories.filter((x) => x.relevance !== 'unknown').length, calculatedCategories: s3.calculatedCategories, relevantNotCalculated: s3.relevantNotCalculated, total: s3.total },
  });
}
const SUB_LABEL: Record<string, (t: SbtiCriteriaSet['thresholds']) => string> = {
  employees: (t) => T.sb.sub.employees(t.employeesMax), turnover: (t) => T.sb.sub.turnover(t.turnoverEurMax), assets: (t) => T.sb.sub.assets(t.assetsEurMax), flag: () => T.sb.sub.flag(),
  screened: () => T.s3.sb.screened, measured: () => T.s3.sb.measured, commit: () => T.s3.sb.commit, recalc: () => T.s3.sb.recalc,
};
const stBadge = (s: string) => `<span class="st st--${s === 'met' ? 'verified' : s === 'not-met' ? 'bad' : 'partial'}">${T.sb.status[s]}</span>`;

function precheckPanel(): string {
  const items = precheck(); const sb = S.sbti ?? {};
  const sel = (k: keyof typeof T.sb.qs) => `<label>${T.sb.qs[k]}<select data-bind="sbti.${k}">${Object.entries(T.sb.opt).map(([v, l]) => `<option value="${v}" ${(sb[k] ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const rows = items.map((it) => `<tr data-crit="${it.id}" data-status="${it.status}"><td>${esc(loc(it, 'label'))}${it.sub ? `<ul class="sub">${it.sub.map((x) => `<li>${stBadge(x.status)} ${esc(SUB_LABEL[x.id](sbtiSet.thresholds))} <span class="src">${esc(x.observed)}</span></li>`).join('')}</ul>` : ''}</td><td>${stBadge(it.status)}</td><td class="tab">${esc(it.observed)}</td><td class="src">${esc(it.ref)}</td></tr>`).join('');
  const src = Object.values(sbtiSet.sources).map((x) => `<a href="${x.url}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a> (${esc(x.version ?? '')})`).join(' · ');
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
    ${rows.map((r) => `<tr><td>${esc(r.label)}<div class="cell-help">${esc(r.factorId)}</div></td><td>Scope&nbsp;${r.scope}</td><td class="tab formula">${esc(r.formula)}</td><td>${esc(r.gwp)}</td><td><span class="st st--${r.factorStatus}">${T.status[r.factorStatus]}</span></td><td class="src"><a href="${r.sourceUrl}" target="_blank" rel="noopener noreferrer">${esc(r.sourceTitle)}</a><br>${esc(r.sourceVersion)}</td></tr>`).join('')}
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
  const res = await verifyPackage(data, prof ? { factors: prof.factors, engineVersion: pkg.version, dataset: { id: country.datasetId, version: country.datasetVersion }, scope3Factors: buildScope3Factors(S3DATA, country.id, prof.factors, prof.gwp ?? '') } : undefined);
  if (res.errors[0] === 'schema' || res.errors[0] === 'incomplete') { alert(T.vp.bad); return; }
  const notes: string[] = [];
  if (!prof) notes.push(T.vp.noProfile);
  if (res.current?.engineChanged) notes.push(T.vp.engineChanged(data.calculation.engineVersion, pkg.version));
  if (res.current?.datasetChanged) notes.push(T.vp.datasetChanged(`${data.calculation.dataset.id} ${data.calculation.dataset.version}`, `${country.datasetId} ${country.datasetVersion}`));
  const nNote = natureDatasetNote(data.calculation.nature?.datasets, L === 'ko' ? 'ko' : 'en'); if (nNote) notes.push(nNote);
  const meta = [data.company?.name ? `${T.vp.company}: ${esc(data.company.name)}` : '', `${T.vp.created}: ${esc(String(data.createdAt ?? ''))}`, `${esc(data.calculation.country)} · ${esc(data.calculation.profile)} · ${esc(data.calculation.dataset?.id ?? '')} ${esc(data.calculation.dataset?.version ?? '')} · v${esc(data.calculation.engineVersion ?? '')}`].filter(Boolean).join(' · ');
  verifyState = { res, stated: String(data.fingerprint?.hex ?? '').slice(0, 12), recomputed: res.current?.fingerprint.slice(0, 12) ?? '', meta, note: notes.join(' ') };
  render();
  document.getElementById('verify-result')?.scrollIntoView({ block: 'start' });
}

async function saveVerificationPackage() {
  await natureEnsureGeo();
  const p = await buildVerificationPackage({ spec: spec(), factors: factors(), scope3Factors: scope3Factors(), createdAt: new Date().toISOString(), app: { name: 'KYNES Net-Zero Roadmap', version: pkg.version, url: 'https://github.com/kynes-institute/netzero-roadmap' }, company: { name: S.company.name || undefined, sector: S.company.sector || undefined } });
  downloadText(JSON.stringify(p, null, 2), 'application/json', fileName(T.vp.file, 'json'));
}

async function saveXlsx() {
  const fp = await fingerprintAsync();
  const { em, market, energy, s3 } = calc(); const facts = questionnaireFacts(fp);
  const fb = [...new Set(market.ledger.map((r) => `${plainNumber(r.factorValue)} tCO2e/MWh`))].join(', ');
  const eSources = Object.values(ENERGY.sources).map((x) => `${x.title} (${x.version ?? ''}) ${x.url}`);
  const extra = [
    ledgerSheet(ledger(em), T, { meta: T.lg.meta(flabel(profile()), profile().gwp ?? '', C().dataset, pkg.version), fp, total: em.total, s3: s3.lines, s3Total: s3.total }),
    instrumentSheet(market, T, (x) => T.s2.types[x], [T.s2.zero, T.s2.fallback(fb), T.s2.revision]),
    energySheet(energy, T, eSources),
    scope3Sheet(s3, S3DATA.categories, T, L, s3Notes()),
    ...QUESTIONNAIRES.map((d) => ({ name: loc(d, 'sheet'), rows: questionnaireSheet(d, fillQuestionnaire(d, facts, L, { currency: C().currency }), T, L, fp) })),
    { name: T.sb.sheet, rows: precheckSheet(precheck(), T, L, sbtiSet, (id) => SUB_LABEL[id](sbtiSet.thresholds)) },
  ];
  await downloadXlsx(S, calc(), T, fileName(T.csv.xfile, 'xlsx'), extra);
}

async function saveLedgerCsv() {
  const fp = await fingerprintAsync();
  const { em, s3 } = calc();
  downloadText(ledgerCsv(ledger(em), T, { meta: T.lg.meta(flabel(profile()), profile().gwp ?? '', C().dataset, pkg.version), fp, total: em.total, s3: s3.lines, s3Total: s3.total }), 'text/csv;charset=utf-8', fileName(T.lg.file, 'csv'));
}

function scope2Panel(full = false): string {
  const { market: m } = calc();
  const t = T.s2;
  const fbFactor = [...new Set(m.ledger.map((r) => `${plainNumber(r.factorValue)} tCO2e/MWh`))].join(', ');
  const rows = m.instruments.map((r) => `<tr data-ins-status="${r.status}"><td>${esc(t.types[r.type])}</td><td class="r tab">${n(r.mwh, 3)}</td><td>${r.vintage ?? '—'}</td><td>${esc(r.ref || '—')}</td><td><span class="st st--${r.status === 'applied' ? 'verified' : r.status === 'onsite' ? 'partial' : 'bad'}">${t.status[r.status]}</span></td><td class="r tab">${n(r.claimedMWh, 3)}</td><td class="src">${r.flags.map((f) => esc(t.flags[f])).join('<br>') || '—'}</td></tr>`).join('');
  return `<div class="s2-summary" id="scope2-market">
    <dl class="vlist"><dt>${t.loc}</dt><dd data-s2="location"><strong>${n(m.scope2Location, 1)}</strong> tCO2e</dd><dt>${t.mkt}</dt><dd data-s2="market"><strong>${n(m.scope2Market, 1)}</strong> tCO2e</dd>
    <dt>${t.grid}</dt><dd>${n(m.gridMWh, 3)} MWh</dd><dt>${t.covered}</dt><dd>${n(m.claimedMWh, 3)} MWh (${pct1(m.coveredShare)}%)</dd>${m.onsiteRenewableMWh ? `<dt>${t.onsite}</dt><dd>${n(m.onsiteRenewableMWh, 3)} MWh</dd>` : ''}</dl>
    ${full && rows ? `<div class="table-wrap"><table class="table" id="instrument-table"><thead><tr><th>${t.th.type}</th><th class="r">${t.th.mwh}</th><th>${t.th.vintage}</th><th>${t.th.ref}</th><th>${t.th.status}</th><th class="r">${t.th.claimed}</th><th>${t.th.flags}</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
    <p class="src">${esc(t.zero)} ${esc(t.fallback(fbFactor))}</p><p class="src">${esc(t.revision)}</p></div>`;
}

function energyTable(): string {
  const { energy: e } = calc(); const t = T.ener;
  const v = (x: number | null) => (x === null ? `<span class="na">${t.na}</span>` : n(x, 3));
  const row = (label: string, r: { renewable: number | null; nonRenewable: number | null; total: number | null }) => `<tr><td>${label}</td><td class="r tab">${v(r.renewable)}</td><td class="r tab">${v(r.nonRenewable)}</td><td class="r tab">${v(r.total)}</td></tr>`;
  return `<div class="table-wrap"><table class="table" id="energy-table"><thead><tr><th>${t.th.item}</th><th class="r">${t.th.ren}</th><th class="r">${t.th.non}</th><th class="r">${t.th.total}</th></tr></thead><tbody>${row(t.elec, e.electricity)}${row(t.fuels, e.fuels)}${row(t.total, e.total)}</tbody></table></div>`;
}

function energyLedger(): string {
  const { energy: e } = calc(); const rows = e.rows.filter((r) => r.formula && r.unit !== 'MWh');
  if (!rows.length) return '';
  const src = [...new Set((ENERGY.fuels[C().id] ?? []).filter((f) => rows.some((r) => r.factorId === f.factorId) && f.source).map((f) => f.source))].map((k) => ENERGY.sources[k]).filter(Boolean);
  return `<h3>${T.ener.ledgerH}</h3><div class="table-wrap"><table class="table table--ledger" id="energy-ledger"><tbody>${rows.map((r) => `<tr><td>${esc(r.factorId)}</td><td class="tab formula">${esc(r.formula)}</td></tr>`).join('')}</tbody></table></div>
    <p class="src">${T.ener.src}: ${src.map((x) => `<a href="${x.url}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a> (${esc(x.version ?? '')})`).join(' · ')}</p>`;
}

function marketLedger(): string {
  const { market: m } = calc();
  if (!m.ledger.length) return '';
  return `<h3>${T.s2.ledgerH}</h3><div class="table-wrap"><table class="table table--ledger" id="market-ledger"><tbody>${m.ledger.map((r) => `<tr><td>${esc(r.label)}<div class="cell-help">${esc(r.factorId)}</div></td><td class="tab formula">${esc(r.formula)}</td></tr>`).join('')}</tbody></table></div>`;
}

function instrumentRegister(): string {
  const t = T.s2; const list = S.instruments ?? [];
  const rows = list.map((ins, i) => `<tr><td><select data-ins="${i}" data-k="type" aria-label="${t.th.type}">${INSTRUMENT_TYPES.map((x) => `<option value="${x}" ${x === ins.type ? 'selected' : ''}>${esc(t.types[x])}</option>`).join('')}</select></td>
    <td class="r"><input type="number" min="0" step="any" class="num-input" data-ins="${i}" data-k="mwh" value="${Number.isFinite(ins.mwh) && ins.mwh ? ins.mwh : ''}" aria-label="${t.th.mwh}"></td>
    <td><input type="number" min="2000" max="2100" step="1" class="num-input sm" data-ins="${i}" data-k="vintage" value="${ins.vintage ?? ''}" aria-label="${t.th.vintage}"></td>
    <td><input class="txt-input" data-ins="${i}" data-k="ref" value="${esc(ins.ref ?? '')}" aria-label="${t.th.ref}"></td>
    <td class="c">${ins.type === 'onsite' ? '—' : `<input type="checkbox" data-ins="${i}" data-k="qualityConfirmed" ${ins.qualityConfirmed ? 'checked' : ''} aria-label="${t.th.confirmed}">`}</td>
    <td class="c">${ins.type === 'onsite' ? `<input type="checkbox" data-ins="${i}" data-k="certificatesRetained" ${ins.certificatesRetained ? 'checked' : ''} aria-label="${t.th.retained}">` : '—'}</td>
    <td><input class="txt-input" data-ins="${i}" data-k="note" value="${esc(ins.note ?? '')}" aria-label="${t.th.note}"></td>
    <td><button class="icon-btn" data-del-ins="${i}" aria-label="${t.del}">${t.del}</button></td></tr>`).join('');
  return `<section class="card register" id="instrument-register"><h2>${t.h}</h2><p class="hint">${t.hint}</p><p class="hint">${t.quality}</p>
    <div class="table-wrap"><table class="table table--form"><thead><tr><th>${t.th.type}</th><th class="r">${t.th.mwh}</th><th>${t.th.vintage}</th><th>${t.th.ref}</th><th>${t.th.confirmed}</th><th>${t.th.retained}</th><th>${t.th.note}</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="8" class="empty">${t.empty}</td></tr>`}</tbody></table></div>
    <div class="form form--inline"><button class="btn" data-act="add-ins">${t.add}</button></div>
    ${calc().em.total ? scope2Panel(true) : ''}</section>`;
}


const s3src = () => Object.values(S3DATA.sources).map((x) => `<a href="${x.url}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a> (${esc(x.version ?? '')})`).join(' · ');
const s3cat = (n: number) => S3DATA.categories.find((c) => c.n === n)!;
const s3name = (n: number) => { const c = s3cat(n); return loc(c, 'name'); };
function s3Notes(): string[] {
  const out = [T.s3.screenHint, T.s3.totalNote, T.s3.gwpNote];
  if (S3DATA.proxies[C().id]) out.push(T.s3.proxyNote);
  out.push(`${T.tg.source}: ${Object.values(S3DATA.sources).map((x) => `${x.title} (${x.version ?? ''}) ${x.url}`).join('; ')}`);
  return out;
}

/** Screening table for the 15 categories; `form` adds inputs (step 3), otherwise read-only (report). */
function scope3Screening(form: boolean): string {
  const { s3 } = calc(); const t = T.s3; const st = S.scope3?.screening ?? {};
  const rows = s3.categories.map((c) => {
    const cat = s3cat(c.category);
    const rel = form
      ? `<select data-s3scr="${c.category}" data-k="relevance" aria-label="${esc(`${t.th.rel} · ${t.catLabel(c.category)}`)}">${RELEVANCE.map((r) => `<option value="${r}" ${r === c.relevance ? 'selected' : ''}>${t.rel[r]}</option>`).join('')}</select>`
      : `<span class="st st--${c.relevance === 'relevant' ? 'verified' : c.relevance === 'not-relevant' ? 'partial' : 'bad'}">${t.rel[c.relevance]}</span>`;
    const reason = form ? `<input class="txt-input" data-s3scr="${c.category}" data-k="reason" value="${esc(st[c.category]?.reason ?? '')}" aria-label="${esc(`${t.th.reason} · ${t.catLabel(c.category)}`)}">` : esc(c.reason || '—');
    return `<tr data-s3cat="${c.category}" data-rel="${c.relevance}"><td class="tab">${c.category}</td><td><div class="cell-title">${esc(s3name(c.category))}</div><div class="cell-help">${t.stream[cat.stream]}</div></td>
      <td class="small">${esc(loc(cat, 'description'))}</td><td>${rel}</td><td>${reason}</td>
      <td class="r tab" data-s3t>${c.tco2e === null ? '—' : n(c.tco2e, 3)}</td><td class="src">${c.flags.map((f) => esc(t.flags[f])).join('<br>') || '—'}</td></tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="table table--s3" id="s3-screening"><thead><tr><th>${t.th.n}</th><th>${t.th.name}</th><th>${t.th.desc}</th><th>${t.th.rel}</th><th>${t.th.reason}</th><th class="r">${t.th.t}</th><th>${t.th.flags}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function scope3Summary(): string {
  const { s3 } = calc(); const t = T.s3;
  const list = (xs: number[]) => (xs.length ? xs.join(', ') : t.none);
  return `<dl class="vlist" id="s3-summary"><dt>${t.total}</dt><dd data-s3="total"><strong>${n(s3.total, 3)}</strong> tCO2e</dd>
    <dt>${t.calculated}</dt><dd data-s3="calculated">${list(s3.calculatedCategories)}</dd><dt>${t.relevantMissing}</dt><dd data-s3="missing">${list(s3.relevantNotCalculated)}</dd>
    <dt>${t.screened}</dt><dd data-s3="screened">${s3.categories.filter((c) => c.relevance !== 'unknown').length}/15</dd></dl><p class="src">${esc(t.totalNote)}</p>`;
}

function scope3Ledger(): string {
  const { s3 } = calc();
  if (!s3.lines.length) return '';
  return `<h3>${T.s3.ledgerH}</h3><div class="table-wrap"><table class="table table--ledger" id="s3-ledger"><thead><tr><th>${T.lg.th.src}</th><th>${T.lg.th.scope}</th><th>${T.lg.th.formula}</th><th>${T.lg.th.gwp}</th><th>${T.lg.th.status}</th><th>${T.lg.th.source}</th></tr></thead><tbody>
    ${s3.lines.map((l) => `<tr><td>${esc(l.label)}<div class="cell-help">${esc(l.factorId)} · ${esc(loc(S3DATA.methods[l.method], 'label'))}</div></td><td>Scope&nbsp;3 · ${l.category}</td><td class="tab formula">${esc(l.formula)}</td><td>${esc(l.gwp || '—')}</td><td><span class="st st--${l.status === 'verified' ? 'verified' : l.status === 'user' || l.status === 'proxy' ? 'bad' : 'partial'}">${T.status[l.status]}</span></td><td class="src">${l.sourceUrl ? `<a href="${l.sourceUrl}" target="_blank" rel="noopener noreferrer">${esc(l.sourceTitle)}</a>` : esc(l.sourceTitle)}<br>${esc(l.sourceVersion)}${l.ref ? `<br>${esc(l.ref)}` : ''}</td></tr>`).join('')}
  </tbody></table></div><p class="src">${T.s3.methodSrc}: ${[...new Set(s3.lines.map((l) => S3DATA.methods[l.method].ref))].map(esc).join(' · ')}</p>`;
}

function viewScope3(): string {
  const t = T.s3; const st = s3state(); const fs = scope3Factors();
  const cats = [...new Set(fs.flatMap((f) => f.categories))].sort((a, b) => a - b);
  const catOpts = (sel: number, list: number[]) => list.map((c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${c}. ${esc(s3name(c))}</option>`).join('');
  const actRows = st.activities.map((a, i) => {
    const opts = fs.filter((f) => f.categories.includes(a.category));
    const f = opts.find((x) => x.id === a.factorId);
    const t3 = f && a.amount > 0 ? a.amount * f.tco2ePerUnit : null;
    return `<tr data-s3row="${i}"><td><select data-s3a="${i}" data-k="category" aria-label="${t.ath.cat}">${catOpts(a.category, cats)}</select></td>
      <td><select data-s3a="${i}" data-k="factorId" aria-label="${t.ath.factor}">${opts.map((x) => `<option value="${x.id}" ${x.id === a.factorId ? 'selected' : ''}>${esc(flabel(x))}${x.method === 'fuel-based' ? ` · ${esc(loc(S3DATA.methods['fuel-based'], 'label'))}` : ''}</option>`).join('')}</select></td>
      <td class="r"><input type="number" min="0" step="any" class="num-input" data-s3a="${i}" data-k="amount" value="${a.amount || ''}" aria-label="${t.ath.amount}"></td><td>${esc(f?.unit ?? '')}</td>
      <td class="r tab">${t3 === null ? '—' : n(t3, 3)}</td><td><button class="icon-btn" data-del-s3a="${i}" aria-label="${t.del}">${t.del}</button></td></tr>
      <tr class="s3-src" data-s3src="${i}"><td></td><td colspan="5" class="src">${f ? `${plainNumber(f.tco2ePerUnit)} tCO2e/${esc(f.unit)} · <span class="st st--${f.status === 'verified' ? 'verified' : f.status === 'proxy' ? 'bad' : 'partial'}">${T.status[f.status]}</span><br><a href="${f.source.url}" target="_blank" rel="noopener noreferrer">${esc(f.source.title)}</a> (${esc(f.source.version ?? '')})<br>${esc(f.ref)}${f.note || f.noteEn ? `<br>${esc((loc(f, 'note')) ?? f.note ?? '')}` : ''}` : '—'}</td></tr>`;
  }).join('');
  const spendRows = st.spend.map((x, i) => {
    const ok = x.amount > 0 && x.factor > 0 && x.source.trim() && x.currency.trim();
    return `<tr data-s3srow="${i}"><td><select data-s3s="${i}" data-k="category" aria-label="${t.sth.cat}">${catOpts(x.category, [...SCOPE3_CATEGORY_NUMBERS])}</select></td>
      <td class="r"><input type="number" min="0" step="any" class="num-input" data-s3s="${i}" data-k="amount" value="${x.amount || ''}" aria-label="${t.sth.amount}"></td>
      <td><input class="txt-input sm" data-s3s="${i}" data-k="currency" value="${esc(x.currency)}" aria-label="${t.sth.currency}"></td>
      <td class="r"><input type="number" min="0" step="any" class="num-input" data-s3s="${i}" data-k="factor" value="${x.factor || ''}" aria-label="${t.sth.factor}"></td>
      <td><input class="txt-input" data-s3s="${i}" data-k="source" value="${esc(x.source)}" aria-label="${t.sth.source}"></td>
      <td><input type="number" min="1990" max="2100" step="1" class="num-input sm" data-s3s="${i}" data-k="year" value="${x.year ?? ''}" aria-label="${t.sth.year}"></td>
      <td class="r tab">${ok ? n((x.amount * x.factor) / 1000, 3) : '—'}</td><td><button class="icon-btn" data-del-s3s="${i}" aria-label="${t.del}">${t.del}</button></td></tr>`;
  }).join('');
  return `${head()}
  <section class="card s3" id="s3-screen"><h2>${t.screenH}</h2><p class="hint">${t.screenHint}</p>
    <details class="criteria"><summary>${t.criteriaH}</summary><ul class="small">${S3DATA.screeningCriteria.items.map((c) => `<li>${esc(loc(c, 'label'))}</li>`).join('')}</ul><p class="src">${esc(S3DATA.screeningCriteria.ref)}</p></details>
    ${scope3Screening(true)}</section>
  <section class="card s3" id="s3-activities"><h2>${t.actH}</h2><p class="hint">${t.actHint}</p>${S3DATA.proxies[C().id] ? `<p class="warn">${t.proxyNote}</p>` : ''}
    <div class="table-wrap"><table class="table table--form"><thead><tr><th>${t.ath.cat}</th><th>${t.ath.factor}</th><th class="r">${t.ath.amount}</th><th>${t.ath.unit}</th><th class="r">${t.ath.t}</th><th></th></tr></thead><tbody>${actRows || `<tr><td colspan="6" class="empty">${t.emptyAct}</td></tr>`}</tbody></table></div>
    <div class="form form--inline"><button class="btn" data-act="add-s3a">${t.add}</button></div><p class="src">${t.incomplete}</p></section>
  <section class="card s3" id="s3-spend"><h2>${t.spendH}</h2><p class="hint">${t.spendHint}</p>
    <div class="table-wrap"><table class="table table--form"><thead><tr><th>${t.sth.cat}</th><th class="r">${t.sth.amount}</th><th>${t.sth.currency}</th><th class="r">${t.sth.factor}</th><th>${t.sth.source}</th><th>${t.sth.year}</th><th class="r">${t.sth.t}</th><th></th></tr></thead><tbody>${spendRows || `<tr><td colspan="8" class="empty">${t.emptySpend}</td></tr>`}</tbody></table></div>
    <div class="form form--inline"><button class="btn" data-act="add-s3s">${t.addSpend}</button></div><p class="src">${t.spendIncomplete}</p></section>
  <section class="card s3" id="s3-result"><h2>${t.sumH}</h2>${scope3Summary()}${scope3Ledger()}<p class="src">${T.tg.source}: ${s3src()}</p></section>`;
}

const head = () => `<div class="step-head"><div class="step-meta"><span class="step-count">${T.stepCount(S.step, T.steps.length - 1)}</span>${S.isSample ? `<span class="badge badge--sample">${esc(T.sampleBadge(S.company.name))}</span>` : ''}</div><h1 class="step-title">${T.stepTitle[S.step]}</h1><p class="step-desc">${T.stepDesc[S.step]}</p></div>`;
const card = (label: string, value: string, sub = '') => `<div class="kpi"><div class="kpi__label">${label}</div><div class="kpi__value">${value}</div>${sub ? `<div class="kpi__sub">${sub}</div>` : ''}</div>`;

function viewStart(): string {
  const H = HOME[L];
  const li = (xs: string[]) => `<ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const ns = natureState(); const nHas = ns.sites.length > 0 || ns.register.length > 0;
  return `<section class="home-hero"><p class="eyebrow">${H.eyebrow}</p><h1>${T.appName}</h1><p class="lead">${H.lead}</p></section>
  <section class="home-tracks" aria-labelledby="home-tracks-h"><h2 id="home-tracks-h" class="sr-only">${H.tracksH}</h2>
    <article class="track-card" id="track-roadmap"><h3>${H.roadmap.h}</h3>${li(H.roadmap.lines)}
      <div class="actions"><button class="btn btn--primary" data-act="sample">${H.roadmap.sample}</button><button class="btn" data-act="new">${H.roadmap.new}</button>${load() && !S.isSample ? `<button class="btn btn--ghost" data-act="resume">${H.roadmap.resume}</button>` : ''}</div></article>
    <article class="track-card track-card--nature" id="track-nature"><h3>${H.nature.h}</h3>${li(H.nature.lines)}
      <div class="actions"><button class="btn btn--primary" data-home-nature="sample">${H.nature.sample}</button><button class="btn" data-home-nature="open">${nHas ? H.nature.resume : H.nature.new}</button></div></article>
  </section>
  <section class="home-info"><div class="home-col"><h2>${H.needH}</h2>${li(H.need)}</div><div class="home-col"><h2>${H.getH}</h2>${li(H.get)}</div>
    <div class="home-col home-col--privacy"><h2>${H.privacyH}</h2>${li(H.privacy)}</div></section>
  <p class="countries">${T.start.countries}: ${countryList().map((c) => `<span class="pill">${loc(c, 'name')}</span>`).join(' ')}</p>
  <section class="foot-note">${T.start.foot}</section>`;
}

function viewCompany(): string {
  const c = S.company; const co = C();
  return `${head()}<div class="form card">
    <label>${T.company.country}<select data-bind="country">${countryList().map((x) => `<option value="${x.id}" ${x.id === S.country ? 'selected' : ''}>${loc(x, 'name')}</option>`).join('')}</select></label>
    <label>${T.company.name}<input data-bind="company.name" value="${esc(c.name)}" placeholder="${esc(T.company.namePh)}"></label>
    <label>${T.company.sector}<input data-bind="company.sector" value="${esc(c.sector)}" placeholder="${esc(T.company.sectorPh)}"></label>
    <label>${T.company.sites}<input type="number" min="1" data-bind="company.sites" value="${c.sites}"></label>
    <label>${T.company.baseYear}<select data-bind="company.baseYear">${BASE_YEARS.map((y) => `<option ${y === c.baseYear ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
    <label>${T.company.profile}<select data-bind="profile">${Object.entries(co.profiles).map(([id, p]) => `<option value="${id}" ${id === S.profile ? 'selected' : ''}>${esc(flabel(p))}</option>`).join('')}</select></label>
  </div><p class="hint">${T.company.hint}</p>${packNote()}
  <section class="card extra"><h2>${T.extra.h}</h2><p class="hint">${T.extra.hint}</p><div class="form">
    <label>${T.extra.boundary}<select data-bind="company.boundary">${Object.entries(T.extra.boundaryOpts).map(([v, l]) => `<option value="${v}" ${(c.boundary ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${optNum('company.employees', T.extra.employees, c.employees)}
    ${optNum('company.revenue', T.extra.revenue(moneyUnit()), c.revenue)}
    ${optNum('company.assets', T.extra.assets(moneyUnit()), c.assets)}
    ${optNum('company.eurRate', T.extra.eurRate(co.currency), c.eurRate)}
  </div><p class="hint">${T.extra.s2mHint}</p></section>`;
}
const optNum = (bind: string, label: string, v: number | undefined) => `<label>${label}<input type="number" min="0" step="any" data-bind="${bind}" value="${v ?? ''}"></label>`;

/** Country pack status note (e.g. China: partly verified, reuse terms unclear). */
function packNote(): string {
  const c = C(); if (!c.packNote) return '';
  const st = c.packStatus ?? 'complete';
  return `<p class="${st === 'partial' ? 'warn' : 'hint'}" id="pack-note" data-pack="${st}"><strong>${T.loc.packH}: ${T.loc.packStatus[st]}</strong> ${esc(c.packNote[L] ?? c.packNote.en ?? '')}</p>`;
}
function viewEnergy(): string {
  const f = factors();
  return `${head()}<p class="hint">${T.energy.hint(S.company.baseYear)}</p>${packNote()}
  <div class="table-wrap"><table class="table table--form"><thead><tr><th>${T.energy.item}</th><th class="r">${T.energy.amount}</th><th>${T.energy.unit}</th><th>${T.energy.factor}</th></tr></thead><tbody>
  ${C().inputs.map((i) => { const fac = f.find((x) => x.id === i.factorId)!; const [label, help] = inLabel(i); return `<tr><td><div class="cell-title">${label}</div><div class="cell-help">${help}</div></td>
    <td class="r"><input type="number" min="0" step="any" class="num-input" data-act-input="${i.factorId}" value="${S.activity[i.factorId] ?? ''}" aria-label="${esc(label)}"></td><td>${i.unit}</td>
    <td class="src">${fac.tco2ePerUnit} tCO2e/${fac.unit} · <span class="st st--${fac.status}">${T.status[fac.status]}</span><br><a href="${fac.source.url}" target="_blank" rel="noopener noreferrer">${esc(fac.source.title)}</a></td></tr>`; }).join('')}
  </tbody></table></div>
  ${instrumentRegister()}`;
}

function viewEmissions(): string {
  const { em } = calc();
  if (!em.total) return `${head()}<p class="empty">${T.em.empty}</p>`;
  const items = [...em.lines].sort((a, b) => b.tco2e - a.tco2e).map((l) => ({ label: l.label, value: l.tco2e, tag: `Scope ${l.scope}` }));
  const top = items[0];
  return `${head()}<div class="kpis">${card(T.em.total, `${n(em.total)} <small>tCO2e</small>`, T.em.yearScope(S.company.baseYear))}${card(T.em.s1, `${n(em.scope1)} <small>tCO2e</small>`, `${n((em.scope1 / em.total) * 100)}%`)}${card(T.em.s2, `${n(em.scope2)} <small>tCO2e</small>`, `${n((em.scope2 / em.total) * 100)}% · ${T.s2.mkt} ${n(calc().market.scope2Market)} t`)}${card(T.em.top, esc(top.label.split(' (')[0]), `${n((top.value / em.total) * 100)}%`)}</div>
  <div class="panel"><div class="panel__head"><span>${T.em.bySource}</span></div>${hbar(items, { unit: 'tCO2e', aria: T.loc.ariaBySource('tCO2e') })}</div>
  <section class="card energy" id="energy-mwh"><h2>${T.ener.h}</h2><p class="hint">${T.ener.hint}</p>${energyTable()}</section>
  ${em.warnings.length ? `<p class="warn">${esc(T.em.warn(em.warnings.map((id) => { const f = factors().find((x) => x.id === id); return f ? flabel(f) : id; }).join(', ')))}</p>` : ''}`;
}

function viewTarget(): string {
  const { em, target, targetError } = calc();
  const r = rule();
  const nz = rules.find((x) => x.id === 'sbti-sme-net-zero-2050');
  const lt = S.longTerm && nz ? (() => { try { return computeTarget(nz, S.company.baseYear, em.total); } catch { return null; } })() : null;
  const years = targetYearsFor(r, S.company.baseYear); const ty = targetYearOf(r);
  return `${head()}<div class="form card"><label>${T.tg.rule}<select data-bind="ruleId">${rules.filter((x) => x.targetYear <= 2030).map((x) => `<option value="${x.id}" ${x.id === S.ruleId ? 'selected' : ''}>${esc(rlabel(x))}</option>`).join('')}</select></label>
  ${years.length > 1 ? `<label>${T.tg2.year}<select data-bind="targetYear">${years.map((y) => `<option ${y === ty ? 'selected' : ''}>${y}</option>`).join('')}</select></label>` : ''}</div>
  ${years.length > 1 ? `<p class="hint">${T.tg2.yearHint}</p>` : ''}
  ${target ? `<div class="kpis kpis--3">${card(T.tg.base, `${n(em.total)} <small>tCO2e</small>`, String(target.baseYear))}${card(T.tg.rate, `${target.reductionPct}%`, target.confirmed ? T.tg.confirmed : `<span class="st st--partial">${T.tg.toConfirm}</span>`)}${card(T.tg.targetAt(target.targetYear), `${n(target.targetEmissions)} <small>tCO2e</small>`, T.tg.need(n(em.total - target.targetEmissions)))}</div>` : `<p class="warn">${esc(targetError)}</p>`}
  <p class="hint">${esc(rnote(r))}</p><p class="src">${T.tg.source}: <a href="${r.source.url}" target="_blank" rel="noopener noreferrer">${esc(r.source.title)}</a> (${esc(r.source.version ?? '')})</p><p class="src" id="sbti-version">${esc(T.tg2.std)}</p>
  ${nz ? `<div class="card longterm"><label class="check"><input type="checkbox" data-bind="longTerm" ${S.longTerm ? 'checked' : ''}> ${T.tg.longToggle}</label>
    ${lt ? `<p>${T.tg.longLine(lt.targetYear, n(lt.targetEmissions), lt.reductionPct)}</p>` : ''}
    ${S.longTerm && calc().s3.total > 0 ? `<label class="check"><input type="checkbox" data-bind="longTermScope3" ${S.longTermScope3 ? 'checked' : ''}> ${T.s3.longToggle}</label><p class="hint">${esc(T.s3.longHint)}</p>${calc().allScopes ? `<p id="s3-longline">${T.s3.longLine(nz.targetYear, n(calc().allScopes!.targetEmissions), n(calc().allScopes!.base))}</p>` : ''}` : ''}
    <p class="hint">${esc(rnote(nz))}</p><p class="src">${T.tg.source}: <a href="${nz.source.url}" target="_blank" rel="noopener noreferrer">${esc(nz.source.title)}</a> (${esc(nz.source.version ?? '')})</p></div>` : ''}
  ${em.total ? precheckPanel() : ''}`;
}

function viewMeasures(): string {
  const tpl = (measureTemplates as { templates: { id: string; name: string; nameEn: string; category: string; categoryEn: string }[] }).templates;
  const mu = moneyUnit();
  const rows = S.measures.map((m, i) => { const pb = simplePayback(m.capex, m.saving), pb2 = simplePayback(m.capex, m.saving, S.subsidyPct);
    return `<tr><td><input class="txt-input" data-m="${i}" data-k="name" value="${esc(m.name)}" aria-label="${T.ms.col.name}"><span class="badge badge--user">${T.ms.user}</span></td>
      <td class="r"><input type="number" class="num-input sm" data-m="${i}" data-k="startYear" value="${m.startYear}" min="${firstMeasureYear(S.company.baseYear)}" step="1" aria-label="${T.ms.col.start}" aria-describedby="ms-start-rule"></td>
      <td class="r"><input type="number" class="num-input sm" data-m="${i}" data-k="reductionT" value="${m.reductionT}" aria-label="${T.ms.col.red}"></td>
      <td class="r"><input type="number" class="num-input" data-m="${i}" data-k="capex" value="${m.capex}" aria-label="${esc(T.ms.col.capex(mu))}"></td>
      <td class="r"><input type="number" class="num-input" data-m="${i}" data-k="saving" value="${m.saving}" aria-label="${esc(T.ms.col.saving(mu))}"></td>
      <td><select data-m="${i}" data-k="scope" aria-label="${T.s3.measureScope}">${(['1-2', '3'] as const).map((v) => `<option value="${v}" ${(m.scope ?? '1-2') === v ? 'selected' : ''}>${T.s3.scopeOpt[v]}</option>`).join('')}</select></td>
      <td class="r tab">${pb === null ? '–' : n(pb, 1)}</td><td class="r tab strong">${pb2 === null ? '–' : n(pb2, 1)}</td>
      <td><button class="icon-btn" data-del="${i}" aria-label="${T.ms.del}">${T.ms.del}</button></td></tr>`; }).join('');
  const fy = firstMeasureYear(S.company.baseYear);
  return `${head()}<p class="hint">${T.ms.hint}</p><p class="hint" id="ms-start-rule">${T.ms.startRule(fy, S.company.baseYear)}</p>
  ${startNotice ? `<p class="notice" role="status" id="ms-start-note">${esc(T.ms.startAdjusted(startNotice.year, startNotice.names.map((x) => x || T.ms.newName).join(', ')))}</p>` : ''}
  <div class="form form--inline"><label>${T.ms.subsidy}<input type="number" min="0" max="100" data-bind="subsidyPct" value="${S.subsidyPct}"></label>
  <label>${T.ms.addTpl}<select data-act-add><option value="">${T.ms.choose}</option>${tpl.map((t) => { const nm = loc(t, 'name'); return `<option value="${esc(nm)}">${esc(loc(t, 'category'))} · ${esc(nm)}</option>`; }).join('')}</select></label><button class="btn" data-act="add-blank">${T.ms.addBlank}</button></div>
  <div class="table-wrap"><table class="table"><thead><tr><th>${T.ms.col.name}</th><th class="r">${T.ms.col.start}</th><th class="r">${T.ms.col.red}</th><th class="r">${esc(T.ms.col.capex(mu))}</th><th class="r">${esc(T.ms.col.saving(mu))}</th><th>${T.s3.measureScope}</th><th class="r">${T.ms.col.pb}</th><th class="r">${T.ms.col.pbSub(S.subsidyPct)}</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="9" class="empty">${T.ms.empty}</td></tr>`}</tbody></table></div>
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
  const cur = c.currency === 'KRW' ? (L === 'ko' ? '원' : 'KRW') : c.currency === 'GBP' ? '£' : c.currency === 'USD' ? '$' : (c.money[L] ?? c.currency);
  const lbl = (id: string) => { const i = c.inputs.find((x) => x.factorId === id)!; return { name: (inLabel(i))[0], unit: i.unit }; };
  const field = (bind: string, label: string, unit: string, v: number | undefined) => `<label>${label}<span class="unit-input"><input type="number" min="0" step="any" data-bind="${bind}" value="${v ?? ''}"><span>${unit}</span></span></label>`;
  return `<section class="card helper"><h3>${T.hp.title}</h3><p class="hint">${T.hp.hint}</p>
    <div class="form form--inline"><label>${T.hp.target}<select data-bind="helper.row">${S.measures.map((m, i) => `<option value="${i}" ${i === h.row ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label></div>
    <div class="helper__grid"><div><h4>${T.hp.changes}</h4><div class="form">${c.helper.map((id) => { const x = lbl(id); return field(`helper.${id}`, T.hp.saving(x.name), x.unit + T.hp.perYear, h.changes[id] || undefined); }).join('')}${field('helper.elecAdd', T.hp.elecAdd, lbl('electricity').unit + T.hp.perYear, h.elecAdd || undefined)}</div></div>
    <div><h4>${T.hp.prices}</h4><div class="form">${c.helper.map((id) => { const x = lbl(id); return field(`prices.${id}`, x.name, `${cur}/${x.unit}`, S.prices?.[id]); }).join('')}</div></div></div>
    <div class="helper__out"><span>${T.hp.red} <strong>${n(est.reductionT, 1)}</strong> tCO2e${T.hp.perYear}</span><span>${T.hp.annual} <strong>${est.annualSaving === null ? T.hp.needPrice : money(est.annualSaving)}</strong></span>
    <button class="btn btn--primary" data-act="apply-helper" ${S.measures.length ? '' : 'disabled'}>${T.hp.apply}</button></div></section>`;
}

function viewRoadmap(): string {
  const { target, longTarget, path, nearGap, cf, be, measures, allScopes } = calc();
  if (!target || !path) return `${head()}<p class="empty">${T.rm.empty}</p>`;
  const capex = measures.reduce((s, m) => s + m.capex, 0), saving = measures.reduce((s, m) => s + m.annualSaving, 0);
  const sc = chartScale();
  return `${head()}<div class="kpis">${card(T.rm.planAt(target.targetYear), `${n(path.points.find((p) => p.year === target.targetYear)!.plannedPath)} <small>tCO2e</small>`, T.rm.target(n(target.targetEmissions)) + (longTarget ? T.rm.gap2050(n(path.gapT)) : ''))}${card(T.rm.gapAt(target.targetYear), `${n(nearGap)} <small>t</small>`, nearGap > 0 ? T.rm.gapMore : T.rm.gapOk)}${card(T.rm.capex, money(capex), T.rm.selfPay(S.subsidyPct, money(capex * (1 - S.subsidyPct / 100))))}${card(T.rm.saving, money(saving), be ? T.rm.be(be) : '')}</div>
  <div class="grid2"><div class="panel"><div class="panel__head"><span>${T.rm.path}</span></div>${lines(path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: T.rm.lt, b: T.rm.lp, aria: T.loc.ariaPair(T.rm.lt, T.rm.lp) })}<div class="legend"><span class="lg lg--target">${T.rm.legendT}</span><span class="lg lg--plan">${T.rm.legendP}</span></div></div>
  <div class="panel"><div class="panel__head"><span>${T.rm.cf} (${sc.label})</span></div>${columns(cf.map((p) => ({ label: String(p.year), value: p.cumulative / sc.div })), sc.label, T.loc.ariaCash(sc.label))}<p class="src">${T.rm.cfNote}</p></div></div>
  ${allScopes ? `<div class="panel" id="s3-pathway"><div class="panel__head"><span>${T.s3.pathH}</span><span>${T.s3.gapAt(2050)} <strong>${n(allScopes.path.gapT)}</strong> t</span></div>${lines(allScopes.path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: T.rm.lt, b: T.rm.lp, aria: T.loc.ariaPair(T.rm.lt, T.rm.lp) })}<div class="legend"><span class="lg lg--target">${T.rm.legendT}</span><span class="lg lg--plan">${T.rm.legendP}</span></div><p class="src">${esc(T.s3.pathNote)}</p></div>` : ''}
  <div class="form form--inline"><label>${T.rm.growth}<input type="number" step="0.5" data-bind="growthPct" value="${S.growthPct}"></label></div>`;
}

function viewPrograms(): string {
  const ps = C().programs;
  if (!ps.length) return `${head()}<p class="empty">${T.pg.none}</p>`;
  const g = (p: any, k: string) => (loc(p, k));
  return `${head()}<p class="hint">${T.pg.hint}</p><div class="cards">${ps.map((p) => `<article class="pcard"><h3>${esc(g(p, 'name'))}</h3><div class="pcard__org">${esc(g(p, 'org'))}</div><p>${esc(g(p, 'support'))}</p>${g(p, 'schedule') ? `<p class="pcard__meta">${esc(g(p, 'schedule'))}</p>` : ''}<div class="pcard__foot"><a href="${p.url}" target="_blank" rel="noopener noreferrer">${T.pg.link}</a><span>${T.pg.checked(p.checked)}</span></div></article>`).join('')}</div>`;
}

function viewReport(): string {
  const c = S.company;
  const facts = questionnaireFacts(fpCache.hex.slice(0, 12));
  const qRows = QUESTIONNAIRES.map((d) => { const rows = fillQuestionnaire(d, facts, L, { currency: C().currency }); return `<tr><td>${esc(loc(d, 'sheet'))}</td><td class="src"><a href="${d.source.url}" target="_blank" rel="noopener noreferrer">${esc(d.source.title)}</a> (${esc(d.source.version ?? '')})</td><td class="r tab">${rows.length}</td><td class="r tab">${rows.filter((r) => r.status !== 'not-calculated').length}</td></tr>`; }).join('');
  return `<div class="no-print">${head()}</div><div class="report-actions no-print"><button class="btn btn--primary" data-act="print">${T.rp.pdf}</button><button class="btn" data-act="xlsx">${T.rp.xlsx}</button><button class="btn" data-act="csv">${T.rp.csv}</button><button class="btn" data-act="ledger-csv">${T.lg.csv}</button></div>
  <nav class="report-nav no-print" aria-label="${T.jump.h}"><span>${T.jump.h}</span><a href="#ledger-section">${T.jump.ledger}</a><a href="#scope2-section">${T.jump.s2}</a><a href="#scope3-section">${T.jump.s3}</a><a href="#questionnaires">${T.jump.q}</a><a href="#verification">${T.jump.vp}</a></nav>
  <section class="card qsec no-print" id="questionnaires"><h2>${T.q.h}</h2><p class="hint">${T.q.intro}</p><div class="table-wrap"><table class="table"><thead><tr><th>${T.q.th2.sheet}</th><th>${T.q.th2.source}</th><th class="r">${T.q.th2.n}</th><th class="r">${T.q.th2.filled}</th></tr></thead><tbody>${qRows}<tr><td>${T.sb.sheet}</td><td class="src">${Object.values(sbtiSet.sources).map((x) => esc(`${x.title} (${x.version ?? ''})`)).join('; ')}</td><td class="r tab">${sbtiSet.criteria.length}</td><td></td></tr></tbody></table></div></section>
  <section class="card vsec no-print" id="verification"><h2>${T.vp.section}</h2><p class="hint">${T.vp.hint}</p><div class="report-actions"><button class="btn" data-act="vp-save">${T.vp.save}</button><button class="btn" data-act="vp-check">${T.vp.check}</button></div>${verifyPanel()}</section>
  <article class="report"><header class="report__cover"><div class="report__eyebrow">${T.rp.title} ${S.isSample ? T.rp.sampleTag : ''}</div><h1>${esc(c.name || T.rp.noName)}</h1><p>${esc(T.rp.meta(c.sector, c.baseYear, new Date().toISOString().slice(0, 10)))}</p><p class="fp-line">${T.fp.label} ${fpTag()}</p></header>
  ${reportBody()}
  </article>
  <section class="contact no-print"><h3>${T.rp.contactH}</h3><p>${T.rp.contact}</p><p><a href="mailto:j.park@kynes.institute">j.park@kynes.institute</a></p></section>`;
}

/** Report content after the cover; also used as part 1 of the combined climate and nature report. */
function reportBody(): string {
  const { em, target, longTarget, path, nearGap, measures, be, allScopes, market } = calc();
  const mu = moneyUnit();
  return `  <h2>${T.rp.h1}</h2><div class="table-wrap"><table class="table"><thead><tr><th>${T.rp.th.src}</th><th>${T.rp.th.scope}</th><th class="r">${T.rp.th.act}</th><th class="r">${T.rp.th.t}</th><th>${T.rp.th.fsrc}</th></tr></thead><tbody>${em.lines.map((l) => `<tr><td>${esc(l.label)}</td><td>Scope&nbsp;${l.scope}</td><td class="r tab">${n(l.amount, 2)} ${l.unit}</td><td class="r tab">${n(l.tco2e, 1)}</td><td class="src">${esc(l.source.title)} · ${T.status[l.factorStatus]}</td></tr>`).join('')}<tr class="total"><td colspan="3">${T.rp.sum(n(em.scope1), n(em.scope2))}</td><td class="r tab">${n(em.total, 1)}</td><td></td></tr><tr class="s2m"><td colspan="3">${T.s2.mkt}</td><td class="r tab">${n(market.scope2Market, 1)}</td><td class="src">${esc(T.csv.s2mb)}</td></tr></tbody></table></div>
  <section id="scope2-section"><h3>${T.s2.loc} · ${T.s2.mkt}</h3>${scope2Panel(true)}</section>
  <h3>${T.ener.h}</h3>${energyTable()}
  <section id="scope3-section"><h3>${T.s3.reportH}</h3>${scope3Summary()}${scope3Screening(false)}</section>
  <h2 id="ledger-section">${T.lg.h}</h2><p class="small">${T.lg.hint}</p><p class="small">${esc(T.lg.meta(flabel(profile()), profile().gwp ?? '', C().dataset, pkg.version))}</p>${ledgerTable()}${marketLedger()}${energyLedger()}${scope3Ledger()}
  <p class="small">${T.fp.label} ${fpTag()} — ${T.fp.hint}</p>
  ${target ? `<h2>${T.rp.h2}</h2><p>${esc(T.rp.target(rlabel(rule()), target.baseYear, target.targetYear, target.reductionPct, n(target.targetEmissions), target.confirmed))}</p>` : ''}
  <h2>${T.rp.h3}</h2><div class="table-wrap"><table class="table"><thead><tr><th>${T.rp.th.m}</th><th class="r">${T.rp.th.start}</th><th class="r">${T.rp.th.red}</th><th class="r">${esc(T.rp.th.capex(mu))}</th><th class="r">${esc(T.rp.th.saving(mu))}</th></tr></thead><tbody>${S.measures.map((m) => `<tr><td>${esc(m.name)}</td><td class="r">${m.startYear}</td><td class="r tab">${n(m.reductionT)}</td><td class="r tab">${n(m.capex)}</td><td class="r tab">${n(m.saving)}</td></tr>`).join('')}</tbody></table></div>
  ${path && target ? `<h2>${T.rp.h4}</h2>${lines(path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: T.rm.lt, b: T.rm.lp, aria: T.loc.ariaPair(T.rm.lt, T.rm.lp) })}<p>${esc(T.rp.gapLine(target.targetYear, n(nearGap), longTarget ? n(path.gapT) : null, money(measures.reduce((s, m) => s + m.capex, 0)), S.subsidyPct, be))}</p>` : ''}
  ${allScopes ? `<h3>${T.s3.pathH}</h3>${lines(allScopes.path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: T.rm.lt, b: T.rm.lp, aria: T.loc.ariaPair(T.rm.lt, T.rm.lp) })}<p>${T.s3.longLine(2050, n(allScopes.targetEmissions), n(allScopes.base))}. ${esc(T.s3.gapAt(2050))}: ${n(allScopes.path.gapT)} t.</p><p class="small">${esc(T.s3.pathNote)}</p>` : ''}
  <h2>${T.rp.h5}</h2><ul class="small">${T.rp.limits.map((x) => `<li>${x}</li>`).join('')}<li>${esc(T.rp.calcBy(pkg.version, C().dataset))}</li>${C().packNote ? `<li id="report-pack-note">${T.loc.packH}: ${T.loc.packStatus[C().packStatus ?? 'complete']} — ${esc(C().packNote![L] ?? C().packNote!.en ?? '')}</li>` : ''}</ul>`;
}

const VIEWS = [viewStart, viewCompany, viewEnergy, viewScope3, viewEmissions, viewTarget, viewMeasures, viewRoadmap, viewPrograms, viewReport];

function aside(): string {
  const { em, target, path, nearGap, longTarget } = calc();
  const plan = target ? path?.points.find((p) => p.year === target.targetYear)?.plannedPath : undefined;
  const row = (k: string, v: string) => `<div class="sum__row"><span>${k}</span><strong>${v}</strong></div>`;
  const msg = !em.total ? T.side.msgEmpty : !path || !target ? T.side.msgRule : nearGap > 0 ? T.side.msgGap(target.targetYear, n(nearGap)) : T.side.msgOk(target.targetYear) + (longTarget ? T.side.msgLt(n(path.gapT)) : '');
  return `<aside class="side no-print"><section class="sum card"><div class="sum__head"><span>${T.side.sum}</span><span>${esc(S.company.name || T.rp.noName)}</span></div>
    ${row(T.side.base(S.company.baseYear), `${n(em.total)} <small>tCO2e</small>`)}
    ${em.total ? row(T.s2.mkt, `${n(calc().market.scope2Market)} <small>tCO2e</small>`) : ''}
    ${calc().s3.lines.length ? row(T.s3.side, `${n(calc().s3.total, 1)} <small>tCO2e</small>`) : ''}
    ${target ? row(T.side.target(target.targetYear), `${n(target.targetEmissions)} <small>tCO2e</small>`) : ''}
    ${plan !== undefined && target ? row(T.side.plan(target.targetYear), `${n(plan)} <small>tCO2e</small>`) : ''}
    ${path ? row(T.side.gap, `${n(nearGap)} <small>tCO2e</small>`) : ''}
    ${longTarget ? row(T.side.nz(longTarget.targetYear), `${n(longTarget.targetEmissions)} <small>tCO2e</small>`) : ''}
    <div class="sum__msg">${msg}</div></section>
    <nav class="card jump" aria-label="${T.jump.h}"><h3>${T.jump.h}</h3><ul>
      <li><button class="linkbtn" data-jump="2" data-anchor="instrument-register">${T.jump.s2}</button></li>
      <li><button class="linkbtn" data-jump="3" data-anchor="s3-screen">${T.jump.s3}</button></li>
      <li><button class="linkbtn" data-jump="5" data-anchor="sbti-precheck">${T.jump.precheck}</button></li>
      <li><button class="linkbtn" data-jump="${REPORT_STEP}" data-anchor="ledger-section">${T.jump.ledger}</button></li>
      <li><button class="linkbtn" data-jump="${REPORT_STEP}" data-anchor="questionnaires">${T.jump.q}</button></li>
      <li><button class="linkbtn" data-jump="${REPORT_STEP}" data-anchor="verification">${T.jump.vp}</button></li></ul></nav>
    <section class="card store"><h3><span class="dot"></span>${T.side.store}</h3><p>${T.side.storeText}</p><div class="store__btns"><button class="btn btn--sm" data-act="save-file">${T.side.saveFile}</button><button class="btn btn--sm" data-act="load-file">${T.side.loadFile}</button><button class="btn btn--sm btn--quiet" data-act="clear">${T.side.clear}</button></div></section></aside>`;
}

function chrome() {
  document.documentElement.lang = L === 'zh' ? 'zh-Hans' : L;
  document.querySelector('.langs')?.setAttribute('aria-label', T.loc.langGroup);
  document.getElementById('stepper')?.setAttribute('aria-label', T.loc.stepsNav);
  document.title = T.loc.docTitle;
  const set = (id: string, html: string) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  set('brand-name', T.appName); set('brand-sub', T.appSub); set('pill-local', T.pillLocal); set('sample-pill', T.sample); set('oss-link', T.oss);
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === L)));
  const ND = NDICT[L];
  document.querySelector('.tracks')?.setAttribute('aria-label', ND.track.group);
  document.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((b) => { b.textContent = ND.track[b.dataset.track as 'roadmap' | 'nature']; b.setAttribute('aria-pressed', String(b.dataset.track === track)); });
  const foot = document.getElementById('foot');
  if (foot) { const open = foot.querySelector('details')?.open; foot.innerHTML = natureFooter(L, roadmapAttribution()); if (open) foot.querySelector('details')!.open = true; }
}

/** Bundled net-zero datasets for the footer (full licence text in NOTICE). */
function roadmapAttribution() {
  const packs = countryList().map((c) => ({ title: `${loc(c, 'name')}: ${c.dataset}` }));
  const s3 = Object.values(S3DATA.sources).map((x) => ({ title: `Scope 3: ${x.title} (${x.version ?? ''})`, url: x.url, licence: (x as any).license }));
  return [...packs, ...s3];
}

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';
/** How to find the focused element again after a re-render: its id, else its tag and data-* attributes, else its position among focusable elements. */
type FocusKey = { selector: string } | { index: number };
function focusKey(el: Element | null): FocusKey | null {
  if (!(el instanceof HTMLElement) || el === document.body || !el.closest('#app, #stepper')) return null;
  if (el.id) return { selector: `#${CSS.escape(el.id)}` };
  const attrs = Array.from(el.attributes).filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  if (attrs) return { selector: `${el.tagName.toLowerCase()}${attrs}` };
  const all = Array.from(document.querySelectorAll(`#app :is(${FOCUSABLE})`));
  const index = all.indexOf(el);
  return index >= 0 ? { index } : null;
}
const findByKey = (k: FocusKey): HTMLElement | null =>
  'selector' in k ? document.querySelector<HTMLElement>(k.selector) : (document.querySelectorAll<HTMLElement>(`#app :is(${FOCUSABLE})`)[k.index] ?? null);

/**
 * Re-renders the page and puts keyboard focus back on the element that had it (WCAG 2.4.3). Text typed into that
 * control but not yet committed is kept.
 */
const screenId = () => `${track}:${track === 'nature' ? natureState().step : S.step}`;
function render() {
  const active = document.activeElement;
  const before = screenId();
  const key = focusKey(active);
  const typed = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? { value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;
  renderPage();
  if (screenId() !== before) {
    // A new step: focus its heading so that keyboard and screen-reader users start at the new content.
    if (key) { const h = document.querySelector<HTMLElement>('#app .step-title, #app h1, #app h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
    return;
  }
  if (!key) return;
  const next = findByKey(key);
  if (!next || next === document.activeElement) return;
  next.focus({ preventScroll: true });
  if (typed && (next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement) && next.type !== 'checkbox' && next.type !== 'radio' && next.type !== 'file') {
    if (next.value !== typed.value) next.value = typed.value;
    try { next.setSelectionRange(typed.start, typed.end); } catch { /* number inputs have no selection */ }
  }
}

/**
 * A change event fires while focus is still leaving the control (e.g. on Tab). Rendering at once would remove the
 * control that focus is moving to, so the render waits until the browser has moved focus.
 */
let renderQueued = false;
function renderAfterFocusMove() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(function run() {
    // A number field holding a partial entry such as "-" reports an empty value, so re-rendering now would drop what
    // was typed. Wait until the entry is a number or focus leaves the field.
    const a = document.activeElement;
    if (a instanceof HTMLInputElement && a.type === 'number' && a.validity.badInput) {
      const again = () => { a.removeEventListener('input', again); a.removeEventListener('blur', again); setTimeout(run, 0); };
      a.addEventListener('input', again); a.addEventListener('blur', again);
      return;
    }
    renderQueued = false; render();
  }, 0);
}

/**
 * A table wrapper that scrolls horizontally must be reachable by keyboard (WCAG 2.1.1, axe scrollable-region-focusable).
 * Whether it overflows depends on fonts and window width, so this runs after every render and on resize; wrappers
 * that do not overflow stay out of the tab order.
 */
function markScrollRegions() {
  document.querySelectorAll<HTMLElement>('.table-wrap').forEach((el) => {
    if (el.scrollWidth > el.clientWidth + 1) {
      el.tabIndex = 0; el.setAttribute('role', 'region'); el.setAttribute('aria-label', T.loc.scrollTable);
    } else if (el.hasAttribute('tabindex')) {
      el.removeAttribute('tabindex'); el.removeAttribute('role'); el.removeAttribute('aria-label');
    }
  });
}
let resizeQueued = false;
document.addEventListener('toggle', () => markScrollRegions(), true);
window.addEventListener('resize', () => { if (resizeQueued) return; resizeQueued = true; requestAnimationFrame(() => { resizeQueued = false; markScrollRegions(); }); });

function renderPage() {
  renderPageContent();
  markScrollRegions();
}

function renderPageContent() {
  chrome();
  if (track === 'nature') {
    document.getElementById('sample-pill')!.hidden = true;
    const nav = document.getElementById('stepper')!; nav.hidden = false; nav.setAttribute('aria-label', natureStepsLabel(L));
    nav.innerHTML = natureNav(L);
    const app = document.getElementById('app')!; app.className = 'container layout layout--single';
    app.innerHTML = natureView(L);
    return;
  }
  document.getElementById('sample-pill')!.hidden = !S.isSample || S.step === 0;
  const app = document.getElementById('app')!;
  const nav = document.getElementById('stepper')!;
  nav.innerHTML = S.step === 0 ? '' : T.steps.slice(1).map((s, i) => `<button class="steptab ${S.step === i + 1 ? 'is-active' : ''} ${S.step > i + 1 ? 'is-done' : ''}" data-go="${i + 1}" ${S.step === i + 1 ? 'aria-current="step"' : ''}><span class="steptab__n">${S.step > i + 1 ? '✓' : i + 1}</span>${s}</button>`).join('');
  nav.hidden = S.step === 0;
  const prev = S.step === 1 ? `<button class="btn" data-act="home">${T.nav.home}</button>` : `<button class="btn" data-go-rel="-1">${T.nav.prev}</button>`;
  const next = S.step < T.steps.length - 1 ? `<button class="btn btn--primary" data-go-rel="1">${T.nav.next(T.steps[S.step + 1])}</button>` : '';
  const pager = S.step === 0 ? '' : `<div class="pager no-print">${prev}${next}</div>`;
  app.className = S.step === 0 ? 'container' : 'container layout';
  app.innerHTML = S.step === 0 ? `<div class="view">${VIEWS[0]()}</div>` : `<div class="main"><div class="view">${VIEWS[S.step]()}</div>${pager}</div>${S.step === REPORT_STEP ? '' : aside()}`;
}

function setPath(path: string, raw: string) {
  const num = (v: string) => (v === '' ? 0 : Number(v));
  if (path === 'country') {
    if (raw === S.country) return;
    const dirty = Object.keys(S.activity).length || S.measures.length;
    if (dirty && !confirm(T.company.switchConfirm)) return;
    const c = COUNTRIES[raw]; S = { ...S, country: c.id, profile: c.defaultProfile, activity: {}, measures: [], prices: {}, helper: undefined, scope3: undefined, isSample: false };
  } else if (path === 'profile') S.profile = raw;
  else if (path === 'ruleId') S.ruleId = raw;
  else if (path === 'targetYear') S.targetYear = num(raw);
  else if (path === 'subsidyPct') S.subsidyPct = Math.min(100, Math.max(0, num(raw)));
  else if (path === 'growthPct') S.growthPct = num(raw);
  else if (path === 'longTerm') S.longTerm = raw === 'true';
  else if (path === 'longTermScope3') S.longTermScope3 = raw === 'true';
  else if (path.startsWith('prices.')) { S.prices ??= {}; S.prices[path.slice(7)] = raw === '' ? undefined : num(raw); }
  else if (path === 'helper.row') { S.helper = { ...helperState(), row: num(raw) }; }
  else if (path === 'helper.elecAdd') { S.helper = { ...helperState(), elecAdd: num(raw) }; }
  else if (path.startsWith('helper.')) { const h = helperState(); S.helper = { ...h, changes: { ...h.changes, [path.slice(7)]: num(raw) } }; }
  else if (path === 'company.boundary') { if (raw) S.company.boundary = raw; else delete S.company.boundary; }
  else if (['company.employees', 'company.revenue', 'company.assets', 'company.eurRate'].includes(path)) { const k = path.split('.')[1] as 'employees'; const v = Number(raw); if (raw === '' || !Number.isFinite(v) || v < 0) delete S.company[k]; else S.company[k] = v; }
  else if (path.startsWith('sbti.')) { S.sbti = { ...(S.sbti ?? {}), [path.slice(5)]: raw }; }
  else if (path === 'company.baseYear') { S.company.baseYear = num(raw); startNotice = null; S.measures = clampStarts(S.company.baseYear, S.measures); }
  else if (path.startsWith('company.')) { const k = path.split('.')[1] as keyof State['company']; (S.company as any)[k] = k === 'name' || k === 'sector' ? raw : num(raw); }
}

function fileName(suffix: string, ext: string) { return `${(S.company.name || 'kynes-roadmap').replace(/[^\p{L}\p{N}]+/gu, '_')}_${suffix}.${ext}`; }

document.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!t) return;
  const act = t.dataset.act;
  if (t.dataset.lang) { L = t.dataset.lang as Lang; T = DICT[L]; localStorage.setItem('kynes-roadmap-lang', L); render(); return; }
  if (t.dataset.track) { setTrack(t.dataset.track === 'nature' ? 'nature' : 'roadmap'); render(); window.scrollTo({ top: 0 }); return; }
  if (t.dataset.homeNature) { natureStart(t.dataset.homeNature === 'sample' ? 'sample' : 'open', L); setTrack('nature'); render(); window.scrollTo({ top: 0 }); return; }
  if (track === 'nature') { if (natureClick(t)) { render(); if (t.dataset.ngo || t.dataset.ngoRel) window.scrollTo({ top: 0 }); } return; }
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
  else if (act === 'csv') { void fingerprintAsync().then((fp) => downloadCsv({ ...S, ruleLabel: rlabel(rule()) }, calc(), T, fileName(T.csv.file, 'csv'), pkg.version, fp, calc().market.scope2Market, calc().s3)); return; }
  else if (act === 'xlsx') { void saveXlsx(); return; }
  else if (act === 'ledger-csv') { void saveLedgerCsv(); return; }
  else if (act === 'vp-save') { void saveVerificationPackage(); return; }
  else if (act === 'vp-check') { (document.getElementById('verify-input') as HTMLInputElement).click(); return; }
  else if (act === 'add-s3a') { const f = scope3Factors()[0]; if (!f) return; s3state().activities.push({ id: `a${Date.now()}`, category: f.categories[0], factorId: f.id, amount: 0 }); }
  else if (act === 'add-s3s') s3state().spend.push({ id: `s${Date.now()}`, category: 1, amount: 0, currency: C().currency, factor: 0, source: '' });
  else if (t.dataset.delS3a) S.scope3?.activities.splice(+t.dataset.delS3a, 1);
  else if (t.dataset.delS3s) S.scope3?.spend.splice(+t.dataset.delS3s, 1);
  else if (act === 'add-ins') (S.instruments ??= []).push({ id: `i${Date.now()}`, type: 'rec', mwh: 0, vintage: S.company.baseYear, qualityConfirmed: false });
  else if (t.dataset.delIns) S.instruments?.splice(+t.dataset.delIns, 1);
  else if (t.dataset.jump && t.dataset.anchor) { S.step = +t.dataset.jump; save(); render(); document.getElementById(t.dataset.anchor)?.scrollIntoView({ block: 'start' }); return; }
  else if (t.dataset.go) S.step = +t.dataset.go;
  else if (t.dataset.goRel) S.step = Math.min(T.steps.length - 1, Math.max(1, S.step + +t.dataset.goRel));
  else if (t.dataset.del) { S.measures.splice(+t.dataset.del, 1); startNotice = null; }
  else return;
  save(); render(); window.scrollTo({ top: 0 });
});

document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.id === 'encore-input') return;
  if (track === 'nature') { if (natureChange(el)) renderAfterFocusMove(); return; }
  if (el.dataset.bind) setPath(el.dataset.bind, (el as HTMLInputElement).type === 'checkbox' ? String((el as HTMLInputElement).checked) : el.value);
  else if (el.dataset.actInput) { const v = el.value === '' ? 0 : Math.max(0, Number(el.value)); if (v) S.activity[el.dataset.actInput] = v; else delete S.activity[el.dataset.actInput]; }
  else if (el.dataset.ins !== undefined) {
    const ins = S.instruments?.[+el.dataset.ins]; if (!ins) return; const k = el.dataset.k!;
    if (k === 'qualityConfirmed' || k === 'certificatesRetained') ins[k] = (el as HTMLInputElement).checked;
    else if (k === 'mwh') { const v = Number(el.value); ins.mwh = el.value === '' || !Number.isFinite(v) || v < 0 ? 0 : v; }
    else if (k === 'vintage') { const v = Number(el.value); if (el.value === '' || !Number.isInteger(v)) delete ins.vintage; else ins.vintage = v; }
    else if (k === 'type') ins.type = el.value as InstrumentType;
    else if (k === 'ref' || k === 'note') ins[k] = el.value;
  }
  else if (el.dataset.m) {
    const m = S.measures[+el.dataset.m] as any; const k = el.dataset.k!;
    if (k === 'scope') { if (el.value === '3') m.scope = '3'; else delete m.scope; } else m[k] = k === 'name' ? el.value : Number(el.value || 0);
    if (k === 'startYear') { startNotice = null; S.measures = clampStarts(S.company.baseYear, S.measures); }
  }
  else if (el.dataset.s3scr) {
    const st = s3state(); const cat = el.dataset.s3scr; const cur = st.screening[cat] ?? { relevance: 'unknown' as Relevance, reason: '' };
    st.screening[cat] = el.dataset.k === 'relevance' ? { ...cur, relevance: el.value as Relevance } : { ...cur, reason: el.value };
  }
  else if (el.dataset.s3a !== undefined) {
    const a = s3state().activities[+el.dataset.s3a]; if (!a) return; const k = el.dataset.k!;
    if (k === 'category') { a.category = Number(el.value); const fs = scope3Factors().filter((f) => f.categories.includes(a.category)); if (!fs.some((f) => f.id === a.factorId)) a.factorId = fs[0]?.id ?? ''; }
    else if (k === 'factorId') a.factorId = el.value;
    else if (k === 'amount') { const v = Number(el.value); a.amount = el.value === '' || !Number.isFinite(v) || v < 0 ? 0 : v; }
  }
  else if (el.dataset.s3s !== undefined) {
    const x = s3state().spend[+el.dataset.s3s]; if (!x) return; const k = el.dataset.k!; const v = Number(el.value);
    if (k === 'category') x.category = v;
    else if (k === 'amount' || k === 'factor') x[k] = el.value === '' || !Number.isFinite(v) || v < 0 ? 0 : v;
    else if (k === 'year') { if (el.value === '' || !Number.isInteger(v)) delete x.year; else x.year = v; }
    else if (k === 'currency' || k === 'source') x[k] = el.value;
  }
  else if ((el as HTMLSelectElement).hasAttribute('data-act-add') && el.value) { S.measures.push({ id: `m${Date.now()}`, name: el.value, startYear: S.company.baseYear + 1, reductionT: 0, capex: 0, saving: 0 }); }
  else return;
  save(); renderAfterFocusMove();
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
document.getElementById('encore-input')?.addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement; const f = input.files?.[0]; if (!f) return;
  await natureEncoreFile(f); input.value = '';
});
document.getElementById('home')?.addEventListener('click', () => { setTrack('roadmap'); S.step = 0; save(); render(); });
onNatureUpdate(() => renderAfterFocusMove());
setClimateBridge({
  country: () => S.country,
  ghg: ghgInput,
  reportBody,
  summaryRows: () => {
    const { em, market, s3, target } = calc(); const c = T.csv;
    return [[c.item, c.value, c.unit], [c.company, S.company.name, ''], [c.baseYear, S.company.baseYear, ''],
      [c.s1, em.scope1, 'tCO2e'], [c.s2, em.scope2, 'tCO2e'], ...(instrumentsForCalc().length ? [[c.s2m, market.scope2Market, 'tCO2e']] : []),
      ...(s3.lines.length ? [[c.s3, s3.total, 'tCO2e']] : []), [c.total, em.total, 'tCO2e'],
      ...(target ? [[c.target, c.targetText(target.baseYear, target.targetYear, target.reductionPct), ''], [c.targetE, target.targetEmissions, 'tCO2e']] : [])];
  },
  fpTag, fingerprint: fingerprintAsync, savePackage: saveVerificationPackage,
  checkPackage: () => (document.getElementById('verify-input') as HTMLInputElement).click(),
  verifyPanel,
});
render();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js').catch(() => {});
