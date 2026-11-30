/**
 * Name crosswalk between WRI Aqueduct 4.0 province rows (GADM 3.6 names) and ADM1 units
 * (geoBoundaries names with ISO 3166-2 codes). Matching is by normalised name; remaining pairs come
 * from an explicit manual table so that every fix is reviewable in the data file.
 */

const SUFFIXES = [
  'special administrative region', 'autonomous region', 'municipality', 'prefecture', 'province', 'metropolitan city', 'special city',
  'uyghur', 'uygur', 'zhuang', 'hui',
];

/**
 * Lower-case ASCII key: strips diacritics, administrative suffixes and punctuation, and rewrites the
 * Korean "-buk-do"/"-nam-do" forms as "north"/"south" prefixes (Chungcheongbuk-do → northchungcheong).
 */
export function normaliseAdmName(name: string): string {
  let s = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  s = s.replace(/-do$/, '').replace(/\s+do$/, '');
  const kr = /^(.+?)(buk|nam)$/.exec(s.replace(/[^a-z]/g, ''));
  if (kr && /(chungcheong|gyeongsang|jeolla)$/.test(kr[1])) s = (kr[2] === 'buk' ? 'north ' : 'south ') + kr[1];
  for (const suf of SUFFIXES) s = s.replace(new RegExp(`\\b${suf}\\b`, 'g'), ' ');
  return s.replace(/[^a-z]/g, '');
}

export interface CrosswalkAqRow { gid: string; name: string }
export interface CrosswalkAdmUnit { iso: string; name: string }
export interface ManualFix { gid: string; iso: string; reason: string }
export interface CrosswalkResult {
  pairs: { gid: string; iso: string; match: 'normalised' | 'manual' }[];
  unmatchedAqueduct: CrosswalkAqRow[];
  unmatchedAdm1: CrosswalkAdmUnit[];
}

/** One-to-one crosswalk. Manual fixes take precedence; a unit or row is used at most once. */
export function buildCrosswalk(rows: CrosswalkAqRow[], units: CrosswalkAdmUnit[], manual: ManualFix[] = []): CrosswalkResult {
  const pairs: CrosswalkResult['pairs'] = [];
  const usedGid = new Set<string>(), usedIso = new Set<string>();
  for (const m of manual) {
    if (!rows.some((r) => r.gid === m.gid) || !units.some((u) => u.iso === m.iso)) continue;
    if (usedGid.has(m.gid) || usedIso.has(m.iso)) continue;
    pairs.push({ gid: m.gid, iso: m.iso, match: 'manual' }); usedGid.add(m.gid); usedIso.add(m.iso);
  }
  const byKey = new Map<string, CrosswalkAdmUnit[]>();
  for (const u of units) { const k = normaliseAdmName(u.name); byKey.set(k, [...(byKey.get(k) ?? []), u]); }
  for (const r of rows) {
    if (usedGid.has(r.gid)) continue;
    const cands = (byKey.get(normaliseAdmName(r.name)) ?? []).filter((u) => !usedIso.has(u.iso));
    if (cands.length !== 1) continue;
    pairs.push({ gid: r.gid, iso: cands[0].iso, match: 'normalised' }); usedGid.add(r.gid); usedIso.add(cands[0].iso);
  }
  return {
    pairs,
    unmatchedAqueduct: rows.filter((r) => !usedGid.has(r.gid)),
    unmatchedAdm1: units.filter((u) => !usedIso.has(u.iso)),
  };
}
