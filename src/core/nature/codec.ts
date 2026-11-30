/**
 * Compact ring encoding for large bundled protected-area files.
 *
 * "delta-e<d>": every ring is a flat array of integers. The first pair is round(lon·10^d), round(lat·10^d);
 * each later pair is the difference from the previous vertex. Decoding is exact at d decimals (the precision
 * the build script rounded to), so encoding loses nothing; it only makes the JSON smaller and compress better.
 * Files without an `encoding` field carry plain decimal-degree rings and are returned unchanged.
 */
import type { Ring } from './geometry.ts';
import type { ProtectedDataset } from './locate.ts';

const DELTA = /^delta-e(\d)$/;

export function encodeRingDelta(r: Ring, digits: number): number[] {
  const f = 10 ** digits; const out: number[] = []; let px = 0, py = 0;
  for (let i = 0; i < r.length; i += 2) {
    const x = Math.round(r[i] * f), y = Math.round(r[i + 1] * f);
    out.push(x - px, y - py); px = x; py = y;
  }
  return out;
}

export function decodeRingDelta(d: number[], digits: number): Ring {
  const f = 10 ** digits; const out: number[] = new Array(d.length); let x = 0, y = 0;
  for (let i = 0; i < d.length; i += 2) {
    x += d[i]; y += d[i + 1];
    out[i] = x / f; out[i + 1] = y / f;
  }
  return out;
}

/** Decodes a protected-area file as stored in data/nature/protected; plain files pass through. */
export function decodeProtectedDataset(raw: ProtectedDataset & { encoding?: string }): ProtectedDataset {
  if (!raw.encoding) return raw;
  const m = DELTA.exec(raw.encoding);
  if (!m) throw new Error(`unknown ring encoding: ${raw.encoding}`);
  const digits = Number(m[1]);
  const { encoding: _e, ...rest } = raw;
  return { ...rest, areas: raw.areas.map((a) => ({ ...a, rings: a.rings.map((r) => decodeRingDelta(r, digits)) })) };
}
