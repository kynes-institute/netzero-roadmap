import type { CashflowPoint, Measure, PathwayResult, TargetResult } from './types.ts';
import { round } from './emissions.ts';

export interface Milestone { year: number; emissions: number }

/** First year in which a measure may start: the year after the base year (the base year is the reference inventory). */
export const firstMeasureYear = (baseYear: number): number => baseYear + 1;

/** Measures whose start year is not a whole year after the base year. */
export function invalidMeasureStartYears<M extends Pick<Measure, 'startYear'>>(baseYear: number, measures: M[]): M[] {
  return measures.filter((m) => !Number.isInteger(m.startYear) || m.startYear < firstMeasureYear(baseYear));
}

/** Throws when a measure starts in or before the base year, naming each such measure. */
export function checkMeasureStartYears(baseYear: number, measures: Pick<Measure, 'startYear' | 'name'>[]): void {
  const bad = invalidMeasureStartYears(baseYear, measures);
  if (bad.length) throw new Error(`Measure start year must be ${firstMeasureYear(baseYear)} or later (after the base year ${baseYear}): ${bad.map((m) => `${m.name} (${m.startYear})`).join(', ')}`);
}

/**
 * Moves start years before the first allowed year (or not whole years) to the first allowed year.
 * Returns the corrected list and the original entries that were changed, for a message to the user.
 */
export function clampMeasureStartYears<M extends Pick<Measure, 'startYear'>>(baseYear: number, measures: M[]): { measures: M[]; adjusted: M[] } {
  const adjusted = invalidMeasureStartYears(baseYear, measures);
  if (!adjusted.length) return { measures, adjusted };
  return { measures: measures.map((m) => (adjusted.includes(m) ? { ...m, startYear: firstMeasureYear(baseYear) } : m)), adjusted };
}

/**
 * Year-by-year pathway through one or more milestones.
 * The target path is piecewise linear from the base year through each milestone.
 * A measure counts in full from its start year onward (no ramp-up). Emissions follow the
 * base-year level unless `bauGrowthPct` (annual activity growth) is given.
 * `gapT` is measured at the last milestone.
 */
export function buildMilestonePathway(
  baseYear: number,
  baseEmissions: number,
  milestones: Milestone[],
  measures: Measure[],
  bauGrowthPct = 0,
): PathwayResult {
  const ms = [...milestones].sort((a, b) => a.year - b.year);
  if (!ms.length) throw new Error('At least one milestone is required');
  if (ms[0].year <= baseYear) throw new Error('Milestones must be after the base year');
  checkMeasureStartYears(baseYear, measures);
  const knots = [{ year: baseYear, emissions: baseEmissions }, ...ms];
  const targetAt = (year: number) => {
    for (let i = 1; i < knots.length; i++) {
      const a = knots[i - 1], b = knots[i];
      if (year <= b.year) return a.emissions + ((b.emissions - a.emissions) * (year - a.year)) / (b.year - a.year);
    }
    return knots[knots.length - 1].emissions;
  };
  const endYear = ms[ms.length - 1].year;
  const points = [];
  for (let year = baseYear; year <= endYear; year++) {
    const bau = baseEmissions * (1 + bauGrowthPct / 100) ** (year - baseYear);
    const cut = measures.filter((m) => m.startYear <= year).reduce((s, m) => s + m.reductionT, 0);
    points.push({ year, targetPath: round(targetAt(year), 1), plannedPath: round(Math.max(0, bau - cut), 1) });
  }
  const last = points[points.length - 1];
  return {
    points,
    gapT: round(Math.max(0, last.plannedPath - ms[ms.length - 1].emissions), 1),
    totalMeasureReductionT: round(measures.filter((m) => m.startYear <= endYear).reduce((s, m) => s + m.reductionT, 0), 1),
  };
}

/** Single-target pathway (straight line from base year to the target year). */
export function buildPathway(target: TargetResult, measures: Measure[], bauGrowthPct = 0): PathwayResult {
  return buildMilestonePathway(target.baseYear, target.baseEmissions, [{ year: target.targetYear, emissions: target.targetEmissions }], measures, bauGrowthPct);
}

const checkSubsidy = (pct: number) => {
  if (!(pct >= 0 && pct <= 100)) throw new Error('Subsidy must be between 0 and 100%');
};

/** Simple payback in years; null when there is no saving. Throws when the subsidy is outside 0–100%. */
export function simplePayback(capex: number, annualSaving: number, subsidyPct = 0): number | null {
  checkSubsidy(subsidyPct);
  if (annualSaving <= 0) return null;
  return round((capex * (1 - subsidyPct / 100)) / annualSaving, 2);
}

/**
 * Cumulative cash flow from the company's point of view.
 * Investment (net of subsidy) is paid in the start year; savings begin `savingLagYears` later.
 */
export function cashflow(
  measures: Measure[],
  fromYear: number,
  toYear: number,
  subsidyPct = 0,
  savingLagYears = 1,
): CashflowPoint[] {
  checkSubsidy(subsidyPct);
  const out: CashflowPoint[] = [];
  let cumulative = 0;
  for (let year = fromYear; year <= toYear; year++) {
    const investment = measures
      .filter((m) => m.startYear === year)
      .reduce((s, m) => s + m.capex * (1 - subsidyPct / 100), 0);
    const saving = measures
      .filter((m) => m.startYear + savingLagYears <= year)
      .reduce((s, m) => s + m.annualSaving, 0);
    const net = saving - investment;
    cumulative += net;
    out.push({ year, investment: Math.round(investment), saving: Math.round(saving), net: Math.round(net), cumulative: Math.round(cumulative) });
  }
  return out;
}

/**
 * First year of a cash-flow table that starts after the base year: the year after the base year, or the earliest
 * measure start year when that is earlier, so that every measure's investment falls inside the table.
 */
export function cashflowStartYear(baseYear: number, measures: Pick<Measure, 'startYear'>[]): number {
  const starts = measures.map((m) => m.startYear).filter((y) => Number.isInteger(y));
  return Math.min(baseYear + 1, ...starts);
}

/**
 * Break-even year: the first year from which cumulative cash flow stays non-negative
 * until the end of the horizon. Null if it never recovers or was never negative.
 */
export function breakEvenYear(points: CashflowPoint[]): number | null {
  let lastNegative = -1;
  points.forEach((p, i) => { if (p.cumulative < 0) lastNegative = i; });
  if (lastNegative === -1 || lastNegative === points.length - 1) return null;
  return points[lastNegative + 1].year;
}
