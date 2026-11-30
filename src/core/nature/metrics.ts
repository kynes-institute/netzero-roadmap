/**
 * TNFD core global disclosure metrics (Recommendations, Annex 1, October 2026).
 * Three metrics are derived from site inputs (C1.0 controlled area, C2.1 total discharge, C3.0 water from
 * water-scarce areas) and GHG is taken from the climate results; every other metric is a user entry,
 * marked not applicable, or left as not calculated. No default values or factors are used.
 */

export type MetricKind = 'ghg' | 'c1.0' | 'c2.1' | 'c3.0' | 'user' | 'text';
export interface MetricField { key: string; name: string; nameEn: string; unit: string }
export interface MetricDef {
  id: string; numbered?: boolean; table: string; page: number; group: 'dependency-impact' | 'state-of-nature' | 'risk-opportunity';
  indicator: string; indicatorEn: string; metric: string; metricKo: string; unit: string; unitEn?: string;
  kind: MetricKind; fields: MetricField[];
}
export interface MetricsData { id: string; version: string; metrics: MetricDef[] }
/** The parts of a definition that determine the result (stored in verification packages). */
export type MetricDefCore = Pick<MetricDef, 'id' | 'table' | 'page' | 'unit' | 'kind'> & { fields: Pick<MetricField, 'key' | 'unit'>[] };
export const coreDefs = (defs: MetricDefCore[]): MetricDefCore[] => defs.map((d) => ({ id: d.id, table: d.table, page: d.page, unit: d.unit, kind: d.kind, fields: d.fields.map((f) => ({ key: f.key, unit: f.unit })) }));

export const WATER_SOURCES = ['surface', 'groundwater', 'seawater', 'produced', 'third-party'] as const;
export type WaterSource = (typeof WATER_SOURCES)[number];

/** Site values used by the metrics. `waterScarce` comes from the Locate step (null = no stress value). */
export interface MetricSite { id: string; areaHa?: number; withdrawalM3?: number; dischargeM3?: number; waterSource?: WaterSource; waterScarce: boolean | null }

/** User entry for one metric: numbers by field key, a free-text note, or not applicable with a reason. */
export interface MetricEntry { v?: Record<string, number>; text?: string; na?: boolean; reason?: string }

export interface GhgInput { scope1: number; scope2Location: number; scope2Market?: number; scope3?: number | null }

export type MetricStatus = 'calculated' | 'user' | 'not-calculated' | 'not-applicable';
export interface MetricPart { key: string; value: number | null; unit: string; origin: 'calculated' | 'user' }
export type MetricNote =
  | 'sites-missing-area' | 'split-mismatch' | 'undetermined-sites' | 'missing-discharge' | 'negative-consumption'
  | 'no-scarce-sites' | 'from-climate' | 'scope3-not-calculated';
