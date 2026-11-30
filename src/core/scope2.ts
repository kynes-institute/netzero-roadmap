import type { EmissionLine } from './types.ts';
import { round } from './emissions.ts';
import { plainNumber } from './ledger.ts';

/**
 * Contractual instrument types in the register.
 * rec: renewable energy certificate (재생에너지공급인증서) purchase; green-premium: utility green tariff (녹색프리미엄);
 * ppa-third-party / ppa-direct: power purchase agreements; onsite: on-site generation consumed by the company.
 */
export type InstrumentType = 'rec' | 'green-premium' | 'ppa-third-party' | 'ppa-direct' | 'onsite';
export const INSTRUMENT_TYPES: InstrumentType[] = ['rec', 'green-premium', 'ppa-third-party', 'ppa-direct', 'onsite'];

export interface Instrument {
  type: InstrumentType;
  /** Electricity covered, MWh. */
  mwh: number;
  /** Generation or issuance year of the certificate or contract delivery. */
  vintage?: number;
  /** Certificate number or contract id. */
  ref?: string;
  note?: string;
  /** The user confirms the instrument meets the Scope 2 Quality Criteria (Scope 2 Guidance Table 7.1). */
  qualityConfirmed?: boolean;
  /** On-site generation only: certificates for the consumed generation are kept (not sold to a third party). */
  certificatesRetained?: boolean;
}

export type InstrumentFlag =
  | 'not-confirmed' | 'no-ref' | 'vintage-missing' | 'vintage-differs' | 'exceeds-consumption'
  | 'certificates-sold' | 'invalid-amount';

export interface InstrumentRow {
  index: number;
  type: InstrumentType;
  mwh: number;
  vintage?: number;
  ref: string;
  note: string;
  /** applied = counted in the market-based method; onsite = on-site consumption outside Scope 2; excluded = not counted. */
  status: 'applied' | 'onsite' | 'excluded';
  /** MWh actually claimed against grid electricity (after the consumption cap). */
  claimedMWh: number;
  flags: InstrumentFlag[];
}

export interface MarketLedgerRow { factorId: string; label: string; gridMWh: number; claimedMWh: number; residualMWh: number; factorValue: number; formula: string; tco2e: number }

export interface MarketBasedResult {
  scope2Location: number;
  scope2Market: number;
  /** Grid electricity in MWh from the Scope 2 lines. */
  gridMWh: number;
  claimedMWh: number;
  residualMWh: number;
  /** Instruments that met the conditions but exceed grid consumption (not counted). */
  excessMWh: number;
  onsiteRenewableMWh: number;
  /** Emission factor applied to electricity not covered by an instrument. */
  residualFactorBasis: 'residual-mix' | 'location-based';
  instruments: InstrumentRow[];
  ledger: MarketLedgerRow[];
  /** Share of grid electricity covered by applied instruments (0–1). */
  coveredShare: number;
}

const toMWh = (amount: number, unit: string): number | null => (unit === 'MWh' ? amount : unit === 'kWh' ? amount / 1000 : null);

/**
 * Market-based Scope 2 under the GHG Protocol Scope 2 Guidance (2015).
 * - Instruments are counted only when the user confirms the Scope 2 Quality Criteria (Table 7.1) and the amount is valid;
 *   others are excluded and their electricity falls back to other data (section 7.1).
 * - Counted renewable instruments carry 0 tCO2e/MWh (Table 6.5); claims are capped at grid consumption.
 * - Uncovered electricity uses a residual mix when one is given; otherwise the location-based factor of each line,
 *   which must be disclosed as possible double counting (section 7.1, Table 7.1 criterion 8; Table 6.5 example).
 * - On-site generation consumed with certificates retained is not Scope 2 (Table 6.1) and is reported only as on-site renewable energy;
 *   with certificates sold it is excluded here and flagged.
 */
