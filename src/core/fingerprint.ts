import type { ActivityInput, EmissionFactor, EmissionResult } from './types.ts';
import { computeEmissions } from './emissions.ts';
import { buildLedger, type LedgerRow } from './ledger.ts';
import { computeMarketBased, normaliseInstruments, type Instrument } from './scope2.ts';

/**
 * Canonical JSON: object keys sorted by UTF-16 code units (as in RFC 8785), no whitespace,
 * numbers in ECMAScript shortest round-trip form, `undefined` members dropped.
 * Non-finite numbers, functions, symbols and bigints are rejected.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'number':
      if (!Number.isFinite(value)) throw new Error('canonicalJson: non-finite number');
      return JSON.stringify(Object.is(value, -0) ? 0 : value);
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
    }
    default:
      throw new Error(`canonicalJson: unsupported type ${typeof value}`);
  }
}

/** SHA-256 of a UTF-8 string as lowercase hex, using Web Crypto (Node ≥ 20 and browsers). */
export async function sha256Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Web Crypto (crypto.subtle) is not available');
  const buf = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const FINGERPRINT_SCHEMA = 'kynes-netzero-fingerprint/1';
export const PACKAGE_SCHEMA = 'kynes-netzero-verification/1';

/** Everything that determines the result. Company name, dates and UI state are deliberately excluded. */
export interface CalculationSpec {
  engineVersion: string;
  country: string;
  profile: string;
  gwp: string;
  dataset: { id: string; version: string };
  baseYear: number;
  inputs: ActivityInput[];
  /** Scope 2 contractual instrument register (market-based method). Omitted or empty = no instruments. */
  instruments?: Instrument[];
}

/** Instruments in canonical form, or undefined when there are none (so fingerprints without instruments are unchanged). */
const specInstruments = (spec: CalculationSpec) => (spec.instruments?.length ? normaliseInstruments(spec.instruments) : undefined);

const normAmount = (v: number) => Number(v.toPrecision(12));

/** Inputs sorted by factor id with zero lines dropped, so that entry order does not matter. */
export function normaliseInputs(inputs: ActivityInput[]): ActivityInput[] {
  return inputs
    .filter((i) => i.amount !== 0)
    .map((i) => ({ factorId: i.factorId, amount: normAmount(i.amount) }))
    .sort((a, b) => (a.factorId < b.factorId ? -1 : a.factorId > b.factorId ? 1 : 0));
}

