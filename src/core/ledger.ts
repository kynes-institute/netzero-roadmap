import type { EmissionFactor, EmissionLine, Scope } from './types.ts';

/** Calculation basis for one emission line: what was multiplied by what, and where the factor comes from. */
export interface LedgerRow {
  factorId: string;
  label: string;
  scope: Scope;
  /** Activity quantity in the factor unit. */
  quantity: number;
  unit: string;
  /** Factor value in tCO2e per unit. */
  factorValue: number;
  factorUnit: string;
  profile: string;
  gwp: string;
  factorStatus: EmissionFactor['status'];
  sourceTitle: string;
  sourceUrl: string;
  sourceVersion: string;
  /** Plain-text formula, e.g. "120 MWh × 0.4173 tCO2e/MWh = 50.076 tCO2e". */
  formula: string;
  tco2e: number;
}

export interface LedgerMeta {
  profile: string;
  gwp: string;
}

/** Number to plain text without locale grouping or floating noise (max 12 significant digits). */
export function plainNumber(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`Not a finite number: ${v}`);
  return String(Number(v.toPrecision(12)));
}

export function formulaText(quantity: number, unit: string, factorValue: number, tco2e: number): string {
  return `${plainNumber(quantity)} ${unit} × ${plainNumber(factorValue)} tCO2e/${unit} = ${plainNumber(tco2e)} tCO2e`;
}

/** Build the calculation ledger from computed lines and the factors that produced them. */
export function buildLedger(lines: EmissionLine[], factors: EmissionFactor[], meta: LedgerMeta): LedgerRow[] {
  const byId = new Map(factors.map((f) => [f.id, f]));
  return lines.map((l) => {
    const f = byId.get(l.factorId);
    if (!f) throw new Error(`Unknown emission factor: ${l.factorId}`);
    return {
      factorId: f.id,
      label: l.label,
      scope: l.scope,
      quantity: Number(l.amount.toPrecision(12)),
      unit: f.unit,
      factorValue: f.tco2ePerUnit,
      factorUnit: `tCO2e/${f.unit}`,
      profile: meta.profile,
      gwp: meta.gwp,
      factorStatus: f.status,
      sourceTitle: f.source.title,
      sourceUrl: f.source.url,
      sourceVersion: f.source.version ?? '',
      formula: formulaText(l.amount, f.unit, f.tco2ePerUnit, l.tco2e),
      tco2e: l.tco2e,
    };
  });
}

/**
 * Text of one CSV cell. A text value that a spreadsheet would read as a formula (starting with =, +, -, @, tab or
 * carriage return, and not a plain number) gets a leading apostrophe (OWASP "CSV injection"). Numbers are unchanged.
 */
export function csvText(x: string | number | null | undefined): string {
  const s = String(x ?? '');
  if (typeof x !== 'string' || !/^[=+\-@\t\r]/.test(s) || /^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i.test(s)) return s;
  return `'${s}`;
}

/** RFC 4180 CSV with a UTF-8 BOM so spreadsheet software opens Korean text correctly; every cell quoted. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (x: string | number | null | undefined) => `"${csvText(x).replace(/"/g, '""')}"`;
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
