import type { EmissionFactor, Measure, SourceRef } from './types.ts';
import { round } from './emissions.ts';
import { plainNumber } from './ledger.ts';
import { buildMilestonePathway } from './pathway.ts';
import type { PathwayResult } from './types.ts';

/**
 * Scope 3 under the GHG Protocol Corporate Value Chain (Scope 3) Standard (2011) and the
 * Technical Guidance for Calculating Scope 3 Emissions (2013).
 * - Screening: every one of the 15 categories gets an answer (relevant / not relevant / unknown) and a reason (Standard Table 6.1, section 6.3).
 * - Activity-based lines: activity × factor from a bundled, sourced factor (distance-based, fuel-based, waste-type-specific, average-data).
 * - Spend-based lines: spend × a factor the user enters with its source; no spend factor is bundled.
 */

export const SCOPE3_CATEGORY_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;
export type Relevance = 'relevant' | 'not-relevant' | 'unknown';
export const RELEVANCE: Relevance[] = ['unknown', 'relevant', 'not-relevant'];
export type Scope3Method = 'distance-based' | 'fuel-based' | 'waste-type-specific' | 'average-data' | 'spend-based';

export interface Scope3Category { n: number; stream: 'upstream' | 'downstream'; name: string; nameEn: string; description: string; descriptionEn: string; nameJa?: string; nameZh?: string; descriptionJa?: string; descriptionZh?: string }

export interface Scope3Factor {
  id: string;
  /** Scope 3 categories the factor may be used for. */
  categories: number[];
  method: Exclude<Scope3Method, 'spend-based'>;
  label: string;
  labelEn?: string;
  labelJa?: string;
  labelZh?: string;
  unit: string;
  tco2ePerUnit: number;
  /** "proxy" = a factor from another country's official set, chosen explicitly by the user. */
  status: 'verified' | 'partial' | 'derived' | 'proxy';
  gwp: string;
  source: SourceRef;
  /** Table, sheet or row in the source document. */
  ref: string;
  /** Country whose factor set this proxy comes from. */
  proxyOf?: string;
  note?: string;
  noteEn?: string;
}

/** Factor as stored in data/scope3.json (source given by id). */
export interface Scope3FactorData extends Omit<Scope3Factor, 'source' | 'status'> {
  source: string;
  status: 'verified' | 'partial' | 'derived';
  sourceValue?: number;
  sourceUnit?: string;
  gases?: { co2Kg: number; ch4G: number; n2oG: number };
}

export interface Scope3Data {
  dataset: string;
  version: string;
  sources: Record<string, SourceRef & { id: string; license?: string }>;
  categories: Scope3Category[];
  methods: Record<Scope3Method, { ref: string; label: string; labelEn: string; labelJa?: string; labelZh?: string }>;
  screeningCriteria: { ref: string; items: { id: string; label: string; labelEn: string; labelJa?: string; labelZh?: string }[] };
  fuelBased: { fuels: { factorId: string; categories: number[] }[] };
  proxies: Record<string, { from: string; label: string; labelEn: string; labelJa?: string; labelZh?: string; note: string; noteEn: string }>;
  packs: Record<string, Scope3FactorData[]>;
}

export interface ScreeningAnswer { category: number; relevance: Relevance; reason?: string }
export interface Scope3Activity { category: number; factorId: string; amount: number }
export interface SpendItem {
  category: number;
  /** Spend in full currency units. */
  amount: number;
  currency: string;
  /** User-supplied factor, kgCO2e per one currency unit. */
  kgco2ePerCurrency: number;
  /** User-supplied factor source (title, version, URL). Required. */
  factorSource: string;
  /** Price year of the factor, if known. */
  factorYear?: number;
}
export interface Scope3Input { screening: ScreeningAnswer[]; activities: Scope3Activity[]; spend: SpendItem[] }

