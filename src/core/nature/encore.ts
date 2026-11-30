/**
 * Reader for a user's own ENCORE knowledge-base download (CSV or XLSX), parsed on the device.
 *
 * ENCORE data are licensed CC BY-SA 4.0 and require a login to download, so the tool does not bundle
 * them. The 2024 knowledge base rates 271 ISIC Rev.4 activities (group or class level) against 25
 * ecosystem services (dependencies) and a set of pressures (impacts) on a VH/H/M/L/VL scale with N/A
 * and ND (ENCORE Country Dashboard Methodology v3.0, sections 3.1.4 and 8.2).
 *
 * The exact column layout of the download could not be checked (login required). The parser is
 * therefore header-name based and accepts two layouts:
 *  - wide: one row per ISIC activity, one column per ecosystem service or pressure, cells = ratings;
 *  - long: one row per activity × item, with an item column and a rating column.
 * The ISIC column is the first header matching /isic/ and /(unique|code|class|group)/ (or exactly "ISIC").
 */

export type EncoreRating = 'VH' | 'H' | 'M' | 'L' | 'VL' | 'N/A' | 'ND';
export const ENCORE_RATINGS: EncoreRating[] = ['VH', 'H', 'M', 'L', 'VL', 'N/A', 'ND'];

/** Normalises rating spellings ("Very high", "vh", "Not applicable", "No data", ...); null when not a rating. */
export function normaliseRating(v: unknown): EncoreRating | null {
  const s = String(v ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (!s) return null;
  const map: Record<string, EncoreRating> = {
    vh: 'VH', 'very high': 'VH', h: 'H', high: 'H', m: 'M', medium: 'M', l: 'L', low: 'L', vl: 'VL', 'very low': 'VL',
    'n/a': 'N/A', na: 'N/A', 'not applicable': 'N/A', 'not relevant': 'N/A', nd: 'ND', 'no data': 'ND', 'not determined': 'ND',
  };
  return map[s] ?? null;
}

/** RFC 4180 CSV parser (quoted fields, doubled quotes, CRLF). Delimiter detected from the first line (comma, semicolon or tab). */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const nl = t.search(/\r?\n/);
  const first = nl < 0 ? t : t.slice(0, nl);
  const counts = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 1 ? counts[0][0] : ',';
  const rows: string[][] = []; let row: string[] = []; let f = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

// ---------- minimal XLSX (OOXML) reader ----------

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Lists the entries of a ZIP archive from its central directory and returns a reader for each. */
export function unzipEntries(buf: Uint8Array): Map<string, () => Promise<Uint8Array>> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip archive');
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, () => Promise<Uint8Array>>();
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad central directory');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(off + 26, true), lxlen = dv.getUint16(off + 28, true);
    const start = off + 30 + lnlen + lxlen; const raw = buf.subarray(start, start + csize);
    out.set(name, async () => (method === 0 ? raw.slice() : method === 8 ? inflateRaw(raw) : Promise.reject(new Error(`zip method ${method}`))));
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

const xmlUnescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

/** Reads every worksheet of an XLSX file as rows of strings (shared and inline strings, numbers as text). */
export async function readXlsx(buf: Uint8Array): Promise<{ name: string; rows: string[][] }[]> {
  const z = unzipEntries(buf); const dec = new TextDecoder();
  const text = async (n: string) => { const f = z.get(n); return f ? dec.decode(await f()) : ''; };
  const shared: string[] = [];
  const sst = await text('xl/sharedStrings.xml');
  for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(xmlUnescape([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')));
  const wb = await text('xl/workbook.xml'); const rels = await text('xl/_rels/workbook.xml.rels');
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => [/Id="([^"]+)"/.exec(m[0])?.[1] ?? '', /Target="([^"]+)"/.exec(m[0])?.[1] ?? '']));
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ name: xmlUnescape(/name="([^"]*)"/.exec(m[0])?.[1] ?? ''), rid: /r:id="([^"]+)"/.exec(m[0])?.[1] ?? '' }));
  const out: { name: string; rows: string[][] }[] = [];
  for (const s of sheets) {
    let path = target.get(s.rid) ?? ''; path = path.startsWith('/') ? path.slice(1) : `xl/${path}`;
    const xml = await text(path); const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row: string[] = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1]; const body = c[2] ?? '';
        const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1]; const type = /t="([^"]+)"/.exec(attrs)?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        let val = '';
        if (type === 's' && v !== undefined) val = shared[+v] ?? '';
        else if (type === 'inlineStr') val = xmlUnescape([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
        else if (v !== undefined) val = xmlUnescape(v);
        const idx = ref ? colIndex(ref) : row.length;
        while (row.length < idx) row.push('');
        row[idx] = val;
      }
      rows.push(row);
    }
    out.push({ name: s.name, rows: rows.filter((r) => r.some((x) => x.trim() !== '')) });
  }
  return out;
}

// ---------- table interpretation ----------

export interface EncoreRecord { isic: string; isicDigits: string; activity?: string; item: string; rating: EncoreRating }
export interface EncoreTable {
  kind: 'dependency' | 'pressure' | 'unknown'; layout: 'wide' | 'long';
  isicColumn: string; activityColumn?: string; itemColumns: string[];
  records: EncoreRecord[]; skippedRows: number;
}

