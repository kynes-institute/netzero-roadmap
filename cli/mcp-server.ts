#!/usr/bin/env node
// netzero-roadmap-mcp: a local Model Context Protocol server over stdio.
// It reads only this repository's bundled data files and makes no network requests.
// Protocol: newline-delimited JSON-RPC 2.0 messages on stdin/stdout (MCP stdio transport). Logs go to stderr.
//   node cli/mcp-server.ts
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';
import { calc, COUNTRY_FILES, type CalcInput } from './netzero-roadmap.ts';
import { buildScope3Factors, precheckSbtiSme, minimumAmbitionPct, locateSite, inCountry, PROXIMITY_BANDS_KM, decodeProtectedDataset } from '../src/core/index.ts';
import type { EmissionFactor, SbtiCriteriaSet, Scope3Data, NatureCountryGeo, AqueductData, ProtectedDataset } from '../src/core/index.ts';

const root = new URL('../', import.meta.url);
const readJson = (rel: string) => JSON.parse(readFileSync(new URL(rel, root), 'utf8'));
const VERSION: string = readJson('package.json').version;
export const SERVER_NAME = 'netzero-roadmap-mcp';
export const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const COUNTRY_KEYS = COUNTRY_FILES;
const DISCLAIMER = 'Indicative results from bundled, versioned data. Not SBTi validation, not third-party verification or assurance.';

const INSTRUCTIONS = [
  'Let the AI write; let the tool supply the numbers.',
  'Use these tools for every emission factor, emissions total, SBTi SME check and site screening result instead of estimating them.',
  'Quote numbers together with their source, version and status, and quote the reproducibility code (fingerprint) returned by calculate_footprint.',
  'Status values: verified (read from the primary source), partial (e.g. CO2 only), derived (combined by the project from official components), proxy (another country\'s factor used as a labelled proxy).',
  DISCLAIMER,
].join(' ');

// ---------- data ----------
function loadCountry(id: unknown) {
  const key = COUNTRY_KEYS[String(id ?? '').toUpperCase()];
  if (!key) throw new UserError(`Unknown country "${id}". Available: ${Object.keys(COUNTRY_KEYS).join(', ')}`);
  return { country: readJson(`data/countries/${key}.json`), factors: readJson(`data/factors.${key}.json`) };
}
const geoCache = new Map<string, NatureCountryGeo>();
function geoFor(cc: string): NatureCountryGeo | null {
  if (geoCache.has(cc)) return geoCache.get(cc)!;
  const m = readJson('data/nature/manifest.json').countries[cc];
  if (!m) return null;
  const g = { ...readJson(`data/nature/${m.geo}`), protected: (m.protected as string[]).map((f) => decodeProtectedDataset(readJson(`data/nature/${f}`))) } as NatureCountryGeo;
  geoCache.set(cc, g);
  return g;
}
class UserError extends Error {}

// ---------- tools ----------
interface Tool { name: string; title: string; description: string; inputSchema: Record<string, unknown>; run(args: any): unknown | Promise<unknown> }

const statusCounts = (fs: { status: string }[]) => fs.reduce<Record<string, number>>((a, f) => ((a[f.status] = (a[f.status] ?? 0) + 1), a), {});

const listCountries: Tool = {
  name: 'list_countries',
  title: 'List countries and bundled datasets',
  description: 'Countries with bundled emission-factor packs (dataset, version, licence, profiles, factor status counts) and nature screening coverage (boundaries, protected areas, water stress).',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  run() {
    const manifest = readJson('data/nature/manifest.json');
    const aq = readJson('data/nature/aqueduct-bws.json') as AqueductData;
    return {
      countries: Object.keys(COUNTRY_KEYS).map((id) => {
        const { country, factors } = loadCountry(id);
        const nm = manifest.countries[id];
        return {
          id, name: country.nameEn, currency: country.currency,
          factorPack: {
            dataset: factors.dataset, version: factors.version, updated: factors.updated, licence: factors.license, defaultProfile: country.defaultProfile,
            profiles: Object.entries(factors.profiles).map(([pid, p]: [string, any]) => ({ id: pid, label: p.labelEn ?? p.label, gwp: p.gwp, factors: p.factors.length, status: statusCounts(p.factors) })),
          },
          nature: nm ? {
            provinceBoundaries: !!nm.adm1Geometry,
            protectedAreaScreening: nm.protected.length ? nm.protected : 'not screened (no redistributable dataset bundled)',
            waterStress: aq.countries[id] ? 'WRI Aqueduct 4.0 baseline water stress (province and country)' : 'none',
          } : null,
        };
      }),
      note: 'Status: verified = read from the primary source; partial = e.g. CO2 only; derived = combined by the project from official components. Full source and licence details are in each data file and NOTICE.',
    };
  },
};