export interface Scope3Line {
  category: number;
  method: Scope3Method;
  factorId: string;
  label: string;
  amount: number;
  unit: string;
  factorValue: number;
  factorUnit: string;
  tco2e: number;
  status: Scope3Factor['status'] | 'user';
  gwp: string;
  sourceTitle: string;
  sourceUrl: string;
  sourceVersion: string;
  ref: string;
  formula: string;
}

export type Scope3Flag = 'relevant-not-calculated' | 'calculated-not-relevant' | 'not-screened' | 'proxy' | 'spend-based';
export interface Scope3CategoryRow {
  category: number;
  relevance: Relevance;
  reason: string;
  /** Null when nothing was calculated for the category. */
  tco2e: number | null;
  methods: Scope3Method[];
  lineCount: number;
  flags: Scope3Flag[];
}

export interface Scope3Result {
  lines: Scope3Line[];
  categories: Scope3CategoryRow[];
  /** Sum over calculated lines only (not an estimate of total Scope 3). */
  total: number;
  calculatedCategories: number[];
  relevantNotCalculated: number[];
  /** All 15 categories answered relevant or not relevant. */
  screeningComplete: boolean;
  warnings: string[];
}

const isCategory = (n: number) => Number.isInteger(n) && n >= 1 && n <= 15;

/** Activity line formula, e.g. "12000 tkm × 0.00010356 tCO2e/tkm = 1.243 tCO2e". */
export function scope3FormulaText(amount: number, unit: string, factorValue: number, tco2e: number): string {
  return `${plainNumber(amount)} ${unit} × ${plainNumber(factorValue)} tCO2e/${unit} = ${plainNumber(tco2e)} tCO2e`;
}
/** Spend line formula, e.g. "5000000 KRW × 0.0004 kgCO2e/KRW ÷ 1000 = 2 tCO2e". */
export function spendFormulaText(amount: number, currency: string, kgPer: number, tco2e: number): string {
  return `${plainNumber(amount)} ${currency} × ${plainNumber(kgPer)} kgCO2e/${currency} ÷ 1000 = ${plainNumber(tco2e)} tCO2e`;
}

/**
 * Scope 3 factors available for a country: its own pack, an explicit proxy pack (status "proxy"),
 * and fuel-based factors that reuse the active profile's Scope 1 mobile-combustion factors (Technical Guidance formula 4.1).
 */
export function buildScope3Factors(data: Scope3Data, country: string, profileFactors: EmissionFactor[], profileGwp = ''): Scope3Factor[] {
  const src = (id: string): SourceRef => {
    const s = data.sources[id];
    if (!s) throw new Error(`Unknown Scope 3 source: ${id}`);
    return { title: s.title, url: s.url, version: s.version, accessed: s.accessed };
  };
  const strip = (f: Scope3FactorData): Scope3Factor => {
    const { sourceValue: _v, sourceUnit: _u, gases: _g, source, ...rest } = f;
    return { ...rest, source: src(source) };
  };
  const own = (data.packs[country] ?? []).map(strip);
  const proxy = data.proxies[country];
  const proxied = proxy
    ? (data.packs[proxy.from] ?? []).map((f) => ({ ...strip(f), status: 'proxy' as const, proxyOf: proxy.from, label: `[${proxy.label}] ${f.label}`, labelEn: `[${proxy.labelEn}] ${f.labelEn ?? f.label}`,
        labelJa: `[${proxy.labelJa ?? proxy.labelEn}] ${f.labelJa ?? f.labelEn ?? f.label}`, labelZh: `[${proxy.labelZh ?? proxy.labelEn}] ${f.labelZh ?? f.labelEn ?? f.label}` }))
    : [];
  const fuel: Scope3Factor[] = [];
  for (const fb of data.fuelBased.fuels) {
    const f = profileFactors.find((x) => x.id === fb.factorId);
    if (!f) continue;
    fuel.push({
      id: `fuel:${f.id}`, categories: [...fb.categories], method: 'fuel-based', label: f.label, labelEn: f.labelEn, labelJa: f.labelJa, labelZh: f.labelZh, unit: f.unit,
      tco2ePerUnit: f.tco2ePerUnit, status: f.status === 'unverified' ? 'partial' : f.status, gwp: profileGwp, source: f.source,
      ref: `Scope 1 factor ${f.id}`, note: f.note,
    });
  }
  return [...fuel, ...own, ...proxied];
}

