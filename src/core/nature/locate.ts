/**
 * LEAP "Locate" screening for one site: administrative unit (ADM1), protected areas inside or near,
 * and WRI Aqueduct 4.0 baseline water stress.
 *
 * The functions only read bundled data passed in by the caller; nothing leaves the device.
 * Results are screening indications, not legal or survey determinations.
 */
import { pointInRings, distanceToRingsKm, bboxDistanceKm, inBBox, type Ring, type BBox } from './geometry.ts';

export interface Provenance {
  source: string; url: string; version: string; licence: string; licenceUrl?: string; attribution: string; accessed: string;
  simplification?: string; note?: string;
}

/** One administrative unit with even-odd rings. */
export interface AdmUnit { iso: string; name: string; bbox: BBox; rings: Ring[] }

export interface ProtectedArea {
  id: string; name: string; nameEn?: string; designation: string; designationEn?: string; bbox: BBox; rings: Ring[]; areaKm2?: number;
}
/** A first-level unit (ISO 3166-2) inside the country for which a dataset holds no data. */
export interface CoverageGap { iso: string; name: string; nameKo?: string; reason: string }
export interface ProtectedDataset {
  id: string; title: string; titleEn?: string; provenance: Provenance; disclaimer?: string; disclaimerEn?: string; coverage: string; coverageEn?: string;
  /** Units the dataset does not cover (e.g. Scotland for an England-only dataset). */
  coverageGaps?: CoverageGap[];
  areas: ProtectedArea[];
}

/**
 * Whether a dataset covers the site's first-level unit: 'full' when the dataset has no gaps or the unit is
 * known and not a gap; 'gap' when the unit is a gap; 'unknown' when the dataset has gaps and the unit is not known.
 */
export function coverageOf(ds: Pick<ProtectedDataset, 'coverageGaps'>, adm1Iso: string | undefined): { status: 'full' | 'gap' | 'unknown'; gap?: CoverageGap } {
  const gaps = ds.coverageGaps ?? [];
  if (!gaps.length) return { status: 'full' };
  if (!adm1Iso) return { status: 'unknown' };
  const gap = gaps.find((g) => g.iso === adm1Iso);
  return gap ? { status: 'gap', gap } : { status: 'full' };
}

/** Per-country geometry file (data/nature/geo/<cc>.json). */
export interface NatureCountryGeo {
  country: string; iso3: string;
  /**
   * Distance (km) within which a point outside every simplified outline is still matched to the nearest
   * unit. Set by the build script from the boundary simplification tolerance and recorded in the data file.
   */
  snapToleranceKm: number;
  adm0: { provenance: Provenance; unit: AdmUnit };
  /** Absent when no redistributable ADM1 boundary set exists for the country. */
  adm1?: { provenance: Provenance; units: AdmUnit[] };
  protected: ProtectedDataset[];
}

/** WRI Aqueduct 4.0 baseline water stress, total-demand weighting ("bws", "Tot"). */
export interface WaterStressRow { gid: string; name: string; score: number; cat: number; label: string }
export interface AqueductProvince extends WaterStressRow {
  /** ISO 3166-2 code of the matched geoBoundaries ADM1 unit (or of the ISO list when no ADM1 geometry is bundled). */
  iso?: string;
  match?: 'normalised' | 'manual';
  /** Corrected display name when the source name is mis-encoded or misspelt. */
  nameDisplay?: string;
  /** Korean display name (Korean provinces). */
  nameKo?: string;
  matchNote?: string;
}
export interface AqueductCountry {
  country: WaterStressRow; provinces: AqueductProvince[];
  /** Aqueduct provinces without an ADM1 counterpart ("매칭 안 됨"). */
  unmatchedAqueduct: { gid: string; name: string; reason: string }[];
  /** ADM1 units without an Aqueduct province row. */
  unmatchedAdm1: { iso: string; name: string; reason: string }[];
}
export interface AqueductData {
  provenance: Provenance; indicator: string; weight: string;
  categories: { cat: number; label: string; range: string }[];
  /** Categories counted as "water-scarce area" for TNFD core global metric C3.0. */
  waterScarceCategories: number[];
  waterScarceRule: { text: string; textEn: string; refs: string[] };
  countries: Record<string, AqueductCountry>;
}

