import type { SourceRef } from './types.ts';
import { round } from './emissions.ts';

export interface SbtiCriterion { id: string; group: string; source: string; ref: string; label: string; labelEn: string }
export interface SbtiCriteriaSet {
  id: string;
  sources: Record<string, SourceRef>;
  thresholds: {
    emissionsMaxT: number; employeesMax: number; turnoverEurMax: number; assetsEurMax: number; sizeCriteriaMin: number;
    earliestBaseYear: number; minAnnualReductionPct: number; nearTermYearsMin: number; nearTermYearsMax: number;
    recommendedTargetYear: number; maxExclusionPct: number;
  };
  criteria: SbtiCriterion[];
}

/** Optional facts. `undefined` means "not entered" and leads to "check" rather than a guess. */
export interface SbtiPrecheckInput {
  scope1: number;
  scope2Location: number;
  /** True when Scope 2 was calculated with a grid-average (location-based) factor. */
  scope2LocationBased: boolean;
  employees?: number;
  turnoverEur?: number;
  totalAssetsEur?: number;
  /** In a mandatory FLAG sector? */
  flagMandatory?: boolean;
  /** Financial institution or oil & gas? */
  fiOrOilGas?: boolean;
  /** Required to use sector-specific criteria (e.g. SDA)? */
  sectorSpecific?: boolean;
  /** Subsidiary of a parent whose combined businesses fall into the corporate route? */
  subsidiaryOfCorporate?: boolean;
  boundarySelected: boolean;
  baseYear: number;
  targetYear?: number;
  reductionPct?: number;
}

export type PrecheckStatus = 'met' | 'not-met' | 'check';
export interface PrecheckItem {
  id: string;
  status: PrecheckStatus;
  ref: string;
  label: string;
  labelEn: string;
  /** Language-neutral evidence, e.g. "2040.5 tCO2e < 10000 tCO2e". */
  observed: string;
  sub?: { id: string; status: PrecheckStatus; observed: string }[];
}

/** Minimum absolute Scope 1·2 reduction (%) under the SME checklist: annual rate × years, one decimal. */
export function minimumAmbitionPct(set: SbtiCriteriaSet, baseYear: number, targetYear: number): number {
  return round(set.thresholds.minAnnualReductionPct * (targetYear - baseYear), 1);
}

const below = (v: number | undefined, max: number): PrecheckStatus => (v === undefined || !Number.isFinite(v) ? 'check' : v < max ? 'met' : 'not-met');
const isFalse = (v: boolean | undefined): PrecheckStatus => (v === undefined ? 'check' : v ? 'not-met' : 'met');

/** Pre-check SBTi SME route eligibility and near-term target criteria. Indicative only. */
export function precheckSbtiSme(set: SbtiCriteriaSet, i: SbtiPrecheckInput): PrecheckItem[] {
  const t = set.thresholds;
  const s12 = round(i.scope1 + i.scope2Location, 3);
  const out: Record<string, Omit<PrecheckItem, 'id' | 'ref' | 'label' | 'labelEn'>> = {};
  out['elig-emissions'] = { status: s12 < t.emissionsMaxT ? 'met' : 'not-met', observed: `${s12} tCO2e ${s12 < t.emissionsMaxT ? '<' : '≥'} ${t.emissionsMaxT} tCO2e` };
  out['elig-fi-og'] = { status: isFalse(i.fiOrOilGas), observed: i.fiOrOilGas === undefined ? '—' : String(i.fiOrOilGas) };
  out['elig-sector'] = { status: isFalse(i.sectorSpecific), observed: i.sectorSpecific === undefined ? '—' : String(i.sectorSpecific) };
  out['elig-subsidiary'] = { status: isFalse(i.subsidiaryOfCorporate), observed: i.subsidiaryOfCorporate === undefined ? '—' : String(i.subsidiaryOfCorporate) };
  const sub = [
    { id: 'employees', status: below(i.employees, t.employeesMax), observed: i.employees === undefined ? '—' : `${i.employees} / < ${t.employeesMax}` },
    { id: 'turnover', status: below(i.turnoverEur, t.turnoverEurMax), observed: i.turnoverEur === undefined ? '—' : `€${Math.round(i.turnoverEur)} / < €${t.turnoverEurMax}` },
    { id: 'assets', status: below(i.totalAssetsEur, t.assetsEurMax), observed: i.totalAssetsEur === undefined ? '—' : `€${Math.round(i.totalAssetsEur)} / < €${t.assetsEurMax}` },
    { id: 'flag', status: isFalse(i.flagMandatory), observed: i.flagMandatory === undefined ? '—' : String(i.flagMandatory) },
  ];
  const met = sub.filter((s) => s.status === 'met').length, unknown = sub.filter((s) => s.status === 'check').length;
  out['elig-size'] = { status: met >= t.sizeCriteriaMin ? 'met' : met + unknown < t.sizeCriteriaMin ? 'not-met' : 'check', observed: `${met}/4 (≥ ${t.sizeCriteriaMin})`, sub };
  out['base-year'] = { status: i.baseYear >= t.earliestBaseYear ? 'met' : 'not-met', observed: `${i.baseYear} ${i.baseYear >= t.earliestBaseYear ? '≥' : '<'} ${t.earliestBaseYear}` };
  out['base-year-full'] = { status: 'check', observed: String(i.baseYear) };
  out['s2-location'] = { status: i.scope2LocationBased ? 'met' : 'check', observed: `${i.scope2Location} tCO2e` };
  out['boundary'] = { status: i.boundarySelected ? 'met' : 'check', observed: i.boundarySelected ? '✓' : '—' };
  out['exclusions'] = { status: 'check', observed: `≤ ${t.maxExclusionPct}%` };
  if (i.targetYear === undefined) out['target-year'] = { status: 'check', observed: '—' };
  else if (i.targetYear === t.recommendedTargetYear) out['target-year'] = { status: 'met', observed: String(i.targetYear) };
  else out['target-year'] = { status: 'check', observed: `${i.targetYear} (${t.nearTermYearsMin}–${t.nearTermYearsMax})` };
  if (i.targetYear === undefined || i.reductionPct === undefined) out['ambition'] = { status: 'check', observed: '—' };
  else {
    const min = minimumAmbitionPct(set, i.baseYear, i.targetYear);
    out['ambition'] = { status: i.reductionPct >= min ? 'met' : 'not-met', observed: `${i.reductionPct}% ${i.reductionPct >= min ? '≥' : '<'} ${min}%` };
  }
  out['scope3'] = { status: 'check', observed: '—' };
  return set.criteria.map((c) => {
    const r = out[c.id];
    if (!r) throw new Error(`No evaluation for SBTi criterion ${c.id}`);
    return { id: c.id, ref: c.ref, label: c.label, labelEn: c.labelEn, ...r };
  });
}
