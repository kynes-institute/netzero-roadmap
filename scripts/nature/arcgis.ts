/**
 * Download helper for ArcGIS feature services (Natural England open data, USGS PAD-US web service).
 * Used only by the build scripts with --fetch; the app never calls a remote service.
 *
 * A layer is saved as:
 *   <dir>/<name>.item.json     ArcGIS Online item (title, licenseInfo, accessInformation, modified)
 *   <dir>/<name>.layer.json    layer metadata (fields, spatial reference, editing info)
 *   <dir>/<name>.pNNN.geojson  query pages, outSR=4326 (the service reprojects from its native system)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ArcgisLayer {
  /** File stem in the source folder. */
  name: string;
  /** Feature layer URL ending in /FeatureServer/<id>. */
  url: string;
  /** ArcGIS Online item id (licence text and modification date are read from it). */
  itemId: string;
  where?: string;
  outFields: string[];
  pageSize?: number;
  /** Decimal places of returned coordinates (server-side rounding; 6 ≈ 0.1 m). */
  geometryPrecision?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string, tries = 4): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.error) throw new Error(JSON.stringify(j.error));
      return j;
    } catch (e) {
      if (i + 1 >= tries) throw new Error(`${url}: ${(e as Error).message}`);
      await sleep(2000 * (i + 1));
    }
  }
}

/** Downloads one layer page by page (resultOffset) into `dir`. Existing pages are kept unless `force`. */
export async function fetchArcgisLayer(dir: string, l: ArcgisLayer, force = false): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const log: string[] = [];
  if (force || !existsSync(join(dir, `${l.name}.item.json`))) {
    writeFileSync(join(dir, `${l.name}.item.json`), JSON.stringify(await getJson(`https://www.arcgis.com/sharing/rest/content/items/${l.itemId}?f=json`), null, 2));
    writeFileSync(join(dir, `${l.name}.layer.json`), JSON.stringify(await getJson(`${l.url}?f=json`), null, 2));
  }
  if (!force && pagesOf(dir, l.name).length) return [`${l.name}: kept ${pagesOf(dir, l.name).length} existing pages`];
  const where = l.where ?? '1=1';
  const count = (await getJson(`${l.url}/query?${new URLSearchParams({ where, returnCountOnly: 'true', f: 'json' })}`)).count as number;
  const size = l.pageSize ?? 200;
  let got = 0;
  for (let p = 0, off = 0; off < count; p++, off += size) {
    const q = new URLSearchParams({ where, outFields: l.outFields.join(','), outSR: '4326', orderByFields: 'OBJECTID', resultOffset: String(off), resultRecordCount: String(size), f: 'geojson', ...(l.geometryPrecision ? { geometryPrecision: String(l.geometryPrecision) } : {}) });
    const j = await getJson(`${l.url}/query?${q}`);
    got += j.features.length;
    writeFileSync(join(dir, `${l.name}.p${String(p).padStart(3, '0')}.geojson`), JSON.stringify(j));
  }
  log.push(`${l.name}: ${got}/${count} features (where ${where})`);
  if (got !== count) throw new Error(`${l.name}: downloaded ${got} of ${count} features`);
  return log;
}

export const pagesOf = (dir: string, name: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith(`${name}.p`) && f.endsWith('.geojson')).sort() : []);

/** All features of a downloaded layer, in page order. */
export function readLayerFeatures(dir: string, name: string): { properties: any; geometry: any }[] {
  const pages = pagesOf(dir, name);
  if (!pages.length) throw new Error(`no downloaded pages for ${name} in ${dir} (run with --fetch)`);
  return pages.flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).features);
}

export const readItem = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, `${name}.item.json`), 'utf8'));

/** Plain text of an HTML licence field. */
export const stripHtml = (s: string) => (s ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();

/** YYYY-MM-DD of an ArcGIS epoch-millisecond timestamp. */
export const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