/** Factors actually used by the inputs, reduced to the fields that affect or document the number. */
export function usedFactors(inputs: ActivityInput[], factors: EmissionFactor[]): EmissionFactor[] {
  const ids = new Set(normaliseInputs(inputs).map((i) => i.factorId));
  return factors.filter((f) => ids.has(f.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function fingerprintPayload(spec: CalculationSpec, factors: EmissionFactor[]) {
  return {
    schema: FINGERPRINT_SCHEMA,
    engineVersion: spec.engineVersion,
    country: spec.country,
    profile: spec.profile,
    gwp: spec.gwp,
    dataset: { id: spec.dataset.id, version: spec.dataset.version },
    baseYear: spec.baseYear,
    inputs: normaliseInputs(spec.inputs),
    instruments: specInstruments(spec),
    factors: usedFactors(spec.inputs, factors).map((f) => ({
      id: f.id, unit: f.unit, scope: f.scope, tco2ePerUnit: f.tco2ePerUnit, status: f.status,
      sourceUrl: f.source.url, sourceVersion: f.source.version ?? '',
    })),
  };
}

export interface Fingerprint { algorithm: 'SHA-256'; canonicalization: string; hex: string; short: string }

/** Reproducibility fingerprint: SHA-256 over the canonical JSON of inputs, factors used, dataset and engine version. */
export async function computeFingerprint(spec: CalculationSpec, factors: EmissionFactor[]): Promise<Fingerprint> {
  const hex = await sha256Hex(canonicalJson(fingerprintPayload(spec, factors)));
  return { algorithm: 'SHA-256', canonicalization: 'JSON, keys sorted (RFC 8785 style)', hex, short: hex.slice(0, 12) };
}

export interface PackageResults { scope1: number; scope2: number; total: number; lines: { factorId: string; tco2e: number }[]; scope2Market?: number }

export interface VerificationPackage {
  schema: typeof PACKAGE_SCHEMA;
  createdAt: string;
  app: { name: string; version: string; url: string };
  company?: { name?: string; sector?: string };
  calculation: CalculationSpec;
  factors: EmissionFactor[];
  results: PackageResults;
  ledger: LedgerRow[];
  fingerprint: Fingerprint;
}

const summarise = (r: EmissionResult, spec?: CalculationSpec, factors?: EmissionFactor[]): PackageResults => {
  const out: PackageResults = {
    scope1: r.scope1, scope2: r.scope2, total: r.total,
    lines: r.lines.map((l) => ({ factorId: l.factorId, tco2e: l.tco2e })).sort((a, b) => (a.factorId < b.factorId ? -1 : 1)),
  };
  const ins = spec ? specInstruments(spec) : undefined;
  if (ins && factors) {
    const byId = new Map(factors.map((f) => [f.id, f.tco2ePerUnit]));
    out.scope2Market = computeMarketBased(r.lines, ins, { reportingYear: spec!.baseYear, factorValue: (id) => byId.get(id) ?? 0 }).scope2Market;
  }
  return out;
};

export async function buildVerificationPackage(opts: {
  spec: CalculationSpec; factors: EmissionFactor[]; createdAt: string;
  app: VerificationPackage['app']; company?: VerificationPackage['company'];
}): Promise<VerificationPackage> {
  const spec: CalculationSpec = { ...opts.spec, inputs: normaliseInputs(opts.spec.inputs), instruments: specInstruments(opts.spec) };
  const used = usedFactors(spec.inputs, opts.factors);
  const em = computeEmissions(spec.inputs, used);
  return {
    schema: PACKAGE_SCHEMA,
    createdAt: opts.createdAt,
    app: opts.app,
    company: opts.company,
    calculation: spec,
    factors: used,
    results: summarise(em, spec, used),
    ledger: buildLedger(em.lines, used, { profile: spec.profile, gwp: spec.gwp }),
    fingerprint: await computeFingerprint(spec, used),
  };
}

export interface FactorDiff {
  factorId: string;
  kind: 'missing' | 'value' | 'unit' | 'source-version' | 'status';
  before: string;
  after: string;
}

export interface VerificationResult {
  ok: boolean;
  /** Stated results equal a recomputation with the factors stored in the package. */
  resultsReproduced: boolean;
  /** Stated fingerprint equals the fingerprint recomputed from the package contents. */
  fingerprintIntact: boolean;
  /** Present when current factors were given: recomputation with today's dataset and engine. */
  current?: { resultsMatch: boolean; fingerprintMatch: boolean; fingerprint: string; results: PackageResults | null; engineChanged: boolean; datasetChanged: boolean };
  factorDiffs: FactorDiff[];
  errors: string[];
}

const sameResults = (a: PackageResults, b: PackageResults) => canonicalJson(a) === canonicalJson(b);

/** Compare the factors stored in a package with a current factor set. */
export function diffFactors(before: EmissionFactor[], after: EmissionFactor[]): FactorDiff[] {
  const now = new Map(after.map((f) => [f.id, f]));
  const out: FactorDiff[] = [];
  for (const b of before) {
    const a = now.get(b.id);
    if (!a) { out.push({ factorId: b.id, kind: 'missing', before: String(b.tco2ePerUnit), after: '' }); continue; }
    if (a.tco2ePerUnit !== b.tco2ePerUnit) out.push({ factorId: b.id, kind: 'value', before: String(b.tco2ePerUnit), after: String(a.tco2ePerUnit) });
    if (a.unit !== b.unit) out.push({ factorId: b.id, kind: 'unit', before: b.unit, after: a.unit });
    if ((a.source.version ?? '') !== (b.source.version ?? '')) out.push({ factorId: b.id, kind: 'source-version', before: b.source.version ?? '', after: a.source.version ?? '' });
    if (a.status !== b.status) out.push({ factorId: b.id, kind: 'status', before: b.status, after: a.status });
  }
  return out;
}

/**
 * Verify a package: recompute from its own inputs and factors, check the fingerprint,
 * and optionally recompute with a current factor set and engine version.
 */
export async function verifyPackage(
  pkg: unknown,
  current?: { factors: EmissionFactor[]; engineVersion: string; dataset: { id: string; version: string } },
): Promise<VerificationResult> {
  const errors: string[] = [];
  const p = pkg as Partial<VerificationPackage> | null;
  const fail = (msg: string): VerificationResult => ({ ok: false, resultsReproduced: false, fingerprintIntact: false, factorDiffs: [], errors: [msg] });
  if (!p || typeof p !== 'object' || p.schema !== PACKAGE_SCHEMA) return fail('schema');
  if (!p.calculation || !Array.isArray(p.calculation.inputs) || !Array.isArray(p.factors) || !p.results || !p.fingerprint) return fail('incomplete');
  const spec = p.calculation;
  let resultsReproduced = false;
  try {
    resultsReproduced = sameResults(summarise(computeEmissions(spec.inputs, p.factors), spec, p.factors), p.results);
  } catch (e) { errors.push(`recompute: ${(e as Error).message}`); }
  let fingerprintIntact = false;
  try {
    fingerprintIntact = (await computeFingerprint(spec, p.factors)).hex === p.fingerprint.hex;
  } catch (e) { errors.push(`fingerprint: ${(e as Error).message}`); }
  const out: VerificationResult = { ok: resultsReproduced && fingerprintIntact && !errors.length, resultsReproduced, fingerprintIntact, factorDiffs: [], errors };
  if (current) {
    out.factorDiffs = diffFactors(p.factors, current.factors);
    const nowSpec = { ...spec, engineVersion: current.engineVersion, dataset: current.dataset };
    let results: PackageResults | null = null;
    try { results = summarise(computeEmissions(spec.inputs, current.factors), spec, current.factors); } catch (e) { errors.push(`current: ${(e as Error).message}`); }
    let fp = '';
    try { fp = (await computeFingerprint(nowSpec, current.factors)).hex; } catch { fp = ''; }
    out.current = {
      resultsMatch: results !== null && sameResults(results, p.results),
      fingerprintMatch: fp === p.fingerprint.hex,
      fingerprint: fp,
      results,
      engineChanged: current.engineVersion !== spec.engineVersion,
      datasetChanged: canonicalJson(current.dataset) !== canonicalJson(spec.dataset),
    };
    out.ok = out.ok && !errors.length;
  }
  return out;
}
