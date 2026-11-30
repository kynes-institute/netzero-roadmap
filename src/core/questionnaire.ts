import type { EmissionLine, EmissionResult, SourceRef } from './types.ts';
import { round } from './emissions.ts';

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
export function fillQuestionnaire(def: QuestionnaireDef, facts: Facts, lang: 'ko' | 'en' = 'ko', vars: Record<string, string> = {}): QuestionnaireRow[] {
  const sub = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
  return def.fields.map((f) => {
    const fact = f.key ? facts[f.key] : undefined;
    const has = fact !== undefined && fact.value !== '' && !(typeof fact.value === 'number' && !Number.isFinite(fact.value));
    return {
      id: f.id,
      idVerified: f.idVerified !== false,
      name: lang === 'en' ? f.nameEn : f.name,
      ref: f.ref,
      value: has ? fact!.value : null,
      unit: sub((lang === 'en' ? f.unitEn ?? f.unit : f.unit) ?? ''),
      status: has ? fact!.origin : 'not-calculated',
      note: (lang === 'en' ? f.noteEn : f.note) ?? '',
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
  /** Market-based Scope 2 entered by the user (this tool does not calculate it). */
  scope2Market?: number;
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
  const energy = energyTotals(em.lines);
  const facts: Facts = {
    'company.name': u(i.companyName),
    period: c(i.period ?? String(i.baseYear)),
    baseYear: c(i.baseYear),
    boundary: u(i.boundary),
    scope1: c(em.scope1),
    scope2Location: c(em.scope2),
    scope2Market: i.scope2Market !== undefined && Number.isFinite(i.scope2Market) ? u(i.scope2Market) : undefined,
    total: c(em.total),
    intensityRevenue: i.revenue && i.revenue > 0 ? c(round(em.total / (i.revenue / 1e6), 4)) : undefined,
    intensityEUR: i.turnoverEur && i.turnoverEur > 0 ? c(Number((em.total / i.turnoverEur).toPrecision(4))) : undefined,
    'energy.electricityMWh': c(energy.electricityMWh),
    'energy.fuelsMWh': c(energy.fuelsMWh),
    'energy.totalMWh': c(energy.totalMWh),
    'target.text': i.target ? c(i.target.text) : undefined,
    'target.emissions': i.target ? c(i.target.emissions) : undefined,
    factorBasis: c(i.factorBasis),
    gwp: c(i.gwp),
    factorsUsed: c(i.factorsUsed),
    method: c(i.method),
    initiatives: u(i.initiatives),
    fingerprint: c(i.fingerprint),
    tool: c(i.tool),
  };
  return facts;
}