/** Canonical Scope 3 input for fingerprints: unknown answers, free-text reasons and zero amounts dropped; sorted. */
export function normaliseScope3(input: Scope3Input | undefined): Scope3Input | undefined {
  if (!input) return undefined;
  const n12 = (v: number) => Number(v.toPrecision(12));
  const screening = (input.screening ?? [])
    .filter((s) => isCategory(s.category) && s.relevance !== 'unknown')
    .map((s) => ({ category: s.category, relevance: s.relevance }))
    .sort((a, b) => a.category - b.category);
  const activities = (input.activities ?? [])
    .filter((a) => a.amount !== 0)
    .map((a) => ({ category: a.category, factorId: a.factorId, amount: n12(a.amount) }))
    .sort((a, b) => a.category - b.category || (a.factorId < b.factorId ? -1 : a.factorId > b.factorId ? 1 : a.amount - b.amount));
  const spend = (input.spend ?? [])
    .filter((s) => s.amount !== 0)
    .map((s) => ({ category: s.category, amount: n12(s.amount), currency: s.currency, kgco2ePerCurrency: n12(s.kgco2ePerCurrency), factorSource: s.factorSource.trim(), factorYear: s.factorYear }))
    .sort((a, b) => a.category - b.category || a.amount - b.amount || (a.factorSource < b.factorSource ? -1 : 1));
  if (!screening.length && !activities.length && !spend.length) return undefined;
  return { screening, activities, spend };
}

