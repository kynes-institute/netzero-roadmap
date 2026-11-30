#!/usr/bin/env node
// Local, offline CLI. Reads only files in this repository and the input file given; makes no network requests.
//   node cli/netzero-roadmap.ts calc <input.json>      → results, ledger and reproducibility code as JSON
//   node cli/netzero-roadmap.ts verify <package.json>  → recompute a verification package and compare
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { computeEmissions, buildLedger, computeFingerprint, usedFactors, normaliseInputs, verifyPackage, computeMarketBased, normaliseInstruments, energyBreakdown, INSTRUMENT_TYPES, computeScope3, buildScope3Factors, normaliseScope3 } from '../src/core/index.ts';
import type { CalculationSpec, EmissionFactor, Instrument, EnergyContentData, Scope3Data, Scope3Input } from '../src/core/index.ts';

const root = new URL('../', import.meta.url);
const readJson = (rel: string | URL) => JSON.parse(readFileSync(typeof rel === 'string' ? new URL(rel, root) : rel, 'utf8'));
const VERSION: string = readJson('package.json').version;
export const COUNTRY_FILES: Record<string, string> = { KR: 'kr', UK: 'uk', US: 'us', JP: 'jp', CN: 'cn' };

function loadCountry(id: string) {
  const key = COUNTRY_FILES[String(id).toUpperCase()];
  if (!key) throw new Error(`Unknown country "${id}". Available: ${Object.keys(COUNTRY_FILES).join(', ')}`);
  const country = readJson(`data/countries/${key}.json`);
  const factors = readJson(`data/factors.${key}.json`);
  return { country, factors };
}

export interface CalcInput { country: string; profile?: string; baseYear: number; activity: { factorId: string; amount: number }[]; instruments?: Instrument[]; scope3?: Partial<Scope3Input> }
const scope3Data = () => readJson('data/scope3.json') as Scope3Data;