export interface MetricRow {
  id: string;
  status: MetricStatus;
  /** Headline value in the metric unit (null when the metric has no single number). */
  value: number | null;
  unit: string;
  parts: MetricPart[];
  /** Formula text for calculated values (language-neutral). */
  formula: string;
  notes: MetricNote[];
  /** Site ids involved in a note (e.g. sites without a stress value). */
  noteSites: string[];
  /** Water sources of the water-scarce sites (C3.0). */
  sources: WaterSource[];
  text: string;
  reason: string;
  clause: string;
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** 12 significant digits removes floating noise from sums and unit conversions. */
const tidy = (v: number) => Number(v.toPrecision(12));
const sum = (xs: number[]) => tidy(xs.reduce((s, x) => s + x, 0));
const fmt = (v: number) => String(tidy(v));

/** Clause reference as written in Annex 1 (table and page of the October 2026 Recommendations). */
export const metricClause = (d: Pick<MetricDefCore, 'table' | 'page'>) => `TNFD Recommendations (Oct 2026) Annex 1 ${d.table}, p. ${d.page}`;

function userParts(def: MetricDefCore, e: MetricEntry | undefined): MetricPart[] {
  return def.fields.map((f) => ({ key: f.key, value: fin(e?.v?.[f.key]) ? tidy(e!.v![f.key]) : null, unit: f.unit, origin: 'user' as const }));
}
const hasUser = (parts: MetricPart[], e?: MetricEntry) => parts.some((p) => p.origin === 'user' && p.value !== null) || !!e?.text?.trim();

/** C1.0: controlled/managed area = Σ site area (ha) / 100; total = sum of the components that have a value. */
export function c10(sites: MetricSite[], e?: MetricEntry, def?: MetricDefCore) {
  const withArea = sites.filter((s) => fin(s.areaHa));
  const controlled = withArea.length ? tidy(sum(withArea.map((s) => s.areaHa!)) / 100) : null;
  const user = def ? userParts(def, e) : [];
  const parts: MetricPart[] = [{ key: 'controlled', value: controlled, unit: 'km²', origin: 'calculated' }, ...user];
  const vals = parts.map((p) => p.value).filter(fin);
  const value = vals.length ? sum(vals) : null;
  const formula = controlled === null ? '' : `Σ ${withArea.map((s) => fmt(s.areaHa!)).join(' + ')} ha ÷ 100 = ${fmt(controlled)} km²${user.some((p) => p.value !== null) ? `; ${vals.map(fmt).join(' + ')} = ${fmt(value!)} km²` : ''}`;
  const notes: MetricNote[] = withArea.length && withArea.length < sites.length ? ['sites-missing-area'] : [];
  return { parts, value, formula, notes, noteSites: sites.filter((s) => !fin(s.areaHa)).map((s) => s.id), calculated: controlled !== null };
}

/** C2.1: total discharge = Σ site discharge; freshwater/other split entered by the user and checked against the total. */
export function c21(sites: MetricSite[], e?: MetricEntry, def?: MetricDefCore) {
  const withD = sites.filter((s) => fin(s.dischargeM3));
  const total = withD.length ? sum(withD.map((s) => s.dischargeM3!)) : null;
  const user = def ? userParts(def, e) : [];
  const parts: MetricPart[] = [{ key: 'total', value: total, unit: 'm³', origin: 'calculated' }, ...user];
  const split = user.filter((p) => p.value !== null);
  const notes: MetricNote[] = total !== null && split.length === user.length && user.length > 0 && Math.abs(sum(split.map((p) => p.value!)) - total) > 1e-6 * Math.max(1, total) ? ['split-mismatch'] : [];
  const formula = total === null ? '' : `Σ ${withD.map((s) => fmt(s.dischargeM3!)).join(' + ')} m³ = ${fmt(total)} m³`;
  return { parts, value: total, formula, notes, calculated: total !== null };
}

/**
 * C3.0: withdrawal and consumption from water-scarce areas.
 * withdrawal = Σ_s withdrawal_s × scarce_s; consumption = Σ_s (withdrawal_s − discharge_s) × scarce_s (Annex 1 fn 75).
 * Sites without a stress value are left out and listed; consumption is null when a scarce site has no discharge.
 * When no site with withdrawal has a stress value, both values are null (not determined) rather than 0.
 */
export function c30(sites: MetricSite[]) {
  const withW = sites.filter((s) => fin(s.withdrawalM3));
  const undetermined = withW.filter((s) => s.waterScarce === null).map((s) => s.id);
  // Sites with withdrawal and a stress value; with none, the metric cannot be determined (not reported as 0).
  const determined = withW.filter((s) => s.waterScarce !== null);
  const scarce = withW.filter((s) => s.waterScarce === true);
  const withdrawal = determined.length ? sum(scarce.map((s) => s.withdrawalM3!)) : null;
  const missingDischarge = scarce.filter((s) => !fin(s.dischargeM3)).map((s) => s.id);
  const consumption = determined.length && !missingDischarge.length ? sum(scarce.map((s) => s.withdrawalM3! - s.dischargeM3!)) : null;
  const notes: MetricNote[] = [];
  if (undetermined.length) notes.push('undetermined-sites');
  if (missingDischarge.length) notes.push('missing-discharge');
  if (consumption !== null && consumption < 0) notes.push('negative-consumption');
  if (determined.length && !scarce.length) notes.push('no-scarce-sites');
  const flag = (s: MetricSite) => (s.waterScarce === true ? 1 : 0);
  const formula = determined.length
    ? `Σ ${determined.map((s) => `${fmt(s.withdrawalM3!)} × ${flag(s)}`).join(' + ')} = ${fmt(withdrawal!)} m³`
      + (consumption !== null && scarce.length ? `; Σ ${scarce.map((s) => `(${fmt(s.withdrawalM3!)} − ${fmt(s.dischargeM3!)})`).join(' + ')} = ${fmt(consumption)} m³` : '')
    : '';
  const sources = [...new Set(scarce.map((s) => s.waterSource).filter((x): x is WaterSource => !!x))].sort((a, b) => WATER_SOURCES.indexOf(a) - WATER_SOURCES.indexOf(b));
  return {
    parts: [{ key: 'withdrawal', value: withdrawal, unit: 'm³', origin: 'calculated' as const }, { key: 'consumption', value: consumption, unit: 'm³', origin: 'calculated' as const }],
    value: withdrawal, formula, notes, noteSites: [...undetermined, ...missingDischarge], sources, calculated: determined.length > 0,
  };
}

/** All core metrics in Annex 1 order. */
export function computeCoreMetrics(data: { metrics: MetricDefCore[] }, input: { sites: MetricSite[]; entries: Record<string, MetricEntry | undefined>; ghg?: GhgInput | null }): MetricRow[] {
  return data.metrics.map((def) => {
    const e = input.entries[def.id];
    const base: MetricRow = { id: def.id, status: 'not-calculated', value: null, unit: def.unit, parts: [], formula: '', notes: [], noteSites: [], sources: [], text: e?.text?.trim() ?? '', reason: e?.reason?.trim() ?? '', clause: metricClause(def) };
    if (e?.na) return { ...base, status: 'not-applicable' };
    switch (def.kind) {
      case 'ghg': {
        const g = input.ghg;
        if (!g || !(g.scope1 + g.scope2Location > 0 || (g.scope3 ?? 0) > 0)) return base;
        const parts: MetricPart[] = [
          { key: 'scope1', value: tidy(g.scope1), unit: 'tCO2e', origin: 'calculated' },
          { key: 'scope2Location', value: tidy(g.scope2Location), unit: 'tCO2e', origin: 'calculated' },
          ...(fin(g.scope2Market) ? [{ key: 'scope2Market', value: tidy(g.scope2Market), unit: 'tCO2e', origin: 'calculated' as const }] : []),
          { key: 'scope3', value: fin(g.scope3) && g.scope3 > 0 ? tidy(g.scope3) : null, unit: 'tCO2e', origin: 'calculated' },
        ];
        return { ...base, status: 'calculated', value: tidy(g.scope1 + g.scope2Location), parts, notes: ['from-climate', ...(fin(g.scope3) && g.scope3 > 0 ? [] : ['scope3-not-calculated' as const])] };
      }
      case 'c1.0': {
        const r = c10(input.sites, e, def);
        const status: MetricStatus = r.calculated ? 'calculated' : hasUser(r.parts, e) ? 'user' : 'not-calculated';
        return { ...base, status, value: r.value, parts: r.parts, formula: r.formula, notes: r.notes, noteSites: r.notes.length ? r.noteSites : [] };
      }
      case 'c2.1': {
        const r = c21(input.sites, e, def);
        const status: MetricStatus = r.calculated ? 'calculated' : hasUser(r.parts, e) ? 'user' : 'not-calculated';
        return { ...base, status, value: r.value, parts: r.parts, formula: r.formula, notes: r.notes };
      }
      case 'c3.0': {
        const r = c30(input.sites);
        return { ...base, status: r.calculated ? 'calculated' : e?.text?.trim() ? 'user' : 'not-calculated', value: r.value, parts: r.parts, formula: r.formula, notes: r.notes, noteSites: r.noteSites, sources: r.sources };
      }
      default: {
        const parts = userParts(def, e);
        const status: MetricStatus = hasUser(parts, e) ? 'user' : 'not-calculated';
        const single = parts.length === 1 ? parts[0].value : null;
        return { ...base, status, value: single, parts };
      }
    }
  });
}

/** Count of rows by status (for the report summary and the disclosure drafts). */
export function metricStatusCounts(rows: MetricRow[]): Record<MetricStatus, number> {
  const out: Record<MetricStatus, number> = { calculated: 0, user: 0, 'not-calculated': 0, 'not-applicable': 0 };
  for (const r of rows) out[r.status]++;
  return out;
}
