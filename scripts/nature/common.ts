/**
 * Shared helpers for the nature data build (node >= 23.6, no dependencies, offline once sources exist).
 *
 * Source folder: --src <dir> or NATURE_SRC, default ../netzero-research/D_자연·생물다양성 next to the repo.
 * Output folder: data/nature in the repo.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { simplifyRing, quantiseRing, bboxOf, ringAreaKm2, type Ring } from '../../src/core/nature/geometry.ts';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const OUT = join(REPO, 'data/nature');

export function srcDir(): string {
  const i = process.argv.indexOf('--src');
  const dir = i > 0 ? process.argv[i + 1] : process.env.NATURE_SRC ?? join(REPO, '..', 'netzero-research', 'D_자연·생물다양성');
  const d = resolve(dir.normalize('NFC'));
  if (existsSync(d)) return d;
  const nfd = resolve(dir.normalize('NFD'));
  if (existsSync(nfd)) return nfd;
  throw new Error(`source folder not found: ${d} (use --src <dir> or NATURE_SRC)`);
}

export const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
export function writeJson(rel: string, data: unknown, pretty = true) {
  const p = join(OUT, rel); mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, (pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data)) + '\n');
  return p;
}

/** Date the build is run (UTC, YYYY-MM-DD) unless ACCESSED is set; recorded as the access date of local copies. */
export const ACCESSED = process.env.ACCESSED ?? '2026-11-30';

/** GeoJSON Polygon/MultiPolygon → flat rings (outer rings and holes together; even-odd rule). */
export function geojsonRings(geom: { type: string; coordinates: any }): Ring[] {
  const polys: number[][][][] = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  const out: Ring[] = [];
  for (const poly of polys) for (const ring of poly) out.push(ring.flatMap((p: number[]) => [p[0], p[1]]));
  return out;
}

/** Simplify (metres), quantise (decimals) and drop rings that collapse below 3 vertices or `minAreaKm2`. */
export function compactRings(rings: Ring[], toleranceM: number, digits: number, minAreaKm2 = 0): { rings: Ring[]; dropped: number; vertices: number } {
  const out: Ring[] = []; let dropped = 0, vertices = 0;
  for (const r of rings) {
    const s = quantiseRing(simplifyRing(r, toleranceM), digits);
    if (s.length < 6 || Math.abs(ringAreaKm2(s)) < minAreaKm2) { dropped++; continue; }
    out.push(s); vertices += s.length / 2;
  }
  return { rings: out, dropped, vertices };
}

/**
 * Like compactRings, but a ring that collapses below 3 vertices at `toleranceM` is retried at a quarter of the
 * tolerance and then unsimplified, so small sites are kept rather than dropped. Only rings that are
 * degenerate in the source (fewer than 3 distinct vertices after rounding) are dropped.
 */
export function compactKeep(rings: Ring[], toleranceM: number, digits: number): { rings: Ring[]; dropped: number; vertices: number; refined: number } {
  const out: Ring[] = []; let dropped = 0, vertices = 0, refined = 0;
  for (const r of rings) {
    let s: Ring = [];
    for (const [i, t] of [toleranceM, toleranceM / 4, 0].entries()) {
      s = quantiseRing(simplifyRing(r, t), digits);
      if (s.length >= 6 && ringAreaKm2(s) !== 0) { if (i) refined++; break; }
    }
    if (s.length < 6 || ringAreaKm2(s) === 0) { dropped++; continue; }
    out.push(s); vertices += s.length / 2;
  }
  return { rings: out, dropped, vertices, refined };
}

export const bbox =(rings: Ring[]) => bboxOf(rings).map((v) => Math.round(v * 1e5) / 1e5) as [number, number, number, number];

/** True when the module is the script node was started with (paths compared after realpath and NFC). */
export function isMain(metaUrl: string): boolean {
  if (!process.argv[1]) return false;
  const a = realpathSync(fileURLToPath(metaUrl)).normalize('NFC'), b = realpathSync(resolve(process.argv[1])).normalize('NFC');
  return a === b;
}
