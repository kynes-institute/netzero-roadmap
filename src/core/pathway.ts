import type { CashflowPoint, Measure, PathwayResult, TargetResult } from './types.ts';
import { round } from './emissions.ts';

export interface Milestone { year: number; emissions: number }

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

/** Simple payback in years; null when there is no saving. */
export function simplePayback(capexKrw: number, annualSavingKrw: number, subsidyPct = 0): number | null {
  if (annualSavingKrw <= 0) return null;
  return round((capexKrw * (1 - subsidyPct / 100)) / annualSavingKrw, 2);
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
  const out: CashflowPoint[] = [];
  let cumulative = 0;
  for (let year = fromYear; year <= toYear; year++) {
    const investmentKrw = measures
      .filter((m) => m.startYear === year)
      .reduce((s, m) => s + m.capexKrw * (1 - subsidyPct / 100), 0);
    const savingKrw = measures
      .filter((m) => m.startYear + savingLagYears <= year)
      .reduce((s, m) => s + m.annualSavingKrw, 0);
    const netKrw = savingKrw - investmentKrw;
    cumulative += netKrw;
    out.push({ year, investmentKrw: Math.round(investmentKrw), savingKrw: Math.round(savingKrw), netKrw: Math.round(netKrw), cumulativeKrw: Math.round(cumulative) });
  }
  return out;
}

/**
 * Break-even year: the first year from which cumulative cash flow stays non-negative
 * until the end of the horizon. Null if it never recovers or was never negative.
 */
export function breakEvenYear(points: CashflowPoint[]): number | null {
  let lastNegative = -1;
  points.forEach((p, i) => { if (p.cumulativeKrw < 0) lastNegative = i; });
  if (lastNegative === -1 || lastNegative === points.length - 1) return null;
  return points[lastNegative + 1].year;
}
