import type { TargetResult, TargetRule } from './types.ts';
import { round } from './emissions.ts';

/** Compute an absolute Scope 1·2 target from a rule and base-year emissions. */
export function computeTarget(rule: TargetRule, baseYear: number, baseEmissions: number): TargetResult {
  if (!(baseEmissions >= 0)) throw new Error('Base emissions must be a non-negative number');
  const pct = rule.reductionPctByBaseYear[String(baseYear)];
  if (pct === undefined) {
    throw new Error(`Rule ${rule.id} does not define a reduction for base year ${baseYear}`);
  }
  if (baseYear >= rule.targetYear) throw new Error('Base year must be before the target year');
  return {
    ruleId: rule.id,
    baseYear,
    targetYear: rule.targetYear,
    reductionPct: pct,
    baseEmissions,
    targetEmissions: round(baseEmissions * (1 - pct / 100)),
    confirmed: !(rule.unconfirmedBaseYears ?? []).includes(String(baseYear)),
  };
}
