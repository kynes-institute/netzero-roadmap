import type { EmissionLine, EmissionResult, SourceRef } from './types.ts';
import { round } from './emissions.ts';
import type { EnergyBreakdown } from './energy.ts';
import type { MarketBasedResult } from './scope2.ts';
import type { Scope3Result } from './scope3.ts';

export interface QuestionnaireField {
  /** Field id or reference as written in the source document. */
  id: string;
  /** False when the id is a topic name rather than a question number confirmed in the source. */
  idVerified?: boolean;
  name: string;
  nameEn: string;
  ref: string;
  unit?: string;
  unitEn?: string;
  /** Fact key that fills the field. No key = this tool does not calculate the field. */
  key?: string;
  note?: string;
  noteEn?: string;
}

export interface QuestionnaireDef {
  id: string;
  title: string;
  titleEn: string;
  sheet: string;
  sheetEn: string;
  source: SourceRef;
  /** Context notes shown with the mapping (e.g. related drafts under consultation). Not used to fill fields. */
  context?: { text: string; textEn: string; textJa?: string; textZh?: string; url?: string }[];
  fields: QuestionnaireField[];
}

export type FactOrigin = 'calculated' | 'user';
export interface Fact { value: string | number; origin: FactOrigin }
export type Facts = Record<string, Fact | undefined>;

export type RowStatus = FactOrigin | 'not-calculated';
export interface QuestionnaireRow {
  id: string;
  idVerified: boolean;
  name: string;
  ref: string;
  value: string | number | null;
  unit: string;
  status: RowStatus;
  note: string;
}

/** Fill a questionnaire definition from facts. Missing facts stay blank with status "not-calculated". */
export type QuestionnaireLang = 'ko' | 'en' | 'ja' | 'zh';
const SUFFIX: Record<QuestionnaireLang, string> = { ko: '', en: 'En', ja: 'Ja', zh: 'Zh' };
/** Field in the requested language: Korean base key; ja/zh fall back to English, then Korean. */
export function pickLang(o: object, key: string, lang: QuestionnaireLang): string | undefined {
  const r = o as Record<string, unknown>;
  const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : undefined);
  if (lang === 'ko') return s(key);
  return s(key + SUFFIX[lang]) ?? s(`${key}En`) ?? s(key);
}

export function fillQuestionnaire(def: QuestionnaireDef, facts: Facts, lang: QuestionnaireLang = 'ko', vars: Record<string, string> = {}): QuestionnaireRow[] {
  const sub = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
  return def.fields.map((f) => {
    const fact = f.key ? facts[f.key] : undefined;
    const has = fact !== undefined && fact.value !== '' && !(typeof fact.value === 'number' && !Number.isFinite(fact.value));
    return {
      id: f.id,
      idVerified: f.idVerified !== false,
      name: pickLang(f, 'name', lang) ?? f.name,
      ref: f.ref,
      value: has ? fact!.value : null,
      unit: sub(pickLang(f, 'unit', lang) ?? ''),
      status: has ? fact!.origin : 'not-calculated',
      note: pickLang(f, 'note', lang) ?? '',
    };
  });
}

export interface FactsInput {
  companyName?: string;
  /** Reporting period label, e.g. "2025 (calendar year)". */
  period?: string;
  baseYear: number;
  /** Localised label of the consolidation approach, if the user chose one. */
  boundary?: string;
  emissions: EmissionResult;
  /** Market-based Scope 2 calculated from the instrument register (GHG Protocol Scope 2 Guidance). */
  market?: MarketBasedResult;
  /** Plain-text disclosure of the market-based method (instrument types, fallback factor). */
  marketMethod?: string;
  /** Plain-text list of contractual instruments (type, MWh, vintage, id). */
  instrumentsText?: string;
  /** Energy breakdown in MWh (VSME B3 para 29). When absent, the legacy MWh-only totals are used. */
  energy?: EnergyBreakdown;
  /** Revenue in the project currency (full units). */
  revenue?: number;
  /** Turnover in EUR, derived from a user-entered exchange rate. */
  turnoverEur?: number;
  target?: { text: string; emissions: number };
  factorBasis: string;
  gwp: string;
  factorsUsed: string;
  method: string;
  initiatives?: string;
  fingerprint?: string;
  tool: string;
  /** Scope 3 result. Totals are filled only when at least one line was calculated. */
  scope3?: Scope3Result;
  /** Plain-text list of calculated categories with tCO2e, e.g. "4 (12.3 tCO2e); 6 (4.5 tCO2e)". */
  scope3CategoriesText?: string;
  /** Plain-text screening summary (relevant / not relevant / not screened, with reasons). */
  scope3ScreeningText?: string;
  /** Plain-text Scope 3 method disclosure. */
  scope3MethodText?: string;
}

