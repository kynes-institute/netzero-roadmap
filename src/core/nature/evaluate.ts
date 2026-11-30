/**
 * LEAP Evaluate: priority dependencies and impacts per site.
 * A rating from a user-loaded ENCORE file of VH or H puts an item on the list; so does a user's "relevant" mark
 * in the checklist. Ratings are never added up or turned into scores (LEAP v2.0 p. 55 cautions against it).
 */
import type { EncoreRating } from './encore.ts';

export type PriorityKind = 'dependency' | 'pressure';
export const PRIORITY_RATINGS: EncoreRating[] = ['VH', 'H'];

/** ENCORE rating already matched to a site by ISIC code. */
export interface SiteEncoreRating { file: string; kind: PriorityKind | 'unknown'; item: string; rating: EncoreRating }
export interface PriorityItem { kind: PriorityKind | 'unknown'; item: string; source: 'encore' | 'user'; rating?: EncoreRating; file?: string }
export interface SitePriorities {
  siteId: string;
  /** True when at least one ENCORE rating was matched to the site. */
  encoreUsed: boolean;
  items: PriorityItem[];
  /** Matched ENCORE ratings below H (not on the list) and checklist items not yet assessed. */
  counts: { encoreRated: number; encoreBelow: number; userYes: number; userNo: number; userUnknown: number };
}

/** Checklist key prefix → kind: 'svc:' ecosystem service (dependency), 'prs:' impact driver (pressure). */
export const checklistKind = (key: string): PriorityKind | null => (key.startsWith('svc:') ? 'dependency' : key.startsWith('prs:') ? 'pressure' : null);

const KIND_ORDER = { dependency: 0, pressure: 1, unknown: 2 } as const;

export function evaluatePriorities(input: {
  sites: { id: string }[];
  encoreBySite: Record<string, SiteEncoreRating[] | undefined>;
  checklist: Record<string, Record<string, 'yes' | 'no'> | undefined>;
  /** All checklist keys (for the not-assessed count). */
  checklistKeys: string[];
}): SitePriorities[] {
  return input.sites.map((s) => {
    const enc = input.encoreBySite[s.id] ?? [];
    const marks = input.checklist[s.id] ?? {};
    const fromEncore: PriorityItem[] = enc.filter((r) => PRIORITY_RATINGS.includes(r.rating))
      .map((r) => ({ kind: r.kind, item: r.item, source: 'encore' as const, rating: r.rating, file: r.file }));
    const fromUser: PriorityItem[] = input.checklistKeys.filter((k) => marks[k] === 'yes' && checklistKind(k))
      .map((k) => ({ kind: checklistKind(k)!, item: k, source: 'user' as const }));
    const items = [...fromEncore, ...fromUser].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
      || (a.source === b.source ? 0 : a.source === 'encore' ? -1 : 1)
      || PRIORITY_RATINGS.indexOf(a.rating!) - PRIORITY_RATINGS.indexOf(b.rating!)
      || a.item.localeCompare(b.item));
    const yes = input.checklistKeys.filter((k) => marks[k] === 'yes').length;
    const no = input.checklistKeys.filter((k) => marks[k] === 'no').length;
    return {
      siteId: s.id, encoreUsed: enc.length > 0, items,
      counts: { encoreRated: enc.length, encoreBelow: enc.filter((r) => !PRIORITY_RATINGS.includes(r.rating)).length, userYes: yes, userNo: no, userUnknown: input.checklistKeys.length - yes - no },
    };
  });
}
