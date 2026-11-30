import type { EmissionLine } from './types.ts';
import { round } from './emissions.ts';

/** Calorific value of one fuel, as given in its source (e.g. 38.5 MJ per Nm3, NCV). */
export interface FuelEnergy {
  factorId: string;
  fuel: string;
  /** NCV (net), GCV/HHV (gross). */
  basis: string;
  energyPerBaseUnit: number;
  /** Key of `joulesPerUnit`, e.g. "MJ" or "mmBtu". */
  energyUnit: string;
  baseUnit: string;
  /** Base units per emission-factor unit, e.g. 1000 Nm3 per 천Nm3. */
  baseUnitsPerFactorUnit: number;
  renewable: boolean;
  source: string;
  note?: string;
}

export interface EnergyContentData {
  dataset: string;
  version: string;
  sources: Record<string, { title: string; url: string; version?: string }>;
  joulesPerUnit: Record<string, number | { value: number; source: string } | string>;
  fuels: Record<string, FuelEnergy[]>;
}

const J_PER_MWH = 3.6e9;

/** Joules per energy unit from the data file; undefined for non-energy units. */
export function joulesPer(data: EnergyContentData, unit: string): number | undefined {
  const v = data.joulesPerUnit[unit];
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object') return v.value;
  return undefined;
}

/** MWh per one emission-factor unit of a fuel, or null when no calorific value is available. */
export function mwhPerFactorUnit(data: EnergyContentData, country: string, factorId: string, factorUnit: string): { mwh: number; fuel?: FuelEnergy } | null {
  const fuel = (data.fuels[country] ?? []).find((f) => f.factorId === factorId);
  if (fuel) {
    const j = joulesPer(data, fuel.energyUnit);
    if (j === undefined) throw new Error(`Unknown energy unit ${fuel.energyUnit} for ${factorId}`);
    return { mwh: (fuel.energyPerBaseUnit * fuel.baseUnitsPerFactorUnit * j) / J_PER_MWH, fuel };
  }
  const j = joulesPer(data, factorUnit);
  return j === undefined ? null : { mwh: j / J_PER_MWH };
}

export interface EnergyRow { factorId: string; amount: number; unit: string; mwh: number | null; basis: string; renewable: boolean | null; formula: string }
export interface EnergyBreakdown {
  electricity: { renewable: number | null; nonRenewable: number | null; total: number | null; gridMWh: number | null; onsiteRenewableMWh: number; purchasedRenewableMWh: number };
  fuels: { renewable: number | null; nonRenewable: number | null; total: number | null };
  total: { renewable: number | null; nonRenewable: number | null; total: number | null };
  rows: EnergyRow[];
}

const isFuel = (l: EmissionLine) => l.scope === 1 && !l.factorId.startsWith('refrigerant');
const num = (v: number) => String(Number(v.toPrecision(12)));

/**
 * Energy consumption in MWh for EFRAG VSME B3 (para 29, guidance paras 82–84).
 * - Electricity = grid electricity (Scope 2 lines) + on-site renewable generation consumed (certificates retained).
 * - Renewable electricity = on-site renewable + purchased renewable instruments applied in the market-based method (capped at grid use).
 * - Fuels are converted with the calorific values in `data`; a fuel without one makes the fuel totals null (not calculated).
 */
export function energyBreakdown(
  lines: EmissionLine[],
  data: EnergyContentData,
  country: string,
  opts: { onsiteRenewableMWh?: number; purchasedRenewableMWh?: number } = {},
): EnergyBreakdown {
  const rows: EnergyRow[] = [];
  let gridMWh: number | null = 0;
  for (const l of lines.filter((x) => x.scope === 2)) {
    const c = mwhPerFactorUnit(data, country, l.factorId, l.unit);
    const mwh = c ? l.amount * c.mwh : null;
    rows.push({ factorId: l.factorId, amount: l.amount, unit: l.unit, mwh: mwh === null ? null : round(mwh, 3), basis: '', renewable: null, formula: mwh === null ? '' : `${num(l.amount)} ${l.unit} = ${num(round(mwh, 3))} MWh` });
    gridMWh = gridMWh === null || mwh === null ? null : gridMWh + mwh;
  }
  let fuelRen: number | null = 0, fuelNon: number | null = 0;
  for (const l of lines.filter(isFuel)) {
    const c = mwhPerFactorUnit(data, country, l.factorId, l.unit);
    const mwh = c ? l.amount * c.mwh : null;
    const renewable = c?.fuel ? c.fuel.renewable : null;
    const f = c?.fuel;
    const formula = mwh === null ? '' : f && f.baseUnitsPerFactorUnit !== 1
      ? `${num(l.amount)} ${l.unit} × ${num(f.baseUnitsPerFactorUnit)} ${f.baseUnit}/${l.unit} × ${num(f.energyPerBaseUnit)} ${f.energyUnit}/${f.baseUnit} (${f.basis}) = ${num(round(mwh, 3))} MWh`
      : `${num(l.amount)} ${l.unit} = ${num(round(mwh, 3))} MWh`;
    rows.push({ factorId: l.factorId, amount: l.amount, unit: l.unit, mwh: mwh === null ? null : round(mwh, 3), basis: f?.basis ?? '', renewable, formula });
    if (mwh === null || renewable === null) { fuelRen = null; fuelNon = null; continue; }
    if (fuelRen !== null && fuelNon !== null) { if (renewable) fuelRen += mwh; else fuelNon += mwh; }
  }
  const onsite = Math.max(0, opts.onsiteRenewableMWh ?? 0);
  const purchased = gridMWh === null ? 0 : Math.min(Math.max(0, opts.purchasedRenewableMWh ?? 0), gridMWh);
  const eTotal = gridMWh === null ? null : gridMWh + onsite;
  const eRen = gridMWh === null ? null : onsite + purchased;
  const eNon = eTotal === null || eRen === null ? null : eTotal - eRen;
  const r = (v: number | null) => (v === null ? null : round(v, 3));
  const add = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);
  const fuelsTotal = add(fuelRen, fuelNon);
  return {
    electricity: { renewable: r(eRen), nonRenewable: r(eNon), total: r(eTotal), gridMWh: r(gridMWh), onsiteRenewableMWh: r(onsite)!, purchasedRenewableMWh: r(purchased)! },
    fuels: { renewable: r(fuelRen), nonRenewable: r(fuelNon), total: r(fuelsTotal) },
    total: { renewable: r(add(eRen, fuelRen)), nonRenewable: r(add(eNon, fuelNon)), total: r(add(eTotal, fuelsTotal)) },
    rows,
  };
}