export type Proximity = 'inside' | 'within1km' | 'within5km' | 'beyond';
/** Screening bands in km (the tool's own bands; TNFD LEAP v2.0 Table 6 says "within, or in proximity to" without a distance). */
export const PROXIMITY_BANDS_KM = { near: 1, far: 5 } as const;

export function proximityOf(inside: boolean, distanceKm: number): Proximity {
  if (inside) return 'inside';
  if (distanceKm < PROXIMITY_BANDS_KM.near) return 'within1km';
  if (distanceKm < PROXIMITY_BANDS_KM.far) return 'within5km';
  return 'beyond';
}

export interface ProtectedHit { datasetId: string; id: string; name: string; nameEn?: string; designation: string; designationEn?: string; proximity: Proximity; distanceKm: number }

/** Protected areas the site is inside or within the outer band of, nearest first. Distance is 0 when inside. */
export function screenProtected(ds: ProtectedDataset, lon: number, lat: number): ProtectedHit[] {
  const hits: ProtectedHit[] = [];
  for (const a of ds.areas) {
    if (bboxDistanceKm(lon, lat, a.bbox) >= PROXIMITY_BANDS_KM.far) continue;
    const inside = inBBox(lon, lat, a.bbox) && pointInRings(lon, lat, a.rings);
    const d = inside ? 0 : distanceToRingsKm(lon, lat, a.rings);
    const p = proximityOf(inside, d);
    if (p === 'beyond') continue;
    hits.push({ datasetId: ds.id, id: a.id, name: a.name, nameEn: a.nameEn, designation: a.designation, designationEn: a.designationEn, proximity: p, distanceKm: d });
  }
  return hits.sort((x, y) => x.distanceKm - y.distanceKm || x.name.localeCompare(y.name));
}

/** Nearest protected area of a dataset regardless of the bands (for context), or null when the dataset is empty. */
export function nearestProtected(ds: ProtectedDataset, lon: number, lat: number): { area: ProtectedArea; distanceKm: number; inside: boolean } | null {
  let best: { area: ProtectedArea; distanceKm: number; inside: boolean } | null = null;
  for (const a of ds.areas) {
    if (best && bboxDistanceKm(lon, lat, a.bbox) >= best.distanceKm) continue;
    const inside = inBBox(lon, lat, a.bbox) && pointInRings(lon, lat, a.rings);
    const d = inside ? 0 : distanceToRingsKm(lon, lat, a.rings);
    if (!best || d < best.distanceKm) best = { area: a, distanceKm: d, inside };
  }
  return best;
}

export type AdmMatch = { unit: AdmUnit; how: 'inside' | 'nearest'; distanceKm: number };

/**
 * ADM1 unit containing the point. When the point falls outside every simplified unit (coastline
 * simplification, small islands), the nearest unit within `snapToleranceKm` is returned with how = 'nearest'.
 */
export function findAdm1(units: AdmUnit[], lon: number, lat: number, snapToleranceKm: number): AdmMatch | null {
  for (const u of units) if (inBBox(lon, lat, u.bbox) && pointInRings(lon, lat, u.rings)) return { unit: u, how: 'inside', distanceKm: 0 };
  let best: AdmMatch | null = null;
  for (const u of units) {
    if (bboxDistanceKm(lon, lat, u.bbox) > snapToleranceKm) continue;
    const d = distanceToRingsKm(lon, lat, u.rings);
    if (d <= snapToleranceKm && (!best || d < best.distanceKm)) best = { unit: u, how: 'nearest', distanceKm: d };
  }
  return best;
}

/** True when the point is inside the country outline or within the snap tolerance of it. */
export function inCountry(geo: NatureCountryGeo, lon: number, lat: number, toleranceKm: number): boolean {
  const u = geo.adm0.unit;
  if (inBBox(lon, lat, u.bbox) && pointInRings(lon, lat, u.rings)) return true;
  return bboxDistanceKm(lon, lat, u.bbox) <= toleranceKm && distanceToRingsKm(lon, lat, u.rings) <= toleranceKm;
}

export interface WaterStressResult {
  level: 'province' | 'country' | 'none';
  row?: WaterStressRow;
  /** Aqueduct category: 0 Low … 4 Extremely High; -1 Arid and low water use; -9999 no data. */
  cat?: number;
  waterScarce: boolean | null;
}

