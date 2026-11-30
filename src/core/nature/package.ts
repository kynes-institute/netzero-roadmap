/**
 * Nature inputs in the verification package and the reproducibility fingerprint.
 * The spec holds everything that determines the nature results: site inputs, the Locate values derived from
 * bundled data (with the dataset versions), metric entries and definitions, checklist marks, matched ENCORE
 * ratings and the risk/opportunity register. Site names and disclosure wording are left out, as company names
 * are left out of the climate part.
 */
import { computeCoreMetrics, type GhgInput, type MetricDefCore, type MetricEntry, type MetricStatus, type WaterSource } from './metrics.ts';
import { evaluatePriorities, type SiteEncoreRating, type PriorityItem } from './evaluate.ts';
import type { RegisterEntry } from './assess.ts';
import type { Proximity } from './locate.ts';

export const NATURE_SCHEMA = 'kynes-nature-input/1';

export interface NatureSiteSpec {
  id: string; country: string; lat?: number; lon?: number; adm1Iso?: string; areaHa?: number; isic?: string;
  withdrawalM3?: number; dischargeM3?: number; waterSource?: WaterSource;
  /** Values from the Locate step (bundled data); recorded so the metrics can be recomputed without the data files. */
  locate: { adm1Iso?: string; waterLevel: 'province' | 'country' | 'none'; waterGid?: string; waterCat?: number; waterScarce: boolean | null; protected: { datasetId: string; id: string; proximity: Proximity }[] };
}
export interface NatureSpec {
  schema: typeof NATURE_SCHEMA;
  reportingYear?: number;
  /** Bundled datasets used (id and version), and the versions of the metric and framework definitions. */
  datasets: { id: string; version: string }[];
  metricsVersion: string;
  frameworkVersion: string;
  metricDefs: MetricDefCore[];
  sites: NatureSiteSpec[];
  entries: Record<string, MetricEntry>;
  checklist: Record<string, Record<string, 'yes' | 'no'>>;
  encore: Record<string, SiteEncoreRating[]>;
  register: RegisterEntry[];
}

export interface NatureResults {
  metrics: { id: string; status: MetricStatus; value: number | null; parts: { key: string; value: number | null }[] }[];
  priorities: { siteId: string; items: PriorityItem[] }[];
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const tidy = (v: number) => Number(v.toPrecision(12));
const cleanNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? tidy(v) : undefined);

function cleanEntry(e: MetricEntry | undefined): MetricEntry | undefined {
  if (!e) return undefined;
  const v: Record<string, number> = {};
  for (const [k, x] of Object.entries(e.v ?? {})) { const n = cleanNum(x); if (n !== undefined) v[k] = n; }
  const out: MetricEntry = { v: Object.keys(v).length ? v : undefined, text: e.text?.trim() || undefined, na: e.na || undefined, reason: e.reason?.trim() || undefined };
  return out.v || out.text || out.na || out.reason ? out : undefined;
}

/** Canonical form: sites and datasets sorted by id, empty entries and marks dropped, numbers tidied. */
export function normaliseNature(spec: NatureSpec | undefined): NatureSpec | undefined {
  if (!spec || !spec.sites?.length) return undefined;
  const entries: Record<string, MetricEntry> = {};
  for (const [k, e] of Object.entries(spec.entries ?? {})) { const c = cleanEntry(e); if (c) entries[k] = c; }
  const ids = new Set(spec.sites.map((s) => s.id));
  const checklist: Record<string, Record<string, 'yes' | 'no'>> = {};
  for (const [sid, m] of Object.entries(spec.checklist ?? {})) {
    if (!ids.has(sid)) continue;
    const kept = Object.fromEntries(Object.entries(m).filter(([, v]) => v === 'yes' || v === 'no').sort(([a], [b]) => (a < b ? -1 : 1)));
    if (Object.keys(kept).length) checklist[sid] = kept as Record<string, 'yes' | 'no'>;
  }
  const encore: Record<string, SiteEncoreRating[]> = {};
  for (const [sid, rs] of Object.entries(spec.encore ?? {})) {
    if (!ids.has(sid) || !rs.length) continue;
    encore[sid] = [...rs].sort((a, b) => (a.file + a.kind + a.item < b.file + b.kind + b.item ? -1 : 1));
  }
  return {
    schema: NATURE_SCHEMA,
    reportingYear: cleanNum(spec.reportingYear),
    datasets: [...spec.datasets].sort(byId),
    metricsVersion: spec.metricsVersion,
    frameworkVersion: spec.frameworkVersion,
    metricDefs: spec.metricDefs,
    sites: spec.sites.map((s) => ({
      id: s.id, country: s.country, lat: cleanNum(s.lat), lon: cleanNum(s.lon), adm1Iso: s.adm1Iso || undefined, areaHa: cleanNum(s.areaHa), isic: s.isic || undefined,
      withdrawalM3: cleanNum(s.withdrawalM3), dischargeM3: cleanNum(s.dischargeM3), waterSource: s.waterSource || undefined,
      locate: { ...s.locate, protected: [...s.locate.protected].sort((a, b) => (a.datasetId + a.id < b.datasetId + b.id ? -1 : 1)) },
    })).sort(byId),
    entries, checklist, encore,
    register: spec.register.map((e) => ({ ...e, description: e.description.trim(), response: e.response.trim(), siteIds: [...e.siteIds].sort() })),
  };
}

/** Results recomputed from a (normalised) spec; GHG comes from the climate part of the same package. */
export function natureResults(spec: NatureSpec, ghg?: GhgInput | null): NatureResults {
  const rows = computeCoreMetrics({ metrics: spec.metricDefs }, {
    sites: spec.sites.map((s) => ({ id: s.id, areaHa: s.areaHa, withdrawalM3: s.withdrawalM3, dischargeM3: s.dischargeM3, waterSource: s.waterSource, waterScarce: s.locate.waterScarce })),
    entries: spec.entries, ghg,
  });
  const keys = [...new Set(Object.values(spec.checklist).flatMap((m) => Object.keys(m)))].sort();
  const pr = evaluatePriorities({ sites: spec.sites, encoreBySite: spec.encore, checklist: spec.checklist, checklistKeys: keys });
  return {
    metrics: rows.map((r) => ({ id: r.id, status: r.status, value: r.value, parts: r.parts.map((p) => ({ key: p.key, value: p.value })) })),
    priorities: pr.map((p) => ({ siteId: p.siteId, items: p.items })),
  };
}
