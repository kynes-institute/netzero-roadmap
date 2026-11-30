/**
 * Minimal ESRI shapefile reader for the nature data build (no dependencies).
 * Reads polygon geometry (shape types 5, 15, 25; Z and M values ignored) from .shp and attribute rows
 * from .dbf (dBASE III; character, numeric and float fields; text decoded with the given encoding).
 * Specification: ESRI Shapefile Technical Description (July 1998).
 */
import type { Ring } from '../../src/core/nature/geometry.ts';

/** Polygon records of a .shp file: one entry per record, each a list of flat rings [lon, lat, ...]. Null shapes give []. */
export function readShpPolygons(buf: Uint8Array): Ring[][] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getInt32(0, false) !== 9994) throw new Error('not a shapefile (file code)');
  const fileType = dv.getInt32(32, true);
  if (![5, 15, 25].includes(fileType)) throw new Error(`shape type ${fileType} is not a polygon type`);
  const fileLen = dv.getInt32(24, false) * 2;
  const out: Ring[][] = [];
  let p = 100;
  while (p + 8 <= Math.min(fileLen, buf.length)) {
    const len = dv.getInt32(p + 4, false) * 2; const c = p + 8;
    const type = dv.getInt32(c, true);
    if (type === 0) { out.push([]); p = c + len; continue; }
    if (![5, 15, 25].includes(type)) throw new Error(`record shape type ${type} at byte ${p}`);
    const nParts = dv.getInt32(c + 36, true), nPts = dv.getInt32(c + 40, true);
    const parts: number[] = []; for (let i = 0; i < nParts; i++) parts.push(dv.getInt32(c + 44 + 4 * i, true));
    const pts = c + 44 + 4 * nParts;
    const rings: Ring[] = [];
    for (let k = 0; k < nParts; k++) {
      const a = parts[k], b = k + 1 < nParts ? parts[k + 1] : nPts; const r: number[] = [];
      for (let i = a; i < b; i++) r.push(dv.getFloat64(pts + 16 * i, true), dv.getFloat64(pts + 16 * i + 8, true));
      // The closing vertex repeats the first one; rings here imply the closing edge.
      if (r.length >= 4 && r[0] === r[r.length - 2] && r[1] === r[r.length - 1]) r.length -= 2;
      rings.push(r);
    }
    out.push(rings);
    p = c + len;
  }
  return out;
}

/** Rows of a .dbf file as objects of trimmed strings, in record order (aligned with the .shp); deleted records carry _deleted = '1'. */
export function readDbf(buf: Uint8Array, encoding = 'utf-8'): Record<string, string>[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = dv.getUint32(4, true), headerLen = dv.getUint16(8, true), recLen = dv.getUint16(10, true);
  const ascii = new TextDecoder('latin1'); const dec = new TextDecoder(encoding);
  const fields: { name: string; len: number }[] = [];
  for (let o = 32; buf[o] !== 0x0d && o < headerLen; o += 32) fields.push({ name: ascii.decode(buf.subarray(o, o + 11)).replace(/\0.*$/, ''), len: buf[o + 16] });
  const rows: Record<string, string>[] = [];
  for (let r = 0; r < n; r++) {
    let p = headerLen + r * recLen;
    const row: Record<string, string> = buf[p] === 0x2a ? { _deleted: '1' } : {};
    p++;
    for (const f of fields) { row[f.name] = dec.decode(buf.subarray(p, p + f.len)).trim(); p += f.len; }
    rows.push(row);
  }
  return rows;
}