const isFuel = (l: EmissionLine) => l.scope === 1 && !l.factorId.startsWith('refrigerant');
const toMWh = (amount: number, unit: string): number | null => (unit === 'MWh' ? amount : unit === 'kWh' ? amount / 1000 : null);

/**
 * Energy totals in MWh. Electricity is the Scope 2 lines. Fuels are summed only when every
 * combustion line is already in an energy unit; otherwise the fuel total is unknown (null).
 */
export function energyTotals(lines: EmissionLine[]): { electricityMWh: number | null; fuelsMWh: number | null; totalMWh: number | null } {
  const elec = lines.filter((l) => l.scope === 2).map((l) => toMWh(l.amount, l.unit));
  const fuels = lines.filter(isFuel).map((l) => toMWh(l.amount, l.unit));
  const sum = (xs: (number | null)[]) => (xs.some((x) => x === null) ? null : round(xs.reduce<number>((s, x) => s + (x as number), 0), 3));
  const electricityMWh = sum(elec), fuelsMWh = sum(fuels);
  return { electricityMWh, fuelsMWh, totalMWh: electricityMWh === null || fuelsMWh === null ? null : round(electricityMWh + fuelsMWh, 3) };
}

/** Build the fact dictionary that all questionnaire mappings draw from. */
export function buildFacts(i: FactsInput): Facts {
  const c = (value: string | number | undefined | null): Fact | undefined => (value === undefined || value === null || value === '' ? undefined : { value, origin: 'calculated' });
  const u = (value: string | number | undefined | null): Fact | undefined => (value === undefined || value === null || value === '' ? undefined : { value, origin: 'user' });
  const em = i.emissions;
  const legacy = energyTotals(em.lines);
  const e = i.energy;
  const facts: Facts = {
    'company.name': u(i.companyName),
    period: c(i.period ?? String(i.baseYear)),
    baseYear: c(i.baseYear),
    boundary: u(i.boundary),
    scope1: c(em.scope1),
    scope2Location: c(em.scope2),
    scope2Market: i.market ? c(i.market.scope2Market) : undefined,
    total: c(em.total),
    totalMarket: i.market ? c(round(em.scope1 + i.market.scope2Market)) : undefined,
    'scope2.marketMethod': c(i.marketMethod),
    'scope2.instruments': c(i.instrumentsText),
    intensityRevenue: i.revenue && i.revenue > 0 ? c(round(em.total / (i.revenue / 1e6), 4)) : undefined,
    intensityEUR: i.turnoverEur && i.turnoverEur > 0 ? c(Number((em.total / i.turnoverEur).toPrecision(4))) : undefined,
    'energy.electricityMWh': c(e ? e.electricity.total : legacy.electricityMWh),
    'energy.fuelsMWh': c(e ? e.fuels.total : legacy.fuelsMWh),
    'energy.totalMWh': c(e ? e.total.total : legacy.totalMWh),
    'energy.electricity.renewable': c(e?.electricity.renewable),
    'energy.electricity.nonRenewable': c(e?.electricity.nonRenewable),
    'energy.fuels.renewable': c(e?.fuels.renewable),
    'energy.fuels.nonRenewable': c(e?.fuels.nonRenewable),
    'energy.renewable': c(e?.total.renewable),
    'energy.nonRenewable': c(e?.total.nonRenewable),
    'target.text': i.target ? c(i.target.text) : undefined,
    'target.emissions': i.target ? c(i.target.emissions) : undefined,
    factorBasis: c(i.factorBasis),
    gwp: c(i.gwp),
    factorsUsed: c(i.factorsUsed),
    method: c(i.method),
    initiatives: u(i.initiatives),
    fingerprint: c(i.fingerprint),
    tool: c(i.tool),
    'scope3.total': i.scope3 && i.scope3.lines.length ? c(i.scope3.total) : undefined,
    'scope3.categories': i.scope3 && i.scope3.lines.length ? c(i.scope3CategoriesText) : undefined,
    'scope3.screening': i.scope3 && i.scope3.categories.some((x) => x.relevance !== 'unknown') ? u(i.scope3ScreeningText) : undefined,
    'scope3.method': i.scope3 && i.scope3.lines.length ? c(i.scope3MethodText) : undefined,
    totalWithScope3: i.scope3 && i.scope3.lines.length ? c(round(em.total + i.scope3.total)) : undefined,
  };
  return facts;
}