export function computeMarketBased(
  lines: EmissionLine[],
  instruments: Instrument[],
  opts: { reportingYear: number; factorValue: (factorId: string) => number; residualMixTco2ePerMWh?: number | null },
): MarketBasedResult {
  const s2 = lines.filter((l) => l.scope === 2);
  const s2MWh = s2.map((l) => toMWh(l.amount, l.unit));
  const gridMWh = round(s2MWh.reduce<number>((s, x) => s + (x ?? 0), 0), 6);
  const rows: InstrumentRow[] = instruments.map((ins, index) => {
    const flags: InstrumentFlag[] = [];
    const valid = Number.isFinite(ins.mwh) && ins.mwh > 0;
    if (!valid) flags.push('invalid-amount');
    if (ins.type === 'onsite') {
      if (!ins.certificatesRetained) flags.push('certificates-sold');
      return { index, type: ins.type, mwh: valid ? ins.mwh : 0, vintage: ins.vintage, ref: ins.ref ?? '', note: ins.note ?? '', status: valid && ins.certificatesRetained ? 'onsite' : 'excluded', claimedMWh: 0, flags };
    }
    if (!ins.qualityConfirmed) flags.push('not-confirmed');
    if (!ins.ref) flags.push('no-ref');
    if (ins.vintage === undefined || !Number.isFinite(ins.vintage)) flags.push('vintage-missing');
    else if (ins.vintage !== opts.reportingYear) flags.push('vintage-differs');
    const applied = valid && !!ins.qualityConfirmed;
    return { index, type: ins.type, mwh: valid ? ins.mwh : 0, vintage: ins.vintage, ref: ins.ref ?? '', note: ins.note ?? '', status: applied ? 'applied' : 'excluded', claimedMWh: 0, flags };
  });
  // Claim in register order until grid consumption is covered.
  let left = gridMWh;
  for (const r of rows.filter((x) => x.status === 'applied')) {
    const c = Math.min(r.mwh, left);
    r.claimedMWh = round(c, 6);
    left -= c;
    if (c < r.mwh) r.flags.push('exceeds-consumption');
  }
  const claimed = round(rows.reduce((s, r) => s + r.claimedMWh, 0), 6);
  const applied = round(rows.filter((r) => r.status === 'applied').reduce((s, r) => s + r.mwh, 0), 6);
  const residualMix = opts.residualMixTco2ePerMWh ?? null;
  const ledger: MarketLedgerRow[] = s2.map((l, i) => {
    const mwh = s2MWh[i];
    if (mwh === null) {
      return { factorId: l.factorId, label: l.label, gridMWh: 0, claimedMWh: 0, residualMWh: 0, factorValue: opts.factorValue(l.factorId), formula: `${plainNumber(l.tco2e)} tCO2e (no electricity unit; location-based value kept)`, tco2e: l.tco2e };
    }
    const share = gridMWh > 0 ? mwh / gridMWh : 0;
    const c = round(claimed * share, 6);
    const residual = round(mwh - c, 6);
    const f = residualMix ?? opts.factorValue(l.factorId);
    const t = round(residual * f);
    const formula = c > 0
      ? `(${plainNumber(mwh)} − ${plainNumber(c)}) MWh × ${plainNumber(f)} tCO2e/MWh + ${plainNumber(c)} MWh × 0 tCO2e/MWh = ${plainNumber(t)} tCO2e`
      : `${plainNumber(mwh)} MWh × ${plainNumber(f)} tCO2e/MWh = ${plainNumber(t)} tCO2e`;
    return { factorId: l.factorId, label: l.label, gridMWh: mwh, claimedMWh: c, residualMWh: residual, factorValue: f, formula, tco2e: t };
  });
  const scope2Location = round(s2.reduce((s, l) => s + l.tco2e, 0));
  return {
    scope2Location,
    scope2Market: round(ledger.reduce((s, r) => s + r.tco2e, 0)),
    gridMWh,
    claimedMWh: claimed,
    residualMWh: round(gridMWh - claimed, 6),
    excessMWh: round(applied - claimed, 6),
    onsiteRenewableMWh: round(rows.filter((r) => r.status === 'onsite').reduce((s, r) => s + r.mwh, 0), 6),
    residualFactorBasis: residualMix === null ? 'location-based' : 'residual-mix',
    instruments: rows,
    ledger,
    coveredShare: gridMWh > 0 ? round(claimed / gridMWh, 6) : 0,
  };
}

/** Instruments reduced to the fields that change the market-based number or document it; empty list when none. */
export function normaliseInstruments(list: Instrument[] | undefined): Instrument[] {
  return (list ?? []).map((i) => ({
    type: i.type,
    mwh: Number(Number(i.mwh).toPrecision(12)),
    vintage: i.vintage,
    ref: i.ref || undefined,
    qualityConfirmed: i.type === 'onsite' ? undefined : !!i.qualityConfirmed,
    certificatesRetained: i.type === 'onsite' ? !!i.certificatesRetained : undefined,
  }));
}
