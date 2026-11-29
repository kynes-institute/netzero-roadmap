import type { ActivityInput, EmissionFactor, EmissionLine, EmissionResult } from './types.ts';

/** Round to a fixed number of decimals without floating noise. */
export function round(value: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round((value + Number.EPSILON) * f) / f;
}

/**
 * Compute Scope 1·2 emissions from activity data.
 * Unknown factor ids throw; negative amounts throw. Unverified factors are reported in `warnings`.
 */
export function computeEmissions(inputs: ActivityInput[], factors: EmissionFactor[]): EmissionResult {
  const byId = new Map(factors.map((f) => [f.id, f]));
  const lines: EmissionLine[] = [];
  const warnings: string[] = [];
  for (const input of inputs) {
    const factor = byId.get(input.factorId);
    if (!factor) throw new Error(`Unknown emission factor: ${input.factorId}`);
    if (!Number.isFinite(input.amount) || input.amount < 0) {
      throw new Error(`Invalid amount for ${input.factorId}: ${input.amount}`);
    }
    if (input.amount === 0) continue;
    if (factor.status !== 'verified' && !warnings.includes(factor.id)) warnings.push(factor.id);
    lines.push({
      factorId: factor.id,
      label: factor.label,
      scope: factor.scope,
      amount: input.amount,
      unit: factor.unit,
      tco2e: round(input.amount * factor.tco2ePerUnit),
      source: factor.source,
      factorStatus: factor.status,
    });
  }
  const scope1 = round(lines.filter((l) => l.scope === 1).reduce((s, l) => s + l.tco2e, 0));
  const scope2 = round(lines.filter((l) => l.scope === 2).reduce((s, l) => s + l.tco2e, 0));
  return { lines, scope1, scope2, total: round(scope1 + scope2), warnings };
}