const getEmissionFactor: Tool = {
  name: 'get_emission_factor',
  title: 'Get an emission factor with its source',
  description: 'Returns one emission factor (value, unit, scope, status, source title, URL and version, GWP basis) for a country and factor set. Without factorId, lists the available factor ids. Includes Scope 3 factors (some are labelled proxies). Never estimate a factor that this tool does not return.',
  inputSchema: {
    type: 'object',
    properties: {
      country: { type: 'string', enum: Object.keys(COUNTRY_KEYS), description: 'Country code.' },
      factorId: { type: 'string', description: 'Factor id, e.g. "electricity", "city-gas", "uk-freight-hgv-avg". Omit to list ids.' },
      profile: { type: 'string', description: 'Factor set (profile) id. Defaults to the country default.' },
    },
    required: ['country'], additionalProperties: false,
  },
  run(a) {
    const { country, factors: data } = loadCountry(a.country);
    const pid = a.profile ?? country.defaultProfile;
    const p = data.profiles[pid];
    if (!p) throw new UserError(`Unknown profile "${pid}" for ${country.id}. Available: ${Object.keys(data.profiles).join(', ')}`);
    const s1s2 = p.factors as EmissionFactor[];
    const s3 = buildScope3Factors(readJson('data/scope3.json') as Scope3Data, country.id, s1s2, p.gwp ?? '');
    const base = { country: country.id, profile: pid, profileLabel: p.labelEn ?? p.label, gwp: p.gwp, dataset: data.dataset, datasetVersion: data.version, licence: data.license };
    if (!a.factorId) {
      return {
        ...base,
        scope1and2: s1s2.map((f) => ({ id: f.id, label: f.labelEn ?? f.label, unit: f.unit, scope: f.scope, status: f.status })),
        scope3: s3.map((f) => ({ id: f.id, label: (f as any).labelEn ?? f.label, unit: f.unit, categories: f.categories, status: f.status })),
      };
    }
    const f = s1s2.find((x) => x.id === a.factorId);
    if (f) return { ...base, factor: { id: f.id, label: f.labelEn ?? f.label, scope: f.scope, value: f.tco2ePerUnit, valueUnit: `tCO2e/${f.unit}`, unit: f.unit, status: f.status, source: f.source, note: (f as any).noteEn ?? (f as any).note } , disclaimer: DISCLAIMER };
    const g = s3.find((x) => x.id === a.factorId);
    if (g) return { ...base, factor: { ...g, scope: 3 }, disclaimer: DISCLAIMER };
    throw new UserError(`No factor "${a.factorId}" in ${country.id} / ${pid}. Call get_emission_factor without factorId to list ids.`);
  },
};

