import type { EmissionFactor } from './types.ts';
import { round } from './emissions.ts';

/** A yearly change in one energy carrier, in the factor's unit. Negative = less use (a saving). */
export interface EnergyChange { factorId: string; delta: number }

/** User-entered unit prices in the project currency per factor unit (e.g. per MWh, per 천Nm3, per kL). No defaults are shipped. */
export type UnitPrices = Record<string, number | undefined>;

export interface MeasureEstimate {
  /** Annual reduction, tCO2e/yr (positive = fewer emissions). */
  reductionT: number;
  /** Annual cost saving in the project currency per year; null when a needed price is missing. */
  annualSaving: number | null;
  missingPrices: string[];
}

/**
 * Estimate a measure's annual effect from energy changes, e.g. an inverter saving 380 MWh,
 * or a heat pump that cuts 100 천Nm3 of gas and adds 300 MWh of power (delta -100 and +300).
 */
export function estimateFromEnergy(changes: EnergyChange[], factors: EmissionFactor[], prices: UnitPrices = {}): MeasureEstimate {
  const byId = new Map(factors.map((f) => [f.id, f]));
  let dEmissions = 0, dCost = 0;
  const missing: string[] = [];
  for (const c of changes) {
    if (!Number.isFinite(c.delta) || c.delta === 0) continue;
    const f = byId.get(c.factorId);
    if (!f) throw new Error(`Unknown emission factor: ${c.factorId}`);
    dEmissions += c.delta * f.tco2ePerUnit;
    const p = prices[c.factorId];
    if (p === undefined || !Number.isFinite(p)) missing.push(c.factorId);
    else dCost += c.delta * p;
  }
  return {
    reductionT: round(-dEmissions, 3),
    annualSaving: missing.length ? null : Math.round(-dCost),
    missingPrices: missing,
  };
}