/** C3.0 "water-scarce area" flag from an Aqueduct category; null when the category carries no stress value. */
export function isWaterScarce(aq: Pick<AqueductData, 'waterScarceCategories'>, cat: number | undefined): boolean | null {
  if (cat === undefined || cat < 0) return null;
  return aq.waterScarceCategories.includes(cat);
}

/** Province row by ISO 3166-2 code, falling back to the country row. */
export function waterStress(aq: AqueductData, country: string, adm1Iso?: string): WaterStressResult {
  const c = aq.countries[country];
  if (!c) return { level: 'none', waterScarce: null };
  const p = adm1Iso ? c.provinces.find((x) => x.iso === adm1Iso) : undefined;
  if (p && p.cat >= -1) return { level: 'province', row: p, cat: p.cat, waterScarce: isWaterScarce(aq, p.cat) };
  if (c.country.cat >= -1) return { level: 'country', row: c.country, cat: c.country.cat, waterScarce: isWaterScarce(aq, c.country.cat) };
  return { level: 'none', waterScarce: null };
}

export interface SiteInput { id: string; name: string; country: string; lat?: number; lon?: number; adm1Iso?: string; areaHa?: number; isic?: string }

export interface LocateResult {
  siteId: string;
  /** 'coords' when lat/lon were given; 'province' when only a province was chosen; 'none' when neither. */
  basis: 'coords' | 'province' | 'none';
  /** False when coordinates fall outside the selected country's outline (beyond the snap tolerance). */
  inCountry: boolean | null;
  adm1: { iso: string; name: string; how: 'inside' | 'nearest' | 'selected'; distanceKm: number } | null;
  /** Selected province differs from the one found from coordinates. */
  adm1Mismatch: boolean;
  /**
   * One entry per protected-area dataset of the country. `coverage` is 'gap' when the site's province is not
   * covered by the dataset (hits then come only from neighbouring covered units and no nearest area is given),
   * 'unknown' when the dataset has gaps and the province could not be determined.
   */
  protectedScreened: { datasetId: string; hits: ProtectedHit[]; nearest: { name: string; distanceKm: number } | null; coverage: 'full' | 'gap' | 'unknown'; gap?: CoverageGap }[];
  water: WaterStressResult;
}

const validCoord = (lat?: number, lon?: number) => typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/** Locate one site against the bundled geometry of its country (geo may be null when the country has no file). */
export function locateSite(site: SiteInput, geo: NatureCountryGeo | null, aq: AqueductData): LocateResult {
  const coords = validCoord(site.lat, site.lon);
  const res: LocateResult = { siteId: site.id, basis: coords ? 'coords' : site.adm1Iso ? 'province' : 'none', inCountry: null, adm1: null, adm1Mismatch: false, protectedScreened: [], water: { level: 'none', waterScarce: null } };
  const provName = (iso: string) => geo?.adm1?.units.find((u) => u.iso === iso)?.name ?? aq.countries[site.country]?.provinces.find((p) => p.iso === iso)?.name ?? iso;
  if (coords && geo) {
    const lon = site.lon!, lat = site.lat!;
    const tol = geo.snapToleranceKm;
    res.inCountry = inCountry(geo, lon, lat, tol);
    const m = geo.adm1 ? findAdm1(geo.adm1.units, lon, lat, tol) : null;
    if (m) res.adm1 = { iso: m.unit.iso, name: m.unit.name, how: m.how, distanceKm: m.distanceKm };
    if (site.adm1Iso && m && m.unit.iso !== site.adm1Iso) res.adm1Mismatch = true;
    if (!m && site.adm1Iso) res.adm1 = { iso: site.adm1Iso, name: provName(site.adm1Iso), how: 'selected', distanceKm: 0 };
    for (const ds of geo.protected) {
      const cov = coverageOf(ds, res.adm1?.iso);
      const hits = screenProtected(ds, lon, lat);
      const nr = hits.length || cov.status === 'gap' ? null : nearestProtected(ds, lon, lat);
      res.protectedScreened.push({ datasetId: ds.id, hits, nearest: nr ? { name: nr.area.name, distanceKm: nr.distanceKm } : null, coverage: cov.status, ...(cov.gap ? { gap: cov.gap } : {}) });
    }
  } else if (site.adm1Iso) {
    res.adm1 = { iso: site.adm1Iso, name: provName(site.adm1Iso), how: 'selected', distanceKm: 0 };
  }
  res.water = waterStress(aq, site.country, res.adm1?.iso);
  return res;
}