const calculateFootprint: Tool = {
  name: 'calculate_footprint',
  title: 'Calculate Scope 1, 2 (and optional Scope 3) emissions',
  description: 'Deterministic calculation from activity data and bundled, sourced factors. Returns results in tCO2e, location- and market-based Scope 2, a ledger line per source (activity × factor = emissions, with source and version), energy in MWh, warnings and a SHA-256 reproducibility code identical to the web app\'s for the same inputs. Amounts are in the factor unit (e.g. MWh, not kWh).',
  inputSchema: {
    type: 'object',
    properties: {
      country: { type: 'string', enum: Object.keys(COUNTRY_KEYS) },
      profile: { type: 'string', description: 'Factor set id; defaults to the country default.' },
      baseYear: { type: 'integer', minimum: 1990, maximum: 2100 },
      activity: { type: 'array', items: { type: 'object', properties: { factorId: { type: 'string' }, amount: { type: 'number', minimum: 0 } }, required: ['factorId', 'amount'] }, description: 'Activity in the factor unit.' },
      instruments: { type: 'array', items: { type: 'object' }, description: 'Optional Scope 2 contractual instruments, e.g. {"type":"rec","mwh":100,"vintage":2025,"qualityConfirmed":true}. Types: rec, green-premium, ppa-third-party, ppa-direct, onsite.' },
      scope3: { type: 'object', description: 'Optional {screening:[{category,relevance,reason}], activities:[{category,factorId,amount}], spend:[{category,amount,currency,kgco2ePerCurrency,factorSource,factorYear}]}. See docs/cli.md.' },
    },
    required: ['country', 'baseYear', 'activity'], additionalProperties: false,
  },
  async run(a) {
    for (const x of a.activity ?? []) if (typeof x?.amount !== 'number' || !Number.isFinite(x.amount) || x.amount < 0) throw new UserError(`Activity "${x?.factorId}" needs a non-negative numeric amount.`);
    const { country, factors } = loadCountry(a.country);
    const p = factors.profiles[a.profile ?? country.defaultProfile];
    const ids = new Set((p?.factors ?? []).map((f: EmissionFactor) => f.id));
    const unknown = (a.activity ?? []).map((x: any) => x.factorId).filter((id: string) => !ids.has(id));
    if (p && unknown.length) throw new UserError(`Unknown factor id(s) for ${country.id}: ${unknown.join(', ')}. Call get_emission_factor without factorId to list ids.`);
    try { return { ...(await calc(a as CalcInput)), disclaimer: DISCLAIMER }; } catch (e) { throw new UserError((e as Error).message); }
  },
};

const sbtiPrecheck: Tool = {
  name: 'sbti_sme_precheck',
  title: 'SBTi SME route pre-check',
  description: 'Checks inputs against the SBTi SME FAQs v6.2 and SME Target Validation Application Checklist v4.1: met / not-met / check, with clause references. Facts not given are reported as "check", never guessed. Also returns the minimum near-term reduction (%) for the base and target year. Indicative only; not SBTi validation.',
  inputSchema: {
    type: 'object',
    properties: {
      scope1: { type: 'number', minimum: 0, description: 'Scope 1 tCO2e (e.g. from calculate_footprint).' },
      scope2Location: { type: 'number', minimum: 0, description: 'Location-based Scope 2 tCO2e.' },
      baseYear: { type: 'integer' },
      targetYear: { type: 'integer' },
      reductionPct: { type: 'number', description: 'Planned absolute Scope 1+2 reduction (%) by the target year.' },
      employees: { type: 'integer', minimum: 0 },
      turnoverEur: { type: 'number', minimum: 0 },
      totalAssetsEur: { type: 'number', minimum: 0 },
      flagMandatory: { type: 'boolean' }, fiOrOilGas: { type: 'boolean' }, sectorSpecific: { type: 'boolean' }, subsidiaryOfCorporate: { type: 'boolean' },
      boundarySelected: { type: 'boolean', description: 'An organisational boundary approach has been chosen.' },
    },
    required: ['scope1', 'scope2Location', 'baseYear'], additionalProperties: false,
  },
  run(a) {
    const set = readJson('data/sbti-sme-criteria.json') as SbtiCriteriaSet;
    const items = precheckSbtiSme(set, { ...a, scope2LocationBased: true, boundarySelected: a.boundarySelected === true });
    return {
      criteriaSet: set.id, sources: set.sources,
      minimumReductionPct: a.targetYear !== undefined ? minimumAmbitionPct(set, a.baseYear, a.targetYear) : null,
      minimumReductionRule: `${set.thresholds.minAnnualReductionPct}% × (target year − base year), Checklist v4.1 Table 1`,
      items: items.map((i) => ({ id: i.id, status: i.status, ref: i.ref, label: i.labelEn, observed: i.observed, ...(i.sub ? { sub: i.sub } : {}) })),
      summary: statusCounts(items),
      disclaimer: DISCLAIMER,
    };
  },
};

