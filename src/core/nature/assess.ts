/**
 * LEAP Assess: register of nature-related risks and opportunities in TNFD categories.
 * Likelihood and magnitude are qualitative labels chosen by the user; the tool does not convert them to
 * scores, multiply them or rank entries by them.
 */

export type RoType = 'risk' | 'opportunity';
export type RoGroup = 'physical' | 'transition' | 'systemic' | 'business-performance' | 'sustainability-performance';
export const QUALITATIVE = ['high', 'medium', 'low', 'unknown'] as const;
export type Qualitative = (typeof QUALITATIVE)[number];
export const HORIZONS = ['short', 'medium', 'long', 'unknown'] as const;
export type Horizon = (typeof HORIZONS)[number];
export const VALUE_CHAIN = ['direct', 'upstream', 'downstream', 'unknown'] as const;
export type ValueChain = (typeof VALUE_CHAIN)[number];

export interface RoCategory { id: string; group: RoGroup }
export interface RoGroupDef { id: RoGroup; type: RoType }
export interface RegisterEntry {
  id: string; type: RoType; category: string; description: string;
  likelihood: Qualitative; magnitude: Qualitative; horizon: Horizon; valueChain: ValueChain;
  siteIds: string[]; response: string;
}

export type EntryIssue = 'no-description' | 'no-category' | 'category-type-mismatch' | 'likelihood-unknown' | 'magnitude-unknown' | 'horizon-unknown' | 'no-response' | 'unknown-site';

/** Group of a category id, or null when the id is not a TNFD category. */
export function categoryGroup(cats: RoCategory[], id: string): RoGroup | null { return cats.find((c) => c.id === id)?.group ?? null; }
const typeOf = (g: RoGroup): RoType => (g === 'business-performance' || g === 'sustainability-performance' ? 'opportunity' : 'risk');

/** Fields that are missing or inconsistent; an empty list means the entry is complete. */
export function checkEntry(e: RegisterEntry, cats: RoCategory[], siteIds: string[]): EntryIssue[] {
  const out: EntryIssue[] = [];
  if (!e.description.trim()) out.push('no-description');
  const g = categoryGroup(cats, e.category);
  if (!g) out.push('no-category');
  else if (typeOf(g) !== e.type) out.push('category-type-mismatch');
  if (e.likelihood === 'unknown') out.push('likelihood-unknown');
  if (e.magnitude === 'unknown') out.push('magnitude-unknown');
  if (e.horizon === 'unknown') out.push('horizon-unknown');
  if (!e.response.trim()) out.push('no-response');
  if (e.siteIds.some((id) => !siteIds.includes(id))) out.push('unknown-site');
  return out;
}

export interface RegisterSummary {
  risks: number; opportunities: number;
  byGroup: Record<RoGroup, number>;
  byHorizon: Record<Horizon, number>;
  /** Entries with at least one issue. */
  incomplete: number;
  withResponse: number;
}

export function summariseRegister(entries: RegisterEntry[], cats: RoCategory[], siteIds: string[]): RegisterSummary {
  const byGroup: Record<RoGroup, number> = { physical: 0, transition: 0, systemic: 0, 'business-performance': 0, 'sustainability-performance': 0 };
  const byHorizon: Record<Horizon, number> = { short: 0, medium: 0, long: 0, unknown: 0 };
  let incomplete = 0, withResponse = 0;
  for (const e of entries) {
    const g = categoryGroup(cats, e.category);
    if (g) byGroup[g]++;
    byHorizon[e.horizon]++;
    if (checkEntry(e, cats, siteIds).length) incomplete++;
    if (e.response.trim()) withResponse++;
  }
  return { risks: entries.filter((e) => e.type === 'risk').length, opportunities: entries.filter((e) => e.type === 'opportunity').length, byGroup, byHorizon, incomplete, withResponse };
}

/** Entries in register order grouped by TNFD group (risk groups first); order inside a group is the user's order. */
export function groupEntries(entries: RegisterEntry[], cats: RoCategory[]): { group: RoGroup | null; entries: RegisterEntry[] }[] {
  const order: (RoGroup | null)[] = ['physical', 'transition', 'systemic', 'business-performance', 'sustainability-performance', null];
  return order.map((g) => ({ group: g, entries: entries.filter((e) => categoryGroup(cats, e.category) === g) })).filter((x) => x.entries.length);
}
