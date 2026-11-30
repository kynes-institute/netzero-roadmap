import type { TargetResult, TargetRule } from './types.ts';
import { round } from './emissions.ts';

/** Target years a rule supports for a base year: the table columns if the rule has a table, else the rule's single target year. */
export function targetYearsFor(rule: TargetRule, baseYear: number): number[] {
  const row = rule.reductionPctTable?.[String(baseYear)];
  if (row) return Object.keys(row).map(Number).filter((y) => y > baseYear).sort((a, b) => a - b);
  return rule.reductionPctByBaseYear[String(baseYear)] === undefined ? [] : [rule.targetYear];
}

/**
 * Compute an absolute Scope 1·2 target from a rule and base-year emissions.
 * `targetYear` defaults to the rule's target year; other years are allowed only when the rule has a table for them.
 */
export function computeTarget(rule: TargetRule, baseYear: number, baseEmissions: number, targetYear = rule.targetYear): TargetResult {
  if (!(baseEmissions >= 0)) throw new Error('Base emissions must be a non-negative number');
  const fromTable = rule.reductionPctTable?.[String(baseYear)]?.[String(targetYear)];
  const pct = fromTable ?? (targetYear === rule.targetYear ? rule.reductionPctByBaseYear[String(baseYear)] : undefined);
  if (pct === undefined) {
    throw new Error(`Rule ${rule.id} does not define a reduction for base year ${baseYear} and target year ${targetYear}`);
  }
  if (baseYear >= targetYear) throw new Error('Base year must be before the target year');
  return {
    ruleId: rule.id,
    baseYear,
    targetYear,
    reductionPct: pct,
    baseEmissions,
    targetEmissions: round(baseEmissions * (1 - pct / 100)),
    confirmed: !(rule.unconfirmedBaseYears ?? []).includes(String(baseYear)),
  };
}