/** Factors used by the activity lines, sorted by id. */
export function usedScope3Factors(input: Scope3Input | undefined, factors: Scope3Factor[]): Scope3Factor[] {
  const ids = new Set((input?.activities ?? []).filter((a) => a.amount !== 0).map((a) => a.factorId));
  return factors.filter((f) => ids.has(f.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/**
 * Compute Scope 3 lines and the per-category screening table.
 * Throws on unknown factors, a factor used outside its categories, invalid amounts, or a spend line without a factor or source.
 */
export function computeScope3(input: Scope3Input, factors: Scope3Factor[]): Scope3Result {
  const byId = new Map(factors.map((f) => [f.id, f]));
  const lines: Scope3Line[] = [];
  const warnings: string[] = [];
  for (const a of input.activities ?? []) {
    if (!isCategory(a.category)) throw new Error(`Invalid Scope 3 category: ${a.category}`);
    const f = byId.get(a.factorId);
    if (!f) throw new Error(`Unknown Scope 3 factor: ${a.factorId}`);
    if (!f.categories.includes(a.category)) throw new Error(`Factor ${f.id} is not for category ${a.category}`);
    if (!Number.isFinite(a.amount) || a.amount < 0) throw new Error(`Invalid amount for ${f.id}: ${a.amount}`);
    if (a.amount === 0) continue;
    const t = round(a.amount * f.tco2ePerUnit);
    if (f.status !== 'verified' && !warnings.includes(f.id)) warnings.push(f.id);
    lines.push({
      category: a.category, method: f.method, factorId: f.id, label: f.label, amount: Number(a.amount.toPrecision(12)), unit: f.unit,
      factorValue: f.tco2ePerUnit, factorUnit: `tCO2e/${f.unit}`, tco2e: t, status: f.status, gwp: f.gwp,
      sourceTitle: f.source.title, sourceUrl: f.source.url, sourceVersion: f.source.version ?? '', ref: f.ref,
      formula: scope3FormulaText(a.amount, f.unit, f.tco2ePerUnit, t),
    });
  }
  for (const s of input.spend ?? []) {
    if (!isCategory(s.category)) throw new Error(`Invalid Scope 3 category: ${s.category}`);
    if (!Number.isFinite(s.amount) || s.amount < 0) throw new Error(`Invalid spend amount: ${s.amount}`);
    if (!Number.isFinite(s.kgco2ePerCurrency) || s.kgco2ePerCurrency <= 0) throw new Error('A spend-based line needs a positive user factor (kgCO2e per currency unit)');
    if (!s.factorSource || !s.factorSource.trim()) throw new Error('A spend-based line needs the source of the user factor');
    if (!s.currency) throw new Error('A spend-based line needs a currency');
    if (s.amount === 0) continue;
    const t = round((s.amount * s.kgco2ePerCurrency) / 1000);
    lines.push({
      category: s.category, method: 'spend-based', factorId: 'user-spend', label: s.factorSource.trim(), amount: Number(s.amount.toPrecision(12)), unit: s.currency,
      factorValue: s.kgco2ePerCurrency, factorUnit: `kgCO2e/${s.currency}`, tco2e: t, status: 'user', gwp: '',
      sourceTitle: s.factorSource.trim(), sourceUrl: '', sourceVersion: s.factorYear ? String(s.factorYear) : '', ref: '',
      formula: spendFormulaText(s.amount, s.currency, s.kgco2ePerCurrency, t),
    });
  }
  const answers = new Map((input.screening ?? []).filter((s) => isCategory(s.category)).map((s) => [s.category, s]));
  const categories: Scope3CategoryRow[] = SCOPE3_CATEGORY_NUMBERS.map((n) => {
    const ls = lines.filter((l) => l.category === n);
    const ans = answers.get(n);
    const relevance: Relevance = ans?.relevance ?? 'unknown';
    const flags: Scope3Flag[] = [];
    if (relevance === 'relevant' && !ls.length) flags.push('relevant-not-calculated');
    if (relevance === 'not-relevant' && ls.length) flags.push('calculated-not-relevant');
    if (relevance === 'unknown') flags.push('not-screened');
    if (ls.some((l) => l.status === 'proxy')) flags.push('proxy');
    if (ls.some((l) => l.method === 'spend-based')) flags.push('spend-based');
    return {
      category: n, relevance, reason: ans?.reason ?? '', tco2e: ls.length ? round(ls.reduce((s, l) => s + l.tco2e, 0)) : null,
      methods: [...new Set(ls.map((l) => l.method))], lineCount: ls.length, flags,
    };
  });
  return {
    lines,
    categories,
    total: round(lines.reduce((s, l) => s + l.tco2e, 0)),
    calculatedCategories: categories.filter((c) => c.lineCount).map((c) => c.category),
    relevantNotCalculated: categories.filter((c) => c.flags.includes('relevant-not-calculated')).map((c) => c.category),
    screeningComplete: categories.every((c) => c.relevance !== 'unknown'),
    warnings,
  };
}

/**
 * Long-term net-zero view across Scope 1, 2 and 3 (SBTi SME FAQ v6.2 Q25: at least 90% by the target year).
 * Base = Scope 1·2 + calculated Scope 3. Near-term SME targets stay Scope 1·2 only; this view does not change them.
 */
export function allScopesNetZero(opts: {
  baseYear: number; scope12: number; scope3: number; reductionPct: number; targetYear: number; measures: Measure[]; bauGrowthPct?: number;
}): { base: number; targetEmissions: number; path: PathwayResult } {
  if (!(opts.scope3 >= 0) || !(opts.scope12 >= 0)) throw new Error('Emissions must be non-negative numbers');
  if (!(opts.reductionPct >= 0 && opts.reductionPct <= 100)) throw new Error('Reduction must be between 0 and 100%');
  const base = round(opts.scope12 + opts.scope3);
  const targetEmissions = round(base * (1 - opts.reductionPct / 100));
  return { base, targetEmissions, path: buildMilestonePathway(opts.baseYear, base, [{ year: opts.targetYear, emissions: targetEmissions }], opts.measures, opts.bauGrowthPct ?? 0) };
}