const natureLocate: Tool = {
  name: 'nature_locate',
  title: 'Screen a site location (TNFD LEAP Locate)',
  description: 'From coordinates (WGS 84) and/or a province code: country and province match, protected-area proximity (inside / within 1 km / within 5 km / beyond; Korean national parks, Natural England designated sites (England only), USGS PAD-US GAP 1–2 areas of 1,000 acres or more, Japanese natural park areas from MLIT A10 2015 excluding Okayama) and WRI Aqueduct 4.0 baseline water stress with the TNFD C3.0 water-scarce flag. Bundled data only; WDPA, KBA and IBAT are not bundled.',
  inputSchema: {
    type: 'object',
    properties: {
      lat: { type: 'number', minimum: -90, maximum: 90 },
      lon: { type: 'number', minimum: -180, maximum: 180 },
      country: { type: 'string', enum: Object.keys(COUNTRY_KEYS), description: 'Optional; inferred from coordinates when omitted.' },
      adm1Iso: { type: 'string', description: 'Optional ISO 3166-2 province code, e.g. "KR-41".' },
    },
    additionalProperties: false,
  },
  run(a) {
    const hasCoords = typeof a.lat === 'number' && typeof a.lon === 'number';
    if (!hasCoords && !a.adm1Iso) throw new UserError('Give lat and lon, or a country and adm1Iso.');
    if (hasCoords && (Math.abs(a.lat) > 90 || Math.abs(a.lon) > 180)) throw new UserError('Coordinates out of range.');
    let cc = a.country ? String(a.country).toUpperCase() : undefined;
    if (cc && !COUNTRY_KEYS[cc]) throw new UserError(`Unknown country "${a.country}". Available: ${Object.keys(COUNTRY_KEYS).join(', ')}`);
    if (!cc && hasCoords) cc = Object.keys(COUNTRY_KEYS).find((c) => { const g = geoFor(c); return g && inCountry(g, a.lon, a.lat, g.snapToleranceKm); });
    if (!cc && a.adm1Iso) cc = Object.keys(COUNTRY_KEYS).find((c) => String(a.adm1Iso).toUpperCase().startsWith(c === 'UK' ? 'GB-' : `${c}-`));
    if (!cc) return { country: null, result: null, note: `The location is outside the bundled countries (${Object.keys(COUNTRY_KEYS).join(', ')}).` };
    const aq = readJson('data/nature/aqueduct-bws.json') as AqueductData;
    const geo = geoFor(cc);
    const r = locateSite({ id: 'site', name: 'site', country: cc, lat: a.lat, lon: a.lon, adm1Iso: a.adm1Iso }, geo, aq);
    const cat = r.water.cat !== undefined ? aq.categories.find((c) => c.cat === r.water.cat) : undefined;
    const manifest = readJson('data/nature/manifest.json');
    const files = new Set([manifest.countries[cc]?.geo, ...(manifest.countries[cc]?.protected ?? [])]);
    return {
      country: cc,
      basis: r.basis, inCountry: r.inCountry, province: r.adm1, provinceMismatch: r.adm1Mismatch,
      protectedAreas: geo?.protected.length ? r.protectedScreened.map((s) => ({ dataset: s.datasetId, coverage: s.coverage, ...(s.gap ? { notCovered: s.gap.name } : {}), hits: s.hits.map((h) => ({ name: h.nameEn ?? h.name, designation: h.designationEn ?? h.designation, proximity: h.proximity, distanceKm: Math.round(h.distanceKm * 100) / 100 })), nearestBeyond5km: s.nearest ? { name: s.nearest.name, distanceKm: Math.round(s.nearest.distanceKm * 10) / 10 } : null })) : 'not screened for this country (no redistributable protected-area dataset bundled)',
      proximityBandsKm: PROXIMITY_BANDS_KM,
      waterStress: { level: r.water.level, area: r.water.row?.name ?? null, score: r.water.row?.score ?? null, category: r.water.cat ?? null, label: cat?.label ?? r.water.row?.label ?? null, waterScarceC30: r.water.waterScarce, rule: aq.waterScarceRule.textEn },
      datasets: (manifest.datasets as any[]).filter((d) => files.has(d.file) || d.id === 'aqueduct-bws').map((d) => ({ id: d.id, title: d.title, version: d.version, licence: d.licence, url: d.url })),
      notes: [
        'Distance bands (inside, 1 km, 5 km) are this tool\'s screening bands, not TNFD thresholds.',
        'Boundaries are simplified; a site near a boundary needs checking against official maps.',
        'Absence of a hit means no hit in the bundled dataset, not absence of sensitive areas. WDPA, KBA and IBAT are not bundled (licence terms).',
      ],
      disclaimer: DISCLAIMER,
    };
  },
};