const isIsicHeader = (h: string) => /isic/i.test(h) && (/(unique|code|class|group|level)/i.test(h) || h.trim().toLowerCase() === 'isic');
const ITEM_HEADERS = /^(ecosystem service|ecosystem services|service|dependency|pressure|impact driver|pressures)$/i;
const RATING_HEADERS = /(rating|materiality)/i;
const NAME_HEADERS = /(description|name|activity|title)/i;
/** Digits of an ISIC code cell ("0111", "A_01_011_0111" → last digit group, "C 20.1" → "201"). */
export function isicDigits(cell: string): string {
  const groups = cell.match(/\d+/g);
  if (!groups) return '';
  if (groups.length > 1 && groups.every((g, i) => i === 0 || g.startsWith(groups[i - 1]))) return groups[groups.length - 1];
  return groups.join('');
}

/** Finds the header row (first row with an ISIC column within the first 10 rows) and interprets the table. */
export function interpretEncore(rows: string[][], hint?: 'dependency' | 'pressure'): EncoreTable | null {
  const hi = rows.slice(0, 10).findIndex((r) => r.some(isIsicHeader));
  if (hi < 0) return null;
  const header = rows[hi].map((h) => h.trim());
  const body = rows.slice(hi + 1);
  const isicIdx = header.findIndex(isIsicHeader);
  const itemIdx = header.findIndex((h) => ITEM_HEADERS.test(h));
  const ratingIdx = header.findIndex((h) => RATING_HEADERS.test(h));
  const nameIdx = header.findIndex((h, i) => i !== isicIdx && NAME_HEADERS.test(h) && !RATING_HEADERS.test(h) && !ITEM_HEADERS.test(h));
  const text = header.join(' ').toLowerCase();
  let kind: EncoreTable['kind'] = hint ?? (/pressure|impact/.test(text) ? 'pressure' : /dependenc|ecosystem service|pollination|water supply/.test(text) ? 'dependency' : 'unknown');
  const records: EncoreRecord[] = []; let skipped = 0;
  if (itemIdx >= 0 && ratingIdx >= 0) {
    for (const r of body) {
      const code = (r[isicIdx] ?? '').trim(); const rating = normaliseRating(r[ratingIdx]); const item = (r[itemIdx] ?? '').trim();
      if (!code || !rating || !item) { skipped++; continue; }
      records.push({ isic: code, isicDigits: isicDigits(code), activity: nameIdx >= 0 ? r[nameIdx]?.trim() || undefined : undefined, item, rating });
    }
    if (kind === 'unknown') kind = /pressure|impact/i.test(header[itemIdx]) ? 'pressure' : 'dependency';
    return { kind, layout: 'long', isicColumn: header[isicIdx], activityColumn: nameIdx >= 0 ? header[nameIdx] : undefined, itemColumns: [header[itemIdx]], records, skippedRows: skipped };
  }
  // Wide layout: item columns are those where most non-empty cells are ratings.
  const itemCols = header.map((h, i) => ({ h, i })).filter(({ i }) => {
    if (i === isicIdx) return false;
    const vals = body.map((r) => (r[i] ?? '').trim()).filter(Boolean);
    return vals.length > 0 && vals.filter((v) => normaliseRating(v)).length / vals.length >= 0.8;
  });
  if (!itemCols.length) return null;
  for (const r of body) {
    const code = (r[isicIdx] ?? '').trim();
    if (!code) { skipped++; continue; }
    for (const { h, i } of itemCols) {
      const rating = normaliseRating(r[i]);
      if (rating) records.push({ isic: code, isicDigits: isicDigits(code), activity: nameIdx >= 0 ? r[nameIdx]?.trim() || undefined : undefined, item: h, rating });
    }
  }
  return { kind, layout: 'wide', isicColumn: header[isicIdx], activityColumn: nameIdx >= 0 ? header[nameIdx] : undefined, itemColumns: itemCols.map((c) => c.h), records, skippedRows: skipped };
}

/**
 * Records for an ISIC code (division, group or class digits). ENCORE rates at group or class level, so a
 * record matches when either code is a prefix of the other (e.g. site class 2011 matches group 201;
 * site division 20 matches every group/class in 20). The most specific matching record codes are kept.
 */
export function filterByIsic(records: EncoreRecord[], code: string): EncoreRecord[] {
  const d = code.replace(/\D/g, '');
  if (!d) return [];
  const hits = records.filter((r) => r.isicDigits && (r.isicDigits.startsWith(d) || d.startsWith(r.isicDigits)));
  // If the site code is more specific than some records and an exact/longer record exists, drop the shorter ones.
  const longest = Math.max(0, ...hits.filter((r) => d.startsWith(r.isicDigits)).map((r) => r.isicDigits.length));
  return hits.filter((r) => !d.startsWith(r.isicDigits) || r.isicDigits.length === longest);
}

/** Ratings ordered for display: VH first, ND/N/A last. */
export const ratingOrder = (r: EncoreRating) => ENCORE_RATINGS.indexOf(r);
