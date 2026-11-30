/**
 * Planar geometry on longitude/latitude rings for site screening.
 *
 * Rings are flat arrays [lon0, lat0, lon1, lat1, ...] in decimal degrees (WGS 84 / ITRF-compatible
 * datums; the sub-metre datum differences are far below the simplification tolerance of the
 * bundled data). A ring need not repeat its first vertex; the closing edge is implied.
 *
 * A multi-part area (outer rings and holes) is a list of rings evaluated with the even-odd rule:
 * a point is inside when it lies inside an odd number of rings. This needs no ring orientation
 * and handles holes and islands in holes, provided parts of the same area do not overlap.
 *
 * Distances use a local equirectangular projection centred on the query point:
 *   x = R · Δλ · cos φ0,  y = R · Δφ   (radians, R = mean Earth radius)
 * followed by the planar point-to-segment distance. Against the haversine great-circle distance the
 * relative error is below 0.1 % for separations up to 10 km and below 0.5 % up to 50 km, at latitudes
 * from 0° to 60° (checked in test/nature.test.ts). Within the 5 km screening band this is under 5 m,
 * well below the ~100 m boundary simplification. It is a screening approximation, not a survey-grade
 * geodesic distance.
 */

/** Mean Earth radius R1 of GRS 80 (Moritz 2000, Geodetic Reference System 1980, J. Geodesy 74:128-133), km. */
export const EARTH_RADIUS_KM = 6371.0088;
const RAD = Math.PI / 180;

export type Ring = number[];
export type BBox = [minLon: number, minLat: number, maxLon: number, maxLat: number];

/** Number of vertices in a flat ring. */
export const ringSize = (r: Ring): number => r.length >> 1;

/** Even-odd ray casting for one ring. Points exactly on an edge may fall either way. */
export function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Even-odd rule over all rings of one area (outer rings and holes together). */
export function pointInRings(lon: number, lat: number, rings: Ring[]): boolean {
  let inside = false;
  for (const r of rings) if (pointInRing(lon, lat, r)) inside = !inside;
  return inside;
}

export function bboxOf(rings: Ring[]): BBox {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of rings) for (let i = 0; i < r.length; i += 2) { const x = r[i], y = r[i + 1]; if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
}

export const inBBox = (lon: number, lat: number, b: BBox): boolean => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

/** Lower bound (km) of the distance from a point to a bounding box; 0 when inside. Used to skip far areas. */
export function bboxDistanceKm(lon: number, lat: number, b: BBox): number {
  const dLon = lon < b[0] ? b[0] - lon : lon > b[2] ? lon - b[2] : 0;
  const dLat = lat < b[1] ? b[1] - lat : lat > b[3] ? lat - b[3] : 0;
  // cos of the latitude closest to the pole within the box keeps this a lower bound.
  const latMax = Math.max(Math.abs(b[1]), Math.abs(b[3]), Math.abs(lat));
  return EARTH_RADIUS_KM * RAD * Math.hypot(dLon * Math.cos(Math.min(latMax, 89.9) * RAD), dLat);
}

/** Great-circle distance (haversine), km. Used in tests as the reference for the planar approximation. */
export function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Minimum distance (km) from a point to the edges of the rings (local equirectangular projection; see header). */
export function distanceToRingsKm(lon: number, lat: number, rings: Ring[]): number {
  const kx = EARTH_RADIUS_KM * RAD * Math.cos(lat * RAD), ky = EARTH_RADIUS_KM * RAD;
  let best = Infinity;
  for (const r of rings) {
    const n = r.length;
    if (n < 4) continue;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ax = (r[j] - lon) * kx, ay = (r[j + 1] - lat) * ky, bx = (r[i] - lon) * kx, by = (r[i + 1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + t * dx, py = ay + t * dy;
      const d2 = px * px + py * py;
      if (d2 < best) best = d2;
    }
  }
  return Math.sqrt(best);
}

/** Signed ring area (km²) in a local equirectangular projection at the ring's mean latitude. Positive = counter-clockwise. */
export function ringAreaKm2(r: Ring): number {
  const n = r.length;
  if (n < 6) return 0;
  let latSum = 0; for (let i = 1; i < n; i += 2) latSum += r[i];
  const kx = EARTH_RADIUS_KM * RAD * Math.cos((latSum / (n / 2)) * RAD), ky = EARTH_RADIUS_KM * RAD;
  let s = 0;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) s += r[j] * kx * (r[i + 1] * ky) - r[i] * kx * (r[j + 1] * ky);
  return s / 2;
}

/** Net area (km²) of an even-odd area: sum of signed ring areas, sign-normalised so outer rings count positive. */
export function areaKm2(rings: Ring[]): number {
  const signed = rings.reduce((a, r) => a + ringAreaKm2(r), 0);
  return Math.abs(signed);
}

/**
 * Douglas–Peucker simplification of a closed ring with a tolerance in metres
 * (local equirectangular projection at the ring's first vertex). The first vertex and the vertex
 * farthest from it are kept so that a closed ring does not collapse. Returns the simplified flat ring
 * without a repeated closing vertex.
 */
export function simplifyRing(ring: Ring, toleranceM: number): Ring {
  let pts = ring;
  const n0 = pts.length >> 1;
  if (n0 > 1 && pts[0] === pts[pts.length - 2] && pts[1] === pts[pts.length - 1]) pts = pts.slice(0, -2);
  const n = pts.length >> 1;
  if (n <= 3 || toleranceM <= 0) return pts.slice();
  const lat0 = pts[1];
  const kx = EARTH_RADIUS_KM * 1000 * RAD * Math.cos(lat0 * RAD), ky = EARTH_RADIUS_KM * 1000 * RAD;
  const X = new Float64Array(n), Y = new Float64Array(n);
  for (let i = 0; i < n; i++) { X[i] = pts[2 * i] * kx; Y[i] = pts[2 * i + 1] * ky; }
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = (X[i] - X[0]) ** 2 + (Y[i] - Y[0]) ** 2; if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n); keep[0] = 1; keep[far] = 1;
  const tol2 = toleranceM * toleranceM;
  const stack: [number, number][] = [[0, far], [far, n]];
  while (stack.length) {
    const [a, bRaw] = stack.pop()!;
    const b = bRaw % n; // segment from a to b (b === n wraps to 0)
    let idx = -1, dmax = -1;
    const ax = X[a], ay = Y[a], bx = X[b], by = Y[b], dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (let i = a + 1; i < bRaw; i++) {
      let t = len2 > 0 ? ((X[i] - ax) * dx + (Y[i] - ay) * dy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = (X[i] - ax - t * dx) ** 2 + (Y[i] - ay - t * dy) ** 2;
      if (d > dmax) { dmax = d; idx = i; }
    }
    if (idx >= 0 && dmax > tol2) { keep[idx] = 1; stack.push([a, idx], [idx, bRaw]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[2 * i], pts[2 * i + 1]);
  return out;
}

/** Rounds every coordinate of a flat ring to `digits` decimals and drops consecutive duplicates. */
export function quantiseRing(r: Ring, digits: number): Ring {
  const f = 10 ** digits; const out: number[] = [];
  for (let i = 0; i < r.length; i += 2) {
    const x = Math.round(r[i] * f) / f, y = Math.round(r[i + 1] * f) / f;
    const k = out.length;
    if (k && out[k - 2] === x && out[k - 1] === y) continue;
    out.push(x, y);
  }
  if (out.length >= 4 && out[0] === out[out.length - 2] && out[1] === out[out.length - 1]) out.length -= 2;
  return out;
}