export const TOOLS: Tool[] = [listCountries, getEmissionFactor, calculateFootprint, sbtiPrecheck, natureLocate];

// ---------- input checks (subset of JSON Schema: type, required, enum, minimum, maximum, additionalProperties) ----------
function checkArgs(schema: any, args: any): string | null {
  if (args === undefined) args = {};
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return 'arguments must be an object';
  for (const k of schema.required ?? []) if (args[k] === undefined) return `missing required argument "${k}"`;
  for (const [k, v] of Object.entries(args)) {
    const s = schema.properties?.[k];
    if (!s) { if (schema.additionalProperties === false) return `unknown argument "${k}"`; continue; }
    const t = s.type;
    const ok = t === 'string' ? typeof v === 'string' : t === 'number' ? typeof v === 'number' && Number.isFinite(v) : t === 'integer' ? Number.isInteger(v) : t === 'boolean' ? typeof v === 'boolean' : t === 'array' ? Array.isArray(v) : t === 'object' ? typeof v === 'object' && v !== null && !Array.isArray(v) : true;
    if (!ok) return `argument "${k}" must be of type ${t}`;
    if (s.enum && !s.enum.includes(typeof v === 'string' ? v.toUpperCase() : v)) return `argument "${k}" must be one of ${s.enum.join(', ')}`;
    if (typeof v === 'number' && ((s.minimum !== undefined && v < s.minimum) || (s.maximum !== undefined && v > s.maximum))) return `argument "${k}" is out of range`;
  }
  return null;
}

// ---------- JSON-RPC ----------
type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };
const ok = (id: Msg['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const err = (id: Msg['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** Handles one parsed message; returns the response object, or null for notifications. */
export async function handle(msg: Msg): Promise<object | null> {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return msg && typeof msg === 'object' && 'id' in msg && !('method' in msg) ? null : err((msg as any)?.id, -32600, 'Invalid Request');
  }
  const isNotification = !('id' in msg) || msg.id === undefined;
  if (isNotification) return null;
  const { id, method, params } = msg;
  switch (method) {
    case 'initialize': {
      const req = params?.protocolVersion;
      return ok(id, {
        protocolVersion: SUPPORTED_PROTOCOLS.includes(req) ? req : SUPPORTED_PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, title: 'KYNES Net-Zero Roadmap (local)', version: VERSION },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping': return ok(id, {});
    case 'tools/list': return ok(id, { tools: TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return err(id, -32602, `Unknown tool: ${params?.name}`);
      const bad = checkArgs(tool.inputSchema, params?.arguments);
      if (bad) return ok(id, { content: [{ type: 'text', text: `Invalid arguments: ${bad}` }], isError: true });
      try {
        const out = await tool.run(params?.arguments ?? {});
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false });
      } catch (e) {
        const m = e instanceof UserError ? e.message : `Internal error: ${(e as Error).message}`;
        return ok(id, { content: [{ type: 'text', text: m }], isError: true });
      }
    }
    default: return err(id, -32601, `Method not found: ${method}`);
  }
}

export function serve(input = process.stdin, output = process.stdout) {
  const rl = createInterface({ input, crlfDelay: Infinity });
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    queue = queue.then(async () => {
      let msg: Msg;
      try { msg = JSON.parse(line); } catch { output.write(JSON.stringify(err(null, -32700, 'Parse error')) + '\n'); return; }
      const batch = Array.isArray(msg) ? msg : [msg];
      const out = (await Promise.all(batch.map((m) => handle(m)))).filter(Boolean);
      if (out.length) output.write(JSON.stringify(Array.isArray(msg) ? out : out[0]) + '\n');
    });
  });
  process.stderr.write(`${SERVER_NAME} ${VERSION} ready (stdio, offline)\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) serve();
