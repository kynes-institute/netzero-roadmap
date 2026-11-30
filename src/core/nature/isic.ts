/**
 * ISIC Rev.4 activity selection. The bundled list (data/nature/isic.json) holds sections and divisions,
 * whose codes and titles are identical in ISIC Rev.4 and NACE Rev.2 (Eurostat 2008, NACE Rev.2, para. 121);
 * titles are taken from the Eurostat publication, which may be re-used with acknowledgement.
 * Group and class codes (3-4 digits) can be typed by the user for ENCORE filtering.
 */
export interface IsicSection { code: string; name: string; nameKo: string }
export interface IsicDivision { code: string; section: string; name: string; nameKo: string }
export interface IsicData { sections: IsicSection[]; divisions: IsicDivision[] }

/** Accepts a 2-digit division, 3-digit group or 4-digit class code (dots and spaces ignored). */
export function parseIsicCode(input: string): string | null {
  const d = input.replace(/[\s.]/g, '');
  return /^\d{2,4}$/.test(d) ? d : null;
}

/** Division and section for a code; null when the division is not in the list. */
export function isicLookup(data: IsicData, code: string): { division: IsicDivision; section: IsicSection } | null {
  const c = parseIsicCode(code);
  if (!c) return null;
  const division = data.divisions.find((d) => d.code === c.slice(0, 2));
  const section = division && data.sections.find((s) => s.code === division.section);
  return division && section ? { division, section } : null;
}

export interface SectorGuidance { id: string; title: string; version: string; url: string; divisions: string[]; mappingNote: string }

/** TNFD sector guidance documents whose (indicative) division list contains the site's division. */
export function guidanceFor(list: SectorGuidance[], code: string): SectorGuidance[] {
  const c = parseIsicCode(code);
  return c ? list.filter((g) => g.divisions.includes(c.slice(0, 2))) : [];
}