export async function calc(input: CalcInput) {
  if (!input || !Array.isArray(input.activity) || !Number.isInteger(input.baseYear)) throw new Error('Input needs "country", "baseYear" (integer) and "activity" ([{ factorId, amount }] in factor units)');
  const { country, factors: data } = loadCountry(input.country);
  const profileId = input.profile ?? country.defaultProfile;
  const profile = data.profiles[profileId];
  if (!profile) throw new Error(`Unknown profile "${profileId}" for ${country.id}. Available: ${Object.keys(data.profiles).join(', ')}`);
  const factors: EmissionFactor[] = profile.factors;
  for (const i of input.instruments ?? []) if (!INSTRUMENT_TYPES.includes(i?.type)) throw new Error(`Unknown instrument type "${i?.type}". Available: ${INSTRUMENT_TYPES.join(', ')}`);
  const instruments = input.instruments?.length ? normaliseInstruments(input.instruments) : undefined;
  const s3in = input.scope3 ? normaliseScope3({ screening: input.scope3.screening ?? [], activities: input.scope3.activities ?? [], spend: input.scope3.spend ?? [] }) : undefined;
  const spec: CalculationSpec = { engineVersion: VERSION, country: country.id, profile: profileId, gwp: profile.gwp ?? '', dataset: { id: data.dataset, version: data.version }, baseYear: input.baseYear, inputs: normaliseInputs(input.activity), instruments, scope3: s3in };
  const s3factors = buildScope3Factors(scope3Data(), country.id, factors, profile.gwp ?? '');
  const s3 = s3in ? computeScope3(s3in, s3factors) : undefined;
  const em = computeEmissions(spec.inputs, factors);
  const market = computeMarketBased(em.lines, instruments ?? [], { reportingYear: spec.baseYear, factorValue: (id) => factors.find((f) => f.id === id)?.tco2ePerUnit ?? 0 });
  const energy = energyBreakdown(em.lines, readJson('data/energy-content.json') as EnergyContentData, country.id, { onsiteRenewableMWh: market.onsiteRenewableMWh, purchasedRenewableMWh: market.claimedMWh });
  const used = usedFactors(spec.inputs, factors);
  return {
    schema: 'kynes-netzero-calc/1',
    note: 'Scope 1 and Scope 2 (location-based and market-based) from official, versioned emission factors. Quote these numbers with the reproducibility code; do not estimate factors.',
    calculation: spec,
    results: { scope1: em.scope1, scope2LocationBased: em.scope2, total: em.total, scope2MarketBased: market.scope2Market, totalMarketBased: Math.round((em.scope1 + market.scope2Market) * 1000) / 1000, unit: 'tCO2e' },
    scope2Market: {
      method: 'GHG Protocol Scope 2 Guidance (2015): instruments counted only when quality criteria are confirmed, at 0 tCO2e/MWh; uncovered electricity at the location-based factor because no residual mix is in the dataset (possible double counting, section 7.1).',
      gridMWh: market.gridMWh, claimedMWh: market.claimedMWh, onsiteRenewableMWh: market.onsiteRenewableMWh, residualFactorBasis: market.residualFactorBasis,
      instruments: market.instruments, ledger: market.ledger,
    },
    energyMWh: energy,
    ledger: buildLedger(em.lines, factors, { profile: profileId, gwp: spec.gwp }),
    factorsUsed: used.map((f) => ({ id: f.id, label: f.labelEn ?? f.label, unit: f.unit, tco2ePerUnit: f.tco2ePerUnit, status: f.status, source: f.source })),
    scope3: s3 ? {
      method: 'GHG Protocol Scope 3 Standard (2011) and Technical Guidance (2013): activity × sourced factor; spend-based lines use only user-entered factors. The total covers calculated categories only. Near-term SBTi SME targets cover Scope 1+2 only.',
      total: s3.total, categories: s3.categories, lines: s3.lines,
    } : undefined,
    warnings: [...em.warnings.map((id) => `Factor ${id} is not fully verified (see its status).`), ...(s3?.warnings ?? []).map((id) => `Scope 3 factor ${id} is not verified for this country (proxy or derived; see its status).`)],
    fingerprint: await computeFingerprint(spec, factors, s3factors),
  };
}

export async function verify(pkg: any) {
  const c = pkg?.calculation;
  let current;
  try {
    const { factors: data } = loadCountry(c?.country);
    const prof = data.profiles[c?.profile];
    if (prof) current = { factors: prof.factors as EmissionFactor[], engineVersion: VERSION, dataset: { id: data.dataset, version: data.version }, scope3Factors: buildScope3Factors(scope3Data(), String(c?.country).toUpperCase(), prof.factors, prof.gwp ?? '') };
  } catch { current = undefined; }
  return verifyPackage(pkg, current);
}

async function main(argv: string[]) {
  const [cmd, file] = argv;
  if (!cmd || cmd === '-h' || cmd === '--help' || !file) {
    process.stdout.write('Usage:\n  netzero-roadmap calc <input.json>\n  netzero-roadmap verify <verification-package.json>\n\nInput for calc: {"country":"KR","profile":"kr-ets4-sar","baseYear":2025,"activity":[{"factorId":"electricity","amount":3200}]}\nAmounts are in the factor unit (e.g. MWh, kL). See data/factors.*.json for factor ids and units.\n');
    return cmd === '-h' || cmd === '--help' ? 0 : 2;
  }
  const input = JSON.parse(readFileSync(file, 'utf8'));
  if (cmd === 'calc') { process.stdout.write(JSON.stringify(await calc(input), null, 2) + '\n'); return 0; }
  if (cmd === 'verify') { const r = await verify(input); process.stdout.write(JSON.stringify(r, null, 2) + '\n'); return r.ok ? 0 : 1; }
  process.stderr.write(`Unknown command: ${cmd}\n`);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { process.stderr.write(`Error: ${(e as Error).message}\n`); process.exitCode = 1; });
}
