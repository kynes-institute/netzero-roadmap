/**
 * Nature (TNFD LEAP) track: sites, Locate results and the activity dependency/impact check.
 * Boundary and protected-area files are lazy-loaded from the same origin (Vite chunks); nothing is
 * fetched from other origins and no site information leaves the browser.
 */
import {
  locateSite, diagnoseEncore, parseCsv, readXlsx, filterByIsic, ratingOrder, parseIsicCode, isicLookup, guidanceFor, bboxDistanceKm, bboxOf, EARTH_RADIUS_KM,
  computeCoreMetrics, evaluatePriorities, checklistKind, checkEntry, summariseRegister, groupEntries, buildDisclosureDrafts, disclosureStatus,
  coreDefs, NATURE_SCHEMA, WATER_SOURCES, QUALITATIVE, HORIZONS, VALUE_CHAIN, tnfdFacts, toCsv, plainNumber, decodeProtectedDataset,
} from '../src/core/index.ts';
import type {
  NatureCountryGeo, ProtectedDataset, AqueductData, LocateResult, EncoreRecord, IsicData, SectorGuidance, Ring,
  MetricEntry, MetricRow, MetricSite, MetricsData, GhgInput, WaterSource, RegisterEntry, RoCategory, RoType, SiteEncoreRating, SitePriorities, NatureSpec, DisclosureDraft, Facts,
} from '../src/core/index.ts';
import frameworkJson from '../data/nature/tnfd-framework.json' with { type: 'json' };
import metricsJson from '../data/nature/tnfd-core-metrics.json' with { type: 'json' };
import sampleJson from '../design/sample-nature.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };
import { downloadText, downloadWorkbook, type Sheet } from './export.ts';
import aqJson from '../data/nature/aqueduct-bws.json' with { type: 'json' };
import isicJson from '../data/nature/isic.json' with { type: 'json' };
import servicesJson from '../data/nature/checklist-encore-services.json' with { type: 'json' };
import pressuresJson from '../data/nature/checklist-tnfd-pressures.json' with { type: 'json' };
import guidanceJson from '../data/nature/tnfd-sector-guidance.json' with { type: 'json' };
import externalJson from '../data/nature/external-checks.json' with { type: 'json' };
import manifestJson from '../data/nature/manifest.json' with { type: 'json' };
import { esc } from './charts.ts';
import { NDICT, type NDict } from './i18n.nature.ts';
import type { Lang } from './i18n.ts';

const AQ = aqJson as unknown as AqueductData;
const ISIC = isicJson as unknown as IsicData;
const GUIDE = (guidanceJson as any).guidance as (SectorGuidance & { titleKo: string })[];
const EXT = externalJson as any;
const MANIFEST = manifestJson as any;
const NAT_COUNTRIES = ['KR', 'JP', 'CN', 'UK', 'US'] as const;
const COUNTRY_NAMES: Record<string, Record<Lang, string>> = {
  KR: { ko: '대한민국', en: 'Republic of Korea', ja: '大韓民国', zh: '韩国' }, JP: { ko: '일본', en: 'Japan', ja: '日本', zh: '日本' },
  CN: { ko: '중국', en: 'China', ja: '中国', zh: '中国' }, UK: { ko: '영국', en: 'United Kingdom', ja: '英国', zh: '英国' }, US: { ko: '미국', en: 'United States', ja: '米国', zh: '美国' },
};

const GEO_LOAD: Record<string, () => Promise<{ default: unknown }>> = {
  KR: () => import('../data/nature/geo/kr.json'), JP: () => import('../data/nature/geo/jp.json'), CN: () => import('../data/nature/geo/cn.json'),
  UK: () => import('../data/nature/geo/uk.json'), US: () => import('../data/nature/geo/us.json'),
};
const PROT_LOAD: Record<string, () => Promise<{ default: unknown }>> = {
  'kr-knps': () => import('../data/nature/protected/kr-knps.json'), 'gb-ne': () => import('../data/nature/protected/gb-ne.json'),
  'us-padus': () => import('../data/nature/protected/us-padus.json'), 'jp-a10': () => import('../data/nature/protected/jp-a10.json'),
};

const FW = frameworkJson as any;
const METRICS = metricsJson as unknown as MetricsData & { source: { title: string; url: string; version: string; licence: string; attribution: string }; waterSources: { items: { id: WaterSource; name: string; nameEn: string }[] } };
const CATS = FW.categories as (RoCategory & { name: string; nameEn: string; text: string; textKo: string; ref: string })[];
const SAMPLE = sampleJson as any;

export interface NSite {
  id: string; name: string; country: string; lat?: number; lon?: number; adm1Iso?: string; areaHa?: number; isic?: string; isicDetail?: string;
  /** Water withdrawal and discharge in m³ for the reporting year, and the main water source (C3.0, C2.1). */
  withdrawalM3?: number; dischargeM3?: number; waterSource?: WaterSource;
}
interface EncoreFile { name: string; kind: string; layout: string; records: EncoreRecord[] }
export interface NState {
  v: 1; step: number; sites: NSite[]; checklist: Record<string, Record<string, 'yes' | 'no'>>; encore: EncoreFile[];
  company: { name: string; year?: number }; isSample?: boolean;
  /** TNFD core metric entries by metric id. */
  entries: Record<string, MetricEntry>;
  horizons: { short?: string; medium?: string; long?: string };
  register: RegisterEntry[];
  /** User-edited disclosure wording by disclosure id. */
  disclosures: Record<string, string>;
  reportMode?: 'nature' | 'integrated';
}

const KEY = 'kynes-nature-v1';
const blank = (): NState => ({ v: 1, step: 1, sites: [], checklist: {}, encore: [], company: { name: '' }, entries: {}, horizons: {}, register: [], disclosures: {} });
function loadState(): NState {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1 && Array.isArray(s.sites)) return { ...blank(), ...s }; } catch { /* ignore */ }
  return blank();
}
let N: NState = loadState();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(N)); } catch { localStorage.setItem(KEY, JSON.stringify({ ...N, encore: [] })); } };
export const natureState = () => N;
export function resetNature() { N = blank(); save(); }
/** Entry from the start screen: load the example company or open the saved work at step 1 or later. */
export function natureStart(mode: 'sample' | 'open', lang: Lang) {
  L = lang; D = NDICT[lang];
  if (mode === 'sample') N = sampleNature(); else N.step = Math.max(1, N.step || 1);
  save();
}

/** Example company (fictional inputs, labelled as an example). */
function sampleNature(): NState {
  const en = !isKo();
  const t = (o: any, k: string) => (en ? o[`${k}En`] ?? o[k] : o[k]);
  return {
    ...blank(), isSample: true, step: 2,
    company: { name: t(SAMPLE.company, 'name'), year: SAMPLE.company.year },
    sites: SAMPLE.sites.map((s: any) => ({ id: s.id, name: t(s, 'name'), country: s.country, lat: s.lat, lon: s.lon, areaHa: s.areaHa, isic: s.isic, isicDetail: s.isicDetail, withdrawalM3: s.withdrawalM3, dischargeM3: s.dischargeM3, waterSource: s.waterSource })),
    checklist: structuredClone(SAMPLE.checklist),
    entries: Object.fromEntries(Object.entries(SAMPLE.entries).map(([k, e]: [string, any]) => [k, { v: e.v, na: e.na, reason: e.reason ? t(e, 'reason') : undefined }])),
    horizons: { short: t(SAMPLE.horizons, 'short'), medium: t(SAMPLE.horizons, 'medium'), long: t(SAMPLE.horizons, 'long') },
    register: SAMPLE.register.map((r: any) => ({ id: r.id, type: r.type, category: r.category, likelihood: r.likelihood, magnitude: r.magnitude, horizon: r.horizon, valueChain: r.valueChain, siteIds: [...r.siteIds], description: t(r, 'description'), response: t(r, 'response') })),
  };
}

// ---------- bridge to the net-zero pathway workspace (set by main.ts) ----------
export interface ClimateBridge {
  /** Country of the net-zero workspace (from the browser language when that workspace is empty); default for new sites. */
  country(): string;
  /** GHG results for the GHG row of the core metrics; null when the climate workspace has no emissions. */
  ghg(): GhgInput | null;
  /** Climate report body (HTML) for the combined report. */
  reportBody(): string;
  /** Climate summary rows for the XLSX of the combined report. */
  summaryRows(): (string | number | null)[][];
  /** Reproducibility code element (covers climate and nature inputs). */
  fpTag(): string;
  fingerprint(): Promise<string>;
  savePackage(): Promise<void>;
  checkPackage(): void;
  verifyPanel(): string;
}
let bridge: ClimateBridge | null = null;
export function setClimateBridge(b: ClimateBridge) { bridge = b; }

let rerender: () => void = () => {};
export function onNatureUpdate(fn: () => void) { rerender = fn; }

// ---------- lazy data ----------
const geoCache = new Map<string, NatureCountryGeo | 'loading' | 'error'>();
function geoFor(cc: string): NatureCountryGeo | 'loading' | 'error' {
  const c = geoCache.get(cc);
  if (c) return c;
  geoCache.set(cc, 'loading');
  const files = (MANIFEST.countries[cc]?.protected ?? []) as string[];
  Promise.all([GEO_LOAD[cc](), ...files.map((f) => PROT_LOAD[f.replace(/^protected\/|\.json$/g, '')]())])
    .then(([g, ...ps]) => { geoCache.set(cc, { ...(g.default as any), protected: ps.map((p) => decodeProtectedDataset(p.default as ProtectedDataset)) }); rerender(); })
    .catch(() => { geoCache.set(cc, 'error'); rerender(); });
  return 'loading';
}

const gapName = (g: { name: string; nameKo?: string }) => (isKo() ? g.nameKo ?? g.name : g.name);
const geoOf = (cc: string) => { const g = geoCache.get(cc); return typeof g === 'object' ? g : null; };

// ---------- helpers ----------
let D: NDict = NDICT.ko; let L: Lang = 'ko';
const isKo = () => L === 'ko';
/** Number format per interface language. */
const LOCALE: Record<Lang, string> = { ko: 'ko-KR', en: 'en-GB', ja: 'ja-JP', zh: 'zh-CN' };
const num = (v: number, d = 1) => v.toLocaleString(LOCALE[L], { maximumFractionDigits: d, minimumFractionDigits: d });
const cname = (cc: string) => COUNTRY_NAMES[cc][L];
/**
 * Bundled data labels exist in Korean and English only. Japanese and Chinese screens show the English label,
 * marked lang="en" so that screen readers switch voice.
 */
const xe = (s: string) => (L === 'ja' || L === 'zh' ? `<span lang="en">${esc(s)}</span>` : esc(s));
const provName = (cc: string, iso?: string) => {
  if (!iso) return '';
  const p = AQ.countries[cc]?.provinces.find((x) => x.iso === iso);
  if (p) return (isKo() && p.nameKo) || p.nameDisplay || p.name;
  const u = AQ.countries[cc]?.unmatchedAdm1.find((x) => x.iso === iso);
  return u?.name ?? iso;
};
const validLat = (v?: number) => v === undefined || (Number.isFinite(v) && Math.abs(v) <= 90);
const validLon = (v?: number) => v === undefined || (Number.isFinite(v) && Math.abs(v) <= 180);
const siteCode = (s: NSite) => s.isicDetail || s.isic || '';

// ---------- views ----------
function head(): string {
  return `<div class="step-head"><div class="step-meta"><span class="step-count">${D.stepCount(N.step, D.steps.length - 1)}</span>${N.isSample ? `<span class="badge badge--sample">${esc(D.co.sampleBadge(N.company.name))}</span>` : ''}</div><h1 class="step-title">${D.steps[N.step]}</h1><p class="step-desc">${D.stepDesc[N.step]}</p></div>`;
}

function provinceOptions(s: NSite): string {
  const c = AQ.countries[s.country];
  const list = [...(c?.provinces ?? []).filter((p) => p.iso).map((p) => ({ iso: p.iso!, name: (isKo() && p.nameKo) || p.nameDisplay || p.name })), ...(c?.unmatchedAdm1 ?? []).map((u) => ({ iso: u.iso, name: u.name }))]
    .sort((a, b) => a.name.localeCompare(b.name, isKo() ? 'ko' : 'en'));
  return `<option value="">${D.sites.provinceNone}</option>` + list.map((p) => `<option value="${esc(p.iso)}" ${s.adm1Iso === p.iso ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
}
function isicOptions(s: NSite): string {
  return `<option value="">${D.sites.isicNone}</option>` + ISIC.sections.map((sec) => `<optgroup label="${esc(sec.code)} ${esc(isKo() ? sec.nameKo : sec.name)}">${ISIC.divisions.filter((d) => d.section === sec.code).map((d) => `<option value="${d.code}" ${s.isic === d.code ? 'selected' : ''}>${d.code} ${esc(isKo() ? d.nameKo : d.name)}</option>`).join('')}</optgroup>`).join('');
}

function viewSites(): string {
  const rows = N.sites.map((s, i) => {
    const id = (k: string) => `ns-${i}-${k}`;
    const bad = !validLat(s.lat) || !validLon(s.lon);
    return `<fieldset class="card nsite" data-site="${i}"><legend>${esc(s.name || D.sites.siteLabel(i + 1))}</legend>
      <div class="form">
        <label for="${id('name')}">${D.sites.name}<input id="${id('name')}" type="text" data-nsite="${i}" data-k="name" value="${esc(s.name)}"></label>
        <label for="${id('country')}">${D.sites.country}<select id="${id('country')}" data-nsite="${i}" data-k="country">${NAT_COUNTRIES.map((c) => `<option value="${c}" ${s.country === c ? 'selected' : ''}>${esc(cname(c))}</option>`).join('')}</select></label>
        <label for="${id('lat')}">${D.sites.lat}<input id="${id('lat')}" type="number" step="any" min="-90" max="90" data-nsite="${i}" data-k="lat" value="${s.lat ?? ''}" aria-describedby="${id('ch')}"></label>
        <label for="${id('lon')}">${D.sites.lon}<input id="${id('lon')}" type="number" step="any" min="-180" max="180" data-nsite="${i}" data-k="lon" value="${s.lon ?? ''}" aria-describedby="${id('ch')}"></label>
        <label for="${id('prov')}">${D.sites.province}<select id="${id('prov')}" data-nsite="${i}" data-k="adm1Iso">${provinceOptions(s)}</select></label>
        <label for="${id('area')}">${D.sites.area}<input id="${id('area')}" type="number" step="any" min="0" data-nsite="${i}" data-k="areaHa" value="${s.areaHa ?? ''}"></label>
        <label for="${id('isic')}">${D.sites.isic}<select id="${id('isic')}" data-nsite="${i}" data-k="isic">${isicOptions(s)}</select></label>
        <label for="${id('isicd')}">${D.sites.isicDetail}<input id="${id('isicd')}" type="text" inputmode="numeric" pattern="[0-9.]*" data-nsite="${i}" data-k="isicDetail" value="${esc(s.isicDetail ?? '')}" aria-describedby="${id('ih')}"><span class="cell-help" id="${id('ih')}">${D.sites.isicDetailHelp}</span></label>
      </div>
      <p class="src" id="${id('ch')}">${D.sites.coordHelp}</p>${bad ? `<p class="warn" role="alert">${D.sites.badCoord}</p>` : ''}
      <div class="nsite__actions"><button class="icon-btn" data-nact="del-site" data-i="${i}">${D.sites.del}</button></div></fieldset>`;
  }).join('');
  const co = `<section class="card nsec" id="nature-company"><h2>${D.co.h}</h2><div class="form">
      <label for="nco-name">${D.co.name}<input id="nco-name" type="text" data-nco="name" value="${esc(N.company.name)}"></label>
      <label for="nco-year">${D.co.year}<input id="nco-year" type="number" min="2000" max="2100" step="1" data-nco="year" value="${N.company.year ?? ''}"></label></div>
      <div class="actions"><button class="btn" data-nact="sample">${D.co.sample}</button>${N.sites.length || N.register.length ? `<button class="btn btn--quiet" data-nact="clear">${D.co.clear}</button>` : ''}</div>${N.isSample ? `<p class="hint">${D.co.sampleNote}</p>` : ''}</section>`;
  return `${head()}<div class="notice">${D.intro} ${D.roundNote}</div>${co}
    <section class="nsites"><h2>${D.sites.h}</h2>${rows || `<p class="empty">${D.sites.empty}</p>`}
    <button class="btn" data-nact="add-site">${D.sites.add}</button></section>`;
}

function locateRows(): { site: NSite; res: LocateResult | null; geo: NatureCountryGeo | 'loading' | 'error' }[] {
  return N.sites.map((s) => {
    const geo = geoFor(s.country);
    const ok = typeof geo === 'object';
    const site = { ...s, lat: validLat(s.lat) ? s.lat : undefined, lon: validLon(s.lon) ? s.lon : undefined };
    return { site: s, res: ok ? locateSite(site, geo, AQ) : null, geo };
  });
}

const dsTitle = (ds: { title: string; titleEn?: string }) => (isKo() ? ds.title : ds.titleEn ?? ds.title);
const paName = (h: { name: string; nameEn?: string }) => (isKo() ? h.name : h.nameEn ?? h.name);

function paCell(r: LocateResult, geo: NatureCountryGeo): string {
  if (!geo.protected.length) return `<span class="na">${D.loc.paNotScreened}</span>`;
  if (r.basis !== 'coords') return `<span class="na">${D.loc.paNoCoords}</span>`;
  return r.protectedScreened.map((p) => {
    const ds = geo.protected.find((d) => d.id === p.datasetId)!;
    const gaps = (ds.coverageGaps ?? []).map(gapName).join(', ');
    const covNote = p.coverage === 'gap' ? `<div class="na" data-cov="gap">${esc(D.loc.paGap(gapName(p.gap!)))}</div>` : p.coverage === 'unknown' ? `<div class="cell-help" data-cov="unknown">${esc(D.loc.paGapUnknown(gaps))}</div>` : '';
    return covNote + paHits(p, ds);
  }).join('');
}
function paHits(p: LocateResult['protectedScreened'][number], ds: ProtectedDataset): string {
  if (!p.hits.length && p.coverage === 'gap') return '';
  if (!p.hits.length) {
    const nr = p.nearest ? ds.areas.find((a) => a.name === p.nearest!.name) : undefined;
    return `<div>${D.loc.paNone}${p.nearest && nr ? `<div class="cell-help">${esc(D.loc.paNearest(paName(nr), num(p.nearest.distanceKm)))}</div>` : ''}</div>`;
  }
  const desig = (h: LocateResult['protectedScreened'][number]['hits'][number]) => (h.designationEn ? `<span class="cell-help"> · ${esc(isKo() ? h.designation : h.designationEn)}</span>` : '');
  return `<ul class="plain">${p.hits.map((h) => `<li data-pa="${esc(h.id)}" data-prox="${h.proximity}"><span class="st st--${h.proximity === 'inside' ? 'bad' : 'partial'}">${D.loc.prox[h.proximity]}</span> ${esc(paName(h))}${desig(h)}${h.proximity !== 'inside' ? ` · ${num(h.distanceKm)} km` : ''}</li>`).join('')}</ul>`;
}

function waterCell(r: LocateResult): string {
  const w = r.water;
  if (w.level === 'none' || w.cat === undefined || w.cat < 0) return `<span class="na">${D.loc.waterNone}</span>`;
  const scarce = w.waterScarce ? `<span class="st st--bad">${D.loc.scarce}</span>` : `<span class="st st--verified">${D.loc.notScarce}</span>`;
  return `<div data-water-cat="${w.cat}">${D.loc.waterCat[w.cat]}</div><div class="cell-help">${D.loc.waterLevel[w.level]} · ${D.loc.score} ${num(w.row!.score, 2)} (${esc(w.row!.gid)})</div><div>${scarce}</div>`;
}

function adm1Cell(r: LocateResult, s: NSite, geo: NatureCountryGeo): string {
  const parts: string[] = [];
  if (r.adm1) {
    const how = r.adm1.how === 'nearest' ? D.loc.adm1How.nearest(num(r.adm1.distanceKm)) : D.loc.adm1How[r.adm1.how];
    parts.push(`<div data-adm1="${esc(r.adm1.iso)}">${esc(provName(s.country, r.adm1.iso) || r.adm1.name)} <span class="cell-help">(${esc(r.adm1.iso)})</span></div><div class="cell-help">${esc(how)}</div>`);
  } else parts.push(`<span class="na">${D.loc.adm1None}</span>`);
  if (r.basis === 'coords' && !geo.adm1) parts.push(`<div class="cell-help">${D.loc.adm1NoGeom}</div>`);
  if (r.adm1Mismatch) parts.push(`<div class="warn">${esc(D.loc.mismatch(provName(s.country, s.adm1Iso), provName(s.country, r.adm1?.iso)))}</div>`);
  if (r.inCountry === false) parts.push(`<div class="warn" role="alert">${D.loc.outside}</div>`);
  return parts.join('');
}

function coverageCell(geo: NatureCountryGeo): string {
  const pa = geo.protected.length ? geo.protected.map((d) => `<div>${esc(D.loc.cov.screened(dsTitle(d)))}</div>${d.coverageGaps?.length ? `<div class="cell-help">${esc(D.loc.cov.gaps(d.coverageGaps.map(gapName).join(', ')))}</div>` : ''}`).join('') : `<div>${D.loc.cov.notScreened}</div>`;
  const adm = geo.adm1 ? 'geoBoundaries ADM0/ADM1' : 'geoBoundaries ADM0';
  return `${pa}<div class="cell-help">${esc(D.loc.cov.adm(adm))} · ${D.loc.cov.water}</div>`;
}

// ---------- SVG map ----------
const MAP_HALF_KM = 8;
function ringPath(r: Ring, lon0: number, lat0: number): string {
  const kx = EARTH_RADIUS_KM * (Math.PI / 180) * Math.cos((lat0 * Math.PI) / 180), ky = EARTH_RADIUS_KM * (Math.PI / 180);
  let d = '';
  for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${((r[i] - lon0) * kx).toFixed(3)} ${((lat0 - r[i + 1]) * ky).toFixed(3)}`;
  return d + 'Z';
}
function siteMap(s: NSite, r: LocateResult, geo: NatureCountryGeo, idx: number): string {
  if (r.basis !== 'coords') return `<p class="src">${D.loc.mapNoCoords}</p>`;
  const lon0 = s.lon!, lat0 = s.lat!, W = MAP_HALF_KM; const reach = W * 1.5;
  const units = geo.adm1 ? geo.adm1.units : [geo.adm0.unit];
  const adm = units.filter((u) => bboxDistanceKm(lon0, lat0, u.bbox) <= reach).map((u) => `<path d="${u.rings.map((rg) => ringPath(rg, lon0, lat0)).join('')}" class="m-adm"/>`).join('');
  const near = (rg: Ring) => bboxDistanceKm(lon0, lat0, bboxOf([rg])) <= reach;
  const pas = geo.protected.flatMap((ds) => ds.areas).filter((a) => bboxDistanceKm(lon0, lat0, a.bbox) <= reach).map((a) => {
    const rings = a.rings.length > 1 ? a.rings.filter(near) : a.rings;
    return rings.length ? `<path d="${rings.map((rg) => ringPath(rg, lon0, lat0)).join('')}" class="m-pa"><title>${esc(paName(a))}</title></path>` : '';
  }).join('');
  const name = s.name || D.sites.siteLabel(idx + 1); const tid = `nmap-t-${idx}`;
  return `<figure class="nmap"><svg viewBox="${-W} ${-W} ${2 * W} ${2 * W}" role="img" aria-labelledby="${tid}" class="nmap__svg" data-map="${idx}">
    <title id="${tid}">${esc(D.loc.mapAria(name, 2 * W))}</title>
    <rect x="${-W}" y="${-W}" width="${2 * W}" height="${2 * W}" class="m-bg"/>${pas}${adm}
    <circle r="5" class="m-ring"/><circle r="1" class="m-ring"/><circle r="0.28" class="m-site"/>
    <g class="m-scale"><line x1="${-W + 0.6}" y1="${W - 0.8}" x2="${-W + 5.6}" y2="${W - 0.8}"/><text x="${-W + 0.6}" y="${W - 1.3}">${D.loc.scale(5)}</text></g></svg>
    <figcaption class="src"><span class="lgd lgd--site">${D.loc.legend.site}</span> <span class="lgd lgd--pa">${D.loc.legend.pa}</span> <span class="lgd lgd--adm">${D.loc.legend.adm}</span> <span class="lgd lgd--ring">${D.loc.legend.ring}</span></figcaption></figure>`;
}

function externalLinks(countries: string[]): string {
  const item = (x: any) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a> — ${isKo() ? esc(x.why) : xe(x.whyEn)} <span class="src">(${esc(x.terms)})</span></li>`;
  const local = countries.flatMap((c) => EXT.byCountry[c] ?? []);
  return `<section class="card nsec" id="external-checks"><h2>${D.loc.externalH}</h2><p class="hint">${D.loc.externalNote}</p><ul>${[...EXT.global, ...local].map(item).join('')}</ul></section>`;
}

function viewLocate(): string {
  if (!N.sites.length) return `${head()}<p class="empty">${D.sites.empty}</p>`;
  const rows = locateRows();
  const body = rows.map(({ site: s, res: r, geo }, i) => {
    const name = esc(s.name || D.sites.siteLabel(i + 1));
    if (geo === 'loading') return `<tr><th scope="row">${name}</th><td colspan="5" class="na">${D.loc.loading}</td></tr>`;
    if (geo === 'error' || !r) return `<tr><th scope="row">${name}</th><td colspan="5" class="warn">${D.loc.loadFail}</td></tr>`;
    return `<tr data-site-row="${i}"><th scope="row">${name}<div class="cell-help">${esc(cname(s.country))}</div></th><td>${D.loc.basis[r.basis]}${r.basis === 'coords' ? `<div class="cell-help tab">${s.lat}, ${s.lon}</div>` : ''}</td><td>${adm1Cell(r, s, geo)}</td><td data-col="pa">${paCell(r, geo)}</td><td data-col="water">${waterCell(r)}</td><td>${coverageCell(geo)}</td></tr>`;
  }).join('');
  const maps = rows.map(({ site: s, res: r, geo }, i) => (typeof geo === 'object' && r ? `<section class="card nsec"><h3>${esc(D.loc.mapH(s.name || D.sites.siteLabel(i + 1)))}</h3>${siteMap(s, r, geo, i)}</section>` : '')).join('');
  const countries = [...new Set(N.sites.map((s) => s.country))];
  const unmatched = countries.flatMap((c) => AQ.countries[c].unmatchedAdm1.map((u) => `${cname(c)}: ${u.name} (${u.iso})`));
  const excluded = countries.flatMap((c) => (MANIFEST.countries[c].excluded ?? []).map((e: any) => `${cname(c)} ${e.level}: ${e.source} — ${e.licence}`));
  const disclaimers = countries.flatMap((c) => { const g = geoCache.get(c); return typeof g === 'object' ? g.protected.map((d) => `<li>${esc(dsTitle(d))}: ${isKo() ? esc(d.disclaimer ?? '') : xe(d.disclaimerEn ?? '')} ${isKo() ? esc(d.coverage) : xe(d.coverageEn ?? d.coverage)}<div class="src">${esc(d.provenance.attribution)}</div></li>`) : []; });
  return `${head()}
    <section class="card nsec"><h2>${D.loc.h}</h2><div class="table-wrap"><table class="table" id="locate-table"><thead><tr><th scope="col">${D.loc.th.site}</th><th scope="col">${D.loc.th.basis}</th><th scope="col">${D.loc.th.adm1}</th><th scope="col">${D.loc.th.pa}</th><th scope="col">${D.loc.th.water}</th><th scope="col">${D.loc.th.cov}</th></tr></thead><tbody>${body}</tbody></table></div>
    <p class="src">${D.loc.bands}</p>
    <details class="criteria"><summary>${D.loc.scarceRule}</summary><p class="small">${isKo() ? esc(AQ.waterScarceRule.text) : xe(AQ.waterScarceRule.textEn)}</p><ul class="small">${AQ.waterScarceRule.refs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>
    <p class="src">${esc(AQ.provenance.attribution.split('. Kuzma')[0])}.</p></section>
    <div class="nmaps">${maps}</div>
    <section class="card nsec"><h2>${D.loc.disclaimerH}</h2><ul class="small">${disclaimers.join('')}</ul>
      ${unmatched.length ? `<h3>${D.loc.unmatchedH}</h3><p class="small">${D.loc.unmatchedNote}</p><ul class="small" id="unmatched-list">${unmatched.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${excluded.length ? `<h3>${D.loc.excludedH}</h3><ul class="small">${excluded.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>
    ${externalLinks(countries)}`;
}

// ---------- step 3: dependencies and impacts ----------
/** Checklists the user has opened; kept open across re-renders. */
const openChk = new Set<string>();
document.addEventListener('click', (e) => {
  const sum = (e.target as HTMLElement).closest('summary'); const d = sum?.parentElement;
  // The toggle event is queued and may fire after a re-render, so the new state is recorded on click.
  if (d instanceof HTMLDetailsElement && d.dataset.nchkSite) { if (d.open) openChk.delete(d.dataset.nchkSite); else openChk.add(d.dataset.nchkSite); }
}, true);
const relSelect = (siteId: string, key: string, label: string) => {
  const v = N.checklist[siteId]?.[key] ?? 'unknown'; const id = `chk-${siteId}-${key}`.replace(/[^\w-]/g, '_');
  return `<tr><th scope="row"><label for="${id}">${xe(label)}</label></th><td><select id="${id}" data-nchk="${esc(siteId)}" data-key="${esc(key)}">${Object.entries(D.chk.rel).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`;
};
function checklist(s: NSite): string {
  const sv = (servicesJson as any).groups.flatMap((g: any) => g.services.map((x: any) => ({ key: `svc:${x.id}`, label: isKo() ? x.name : x.nameEn })));
  const pr = (pressuresJson as any).drivers.flatMap((d: any) => d.categories.map((x: any) => ({ key: `prs:${x.id}`, label: `${isKo() ? d.name : d.nameEn} · ${isKo() ? x.name : x.nameEn}` })));
  const marks = N.checklist[s.id] ?? {}; const all = [...sv, ...pr].map((x) => marks[x.key]);
  const y = all.filter((v) => v === 'yes').length, n = all.filter((v) => v === 'no').length;
  return `<details class="criteria nchk" data-nchk-site="${esc(s.id)}" ${openChk.has(s.id) ? 'open' : ''}><summary>${D.chk.checklistH} — ${D.chk.summary(y, n, all.length - y - n)}</summary><p class="hint">${D.chk.checklistNote}</p>
    <div class="grid2"><div><h4>${D.chk.services}</h4><table class="table table--chk"><tbody>${sv.map((x: any) => relSelect(s.id, x.key, x.label)).join('')}</tbody></table><p class="src">${D.chk.servicesAttr}</p></div>
    <div><h4>${D.chk.pressures}</h4><table class="table table--chk"><tbody>${pr.map((x: any) => relSelect(s.id, x.key, x.label)).join('')}</tbody></table><p class="src">${D.chk.pressuresAttr}</p></div></div></details>`;
}
function encoreForSite(s: NSite): string {
  if (!N.encore.length) return '';
  const code = siteCode(s);
  const blocks = N.encore.map((f) => {
    const recs = filterByIsic(f.records, code).sort((a, b) => ratingOrder(a.rating) - ratingOrder(b.rating) || a.item.localeCompare(b.item));
    if (!recs.length) return `<p class="hint">${esc(f.name)}: ${D.chk.encoreNoMatch}</p>`;
    return `<h4>${esc(f.name)} — ${D.chk.encoreKind[f.kind] ?? f.kind}</h4><div class="table-wrap"><table class="table table--encore"><thead><tr><th scope="col">${D.chk.th.item}</th><th scope="col">${D.chk.th.rating}</th><th scope="col">${D.chk.th.code}</th></tr></thead><tbody>${recs.map((r) => `<tr><td>${esc(r.item)}</td><td><strong>${r.rating}</strong></td><td class="src">${esc(r.isic)}${r.activity ? ` ${esc(r.activity)}` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }).join('');
  return `<div class="encore-res" data-encore-site="${esc(s.id)}">${blocks}<p class="src">${D.chk.encoreAttr} <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></p></div>`;
}
function viewCheck(): string {
  const files = N.encore.map((f) => `<li>${esc(D.chk.encoreLoaded(f.name, D.chk.encoreKind[f.kind] ?? f.kind, f.records.length))}</li>`).join('');
  const encoreBox = `<section class="card nsec" id="encore-import"><h2>${D.chk.encoreH}</h2><p class="hint">${D.chk.encoreHelp}</p><p class="src">${D.chk.encoreCols}</p>
    <div class="actions"><button class="btn" data-nact="encore-load">${D.chk.encoreLoad}</button>${N.encore.length ? `<button class="btn btn--quiet" data-nact="encore-clear">${D.chk.encoreClear}</button>` : ''}</div>
    ${encoreMsg ? `<p class="warn" role="alert">${esc(encoreMsg)}</p>` : ''}${files ? `<ul class="small" id="encore-files">${files}</ul>` : ''}</section>`;
  const sites = N.sites.map((s, i) => {
    const code = siteCode(s); const look = code ? isicLookup(ISIC, code) : null;
    const g = (code ? guidanceFor(GUIDE, code) : []) as (SectorGuidance & { titleKo: string })[];
    const act = look ? `${esc(code)} · ${esc(isKo() ? look.division.nameKo : look.division.name)}` : `<span class="na">${D.chk.noIsic}</span>`;
    const guide = g.length ? `<ul>${g.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(isKo() ? x.titleKo : x.title)}</a> (${esc(x.version)})</li>`).join('')}</ul><p class="src">${D.chk.guidanceMapping}</p>` : `<p class="hint">${D.chk.guidanceNone}</p>`;
    return `<section class="card nsec" data-check-site="${i}"><h2>${esc(s.name || D.sites.siteLabel(i + 1))}</h2><p>${act}</p><h3>${D.chk.guidanceH}</h3>${guide}${code ? encoreForSite(s) : ''}${checklist(s)}</section>`;
  }).join('');
  return `${head()}${encoreBox}${sites || `<p class="empty">${D.sites.empty}</p>`}`;
}

// ---------- shared derivations for steps 4-8 ----------
const LEAP_URL = FW.provenance.leap.url as string;
const REC_URL = FW.provenance.recommendations.url as string;
const pageOf = (ref: string) => /p\. (\d+)/.exec(ref)?.[1];
const leapLink = (title: string, ref: string) => `<a href="${esc(LEAP_URL)}#page=${pageOf(ref) ?? 1}" target="_blank" rel="noopener noreferrer">${esc(title)}</a> <span class="src">(${esc(ref)})</span>`;
const sName = (s: NSite, i: number) => s.name || D.sites.siteLabel(i + 1);
const siteNameById = (id: string) => { const i = N.sites.findIndex((s) => s.id === id); return i < 0 ? id : sName(N.sites[i], i); };

const SVC = (servicesJson as any).groups.flatMap((g: any) => g.services.map((x: any) => ({ key: `svc:${x.id}`, name: x.name, nameEn: x.nameEn })));
const PRS = (pressuresJson as any).drivers.flatMap((d: any) => d.categories.map((x: any) => ({ key: `prs:${x.id}`, name: `${d.name} · ${x.name}`, nameEn: `${d.nameEn} · ${x.nameEn}` })));
const CHECK_KEYS: string[] = [...SVC, ...PRS].map((x: any) => x.key);
const checkLabel = (key: string) => { const x = [...SVC, ...PRS].find((y: any) => y.key === key); return x ? (isKo() ? x.name : x.nameEn) : key; };

/** ENCORE ratings of the loaded files matched to each site by ISIC code. */
function encoreBySite(): Record<string, SiteEncoreRating[]> {
  const out: Record<string, SiteEncoreRating[]> = {};
  for (const s of N.sites) {
    const code = siteCode(s); if (!code) continue;
    const rs = N.encore.flatMap((f) => filterByIsic(f.records, code).map((r) => ({ file: f.name, kind: (f.kind === 'dependency' || f.kind === 'pressure' ? f.kind : 'unknown') as SiteEncoreRating['kind'], item: r.item, rating: r.rating })));
    if (rs.length) out[s.id] = rs;
  }
  return out;
}
const priorities = (): SitePriorities[] => evaluatePriorities({ sites: N.sites, encoreBySite: encoreBySite(), checklist: N.checklist, checklistKeys: CHECK_KEYS });

/** Locate results by site id; null while the boundary file of the country is loading. */
function locateById(): Map<string, { res: LocateResult | null; geo: NatureCountryGeo | 'loading' | 'error' }> {
  return new Map(locateRows().map((r) => [r.site.id, { res: r.res, geo: r.geo }]));
}
const geoReady = () => N.sites.every((s) => typeof geoFor(s.country) === 'object');
/** Resolves when the boundary files of all site countries are loaded. */
export async function natureEnsureGeo(): Promise<void> {
  for (let i = 0; i < 100 && !N.sites.every((s) => { const g = geoFor(s.country); return g !== 'loading'; }); i++) await new Promise((r) => setTimeout(r, 50));
}

function metricSites(loc = locateById()): MetricSite[] {
  return N.sites.map((s) => { const l = loc.get(s.id); return { id: s.id, areaHa: s.areaHa, withdrawalM3: s.withdrawalM3, dischargeM3: s.dischargeM3, waterSource: s.waterSource, waterScarce: l?.res ? l.res.water.waterScarce : null }; });
}
/** Core metric rows; GHG comes from the climate workspace through the bridge. */
export function natureMetricRows(ghg: GhgInput | null = bridge?.ghg() ?? null): MetricRow[] {
  return computeCoreMetrics(METRICS, { sites: metricSites(), entries: N.entries, ghg });
}
const mdef = (id: string) => METRICS.metrics.find((m) => m.id === id)!;
const mName = (id: string) => (isKo() ? mdef(id).indicator : mdef(id).indicatorEn);
const mUnit = (id: string) => (isKo() ? mdef(id).unit : mdef(id).unitEn ?? mdef(id).unit);
const partLabel = (metricId: string, key: string) => D.mt.part[key] ?? (mdef(metricId).fields.find((f) => f.key === key) ? (isKo() ? mdef(metricId).fields.find((f) => f.key === key)!.name : mdef(metricId).fields.find((f) => f.key === key)!.nameEn) : key);
const nfmt = (v: number) => v.toLocaleString(LOCALE[L], { maximumFractionDigits: 3 });

/** Facts for the "TNFD core metrics" questionnaire sheet of the climate workbook. */
export function natureFacts(lang: Lang, ghg: GhgInput | null): Facts {
  L = lang; D = NDICT[lang];
  if (!N.sites.length && !Object.keys(N.entries).length) return tnfdFacts(computeCoreMetrics(METRICS, { sites: [], entries: {}, ghg }), partLabel, D.mt.status['not-applicable']);
  return tnfdFacts(natureMetricRows(ghg), partLabel, D.mt.status['not-applicable']);
}

const catName = (id: string) => { const c = CATS.find((x) => x.id === id); return c ? (isKo() ? c.name : c.nameEn) : id; };
const groupOf = (id: string) => CATS.find((x) => x.id === id)?.group;

function draftSites(loc = locateById(), pr = priorities()) {
  return N.sites.map((s, i) => {
    const l = loc.get(s.id)?.res; const p = pr.find((x) => x.siteId === s.id);
    const hits = l?.protectedScreened.flatMap((d) => d.hits) ?? [];
    const order = { inside: 0, within1km: 1, within5km: 2, beyond: 3 } as const;
    const best = hits.filter((h) => h.proximity !== 'beyond').sort((a, b) => order[a.proximity] - order[b.proximity] || a.distanceKm - b.distanceKm)[0];
    return {
      id: s.id, name: sName(s, i),
      protectedHit: best ? { name: isKo() ? best.name : best.nameEn ?? best.name, proximity: best.proximity as 'inside' | 'within1km' | 'within5km' } : null,
      protectedScreened: !!l && l.protectedScreened.some((d) => d.coverage !== 'gap'),
      waterScarce: l ? l.water.waterScarce : null,
      priorities: { dependency: p?.items.filter((x) => x.kind === 'dependency').length ?? 0, pressure: p?.items.filter((x) => x.kind === 'pressure').length ?? 0 },
    };
  });
}
function screeningData(): string[] {
  const ds = [...new Set(N.sites.flatMap((s) => { const g = geoCache.get(s.country); return typeof g === 'object' ? g.protected.map((d) => dsTitle(d)) : []; }))];
  return [...ds, 'WRI Aqueduct 4.0'];
}
function drafts(rows = natureMetricRows()): DisclosureDraft[] {
  return buildDisclosureDrafts({
    lang: L, company: N.company.name, year: N.company.year, sites: draftSites(), register: N.register, categories: CATS,
    categoryName: catName, horizons: N.horizons, metrics: rows, metricName: mName, encoreUsed: Object.keys(encoreBySite()).length > 0, screeningData: screeningData(),
  });
}
const discText = (d: DisclosureDraft) => { const u = N.disclosures[d.id]; return u !== undefined && u.trim() ? u : d.text; };

/** Nature inputs for the verification package; undefined without sites or while boundary files load. */
export function natureSpec(): NatureSpec | undefined {
  if (!N.sites.length || !geoReady()) return undefined;
  const loc = locateById();
  const countries = [...new Set(N.sites.map((s) => s.country))];
  const files = new Set(countries.flatMap((c) => [MANIFEST.countries[c].geo, ...(MANIFEST.countries[c].protected ?? [])]));
  const datasets = (MANIFEST.datasets as any[]).filter((d) => files.has(d.file) || d.id === 'aqueduct-bws').map((d) => ({ id: d.id as string, version: d.version as string }));
  return {
    schema: NATURE_SCHEMA, reportingYear: N.company.year, datasets, metricsVersion: METRICS.version, frameworkVersion: FW.version, metricDefs: coreDefs(METRICS.metrics),
    sites: N.sites.map((s) => {
      const r = loc.get(s.id)?.res;
      return {
        id: s.id, country: s.country, lat: validLat(s.lat) ? s.lat : undefined, lon: validLon(s.lon) ? s.lon : undefined, adm1Iso: s.adm1Iso, areaHa: s.areaHa, isic: siteCode(s) || undefined,
        withdrawalM3: s.withdrawalM3, dischargeM3: s.dischargeM3, waterSource: s.waterSource,
        locate: {
          adm1Iso: r?.adm1?.iso, waterLevel: r?.water.level ?? 'none', waterGid: r?.water.row?.gid, waterCat: r?.water.cat, waterScarce: r ? r.water.waterScarce : null,
          protected: (r?.protectedScreened ?? []).flatMap((d) => d.hits.map((h) => ({ datasetId: d.datasetId, id: h.id, proximity: h.proximity }))),
        },
      };
    }),
    entries: N.entries, checklist: N.checklist, encore: encoreBySite(), register: N.register,
  };
}
/** Note when a package's nature datasets differ from the bundled ones. */
export function natureDatasetNote(pkgDatasets: { id: string; version: string }[] | undefined, lang: Lang): string {
  if (!pkgDatasets?.length) return '';
  const cur = new Map((MANIFEST.datasets as any[]).map((d) => [d.id, d.version]));
  const diff = pkgDatasets.filter((d) => cur.get(d.id) !== d.version).map((d) => `${d.id} ${d.version} → ${cur.get(d.id) ?? '—'}`);
  if (!diff.length) return '';
  const lead = { ko: '자연 자료 버전이 다릅니다', en: 'Nature dataset versions differ', ja: '自然データのバージョンが異なります', zh: '自然数据版本不同' }[lang];
  return `${lead}${lang === 'ja' || lang === 'zh' ? '：' : ': '}${diff.join('; ')}`;
}

// ---------- step 4: Evaluate ----------
function viewEvaluate(): string {
  if (!N.sites.length) return `${head()}<p class="empty">${D.sites.empty}</p>`;
  const pr = priorities(); const ds = draftSites(); const refs = FW.evaluateRefs;
  const sections = N.sites.map((s, i) => {
    const p = pr[i]; const d = ds[i];
    const sens: string[] = [];
    if (d.protectedHit) sens.push(D.ev.sensPa(d.protectedHit.name, D.loc.prox[d.protectedHit.proximity]));
    else if (!d.protectedScreened) sens.push(D.ev.sensNotScreened);
    if (d.waterScarce) sens.push(D.ev.sensWater); else if (d.waterScarce === null) sens.push(D.ev.sensWaterNone);
    const leap = (k: string) => ((k === 'pressure' ? refs.pressure : refs.dependency) as any[]).map((r) => `<a href="${esc(LEAP_URL)}#page=${pageOf(r.ref)}" target="_blank" rel="noopener noreferrer" title="${esc(isKo() ? r.titleKo : r.title)}">${esc(r.id)}</a> (p. ${pageOf(r.ref)})`).join(' · ');
    const rows = p.items.map((x) => `<tr data-prio-kind="${x.kind}" data-prio-src="${x.source}"><td>${D.ev.kind[x.kind]}</td><td>${xe(x.source === 'user' ? checkLabel(x.item) : x.item)}</td><td>${x.source === 'encore' ? `<strong>${esc(D.ev.encore(x.rating!, x.file!))}</strong>` : D.ev.user}</td><td class="small">${leap(x.kind)}</td></tr>`).join('');
    const counts = p.encoreUsed ? D.ev.counts(p.counts.encoreBelow, p.counts.encoreRated, p.counts.userUnknown) : D.ev.countsNoEncore(p.counts.userUnknown);
    return `<section class="card nsec" data-eval-site="${i}"><h2>${esc(sName(s, i))}</h2>
      <p class="small"><strong>${D.ev.sens}:</strong> <span data-sens>${esc(sens.join(' · ') || D.ev.sensNone)}</span></p>
      ${rows ? `<div class="table-wrap"><table class="table"><thead><tr><th scope="col">${D.ev.th.kind}</th><th scope="col">${D.ev.th.item}</th><th scope="col">${D.ev.th.basis}</th><th scope="col">${D.ev.th.leap}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="hint">${D.ev.none}</p>`}
      <p class="src">${esc(counts)}</p>${p.encoreUsed ? `<p class="src">${D.chk.encoreAttr}</p>` : ''}</section>`;
  }).join('');
  const refList = (xs: any[]) => xs.map((r) => `<li>${leapLink(isKo() ? r.titleKo : r.title, r.ref)}</li>`).join('');
  return `${head()}<p class="notice">${D.ev.rule}</p>${sections}
    <section class="card nsec"><h2>${D.ev.refsH}</h2><p class="hint">${D.ev.refsNote}</p><ul>${refList(refs.pressure)}</ul>
    <blockquote class="quote" lang="en">${esc(refs.screening.text)} <span class="src">(${esc(refs.screening.ref)})</span></blockquote>${isKo() ? `<p class="small">${esc(refs.screening.textKo)}</p>` : ''}<p class="src">${D.ev.attr}</p></section>`;
}

// ---------- step 5: Assess ----------
const sel = (attrs: string, opts: [string, string][], v: string, label = '') => `<select ${attrs}${label ? ` aria-label="${esc(label)}"` : ''}>${opts.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
function catOptions(type: RoType, v: string): string {
  const groups = (FW.groups as any[]).filter((g) => g.type === type);
  return `<option value="">${D.as.catNone}</option>` + groups.map((g) => `<optgroup label="${esc(isKo() ? g.name : g.nameEn)}">${CATS.filter((c) => c.group === g.id).map((c) => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>${esc(isKo() ? c.name : c.nameEn)}</option>`).join('')}</optgroup>`).join('');
}
function viewAssess(): string {
  const ids = N.sites.map((s) => s.id);
  const h = N.horizons;
  const hz = (['short', 'medium', 'long'] as const).map((k) => `<label for="nhz-${k}">${D.as.horizon[k]}<input id="nhz-${k}" type="text" data-nhz="${k}" value="${esc(h[k] ?? '')}"></label>`).join('');
  let nr = 0, no = 0;
  const cards = N.register.map((e, i) => {
    const n = e.type === 'risk' ? ++nr : ++no;
    const id = (k: string) => `nro-${i}-${k}`; const t = D.as.f;
    const issues = checkEntry(e, CATS, ids);
    const sites = N.sites.map((s, j) => `<label class="check-inline"><input type="checkbox" data-nro="${i}" data-k="site" data-site-id="${esc(s.id)}" ${e.siteIds.includes(s.id) ? 'checked' : ''}> ${esc(sName(s, j))}</label>`).join('');
    return `<fieldset class="card nro" data-ro="${i}" data-ro-type="${e.type}"><legend>${esc(D.as.entry(n, D.as.type[e.type]))}${e.category ? ` · ${xe(catName(e.category))}` : ''}</legend>
      <div class="form">
        <label for="${id('type')}">${t.type}<select id="${id('type')}" data-nro="${i}" data-k="type">${(['risk', 'opportunity'] as const).map((x) => `<option value="${x}" ${x === e.type ? 'selected' : ''}>${D.as.type[x]}</option>`).join('')}</select></label>
        <label for="${id('cat')}">${t.category}<select id="${id('cat')}" data-nro="${i}" data-k="category">${catOptions(e.type, e.category)}</select></label>
        <label for="${id('li')}">${t.likelihood}${sel(`id="${id('li')}" data-nro="${i}" data-k="likelihood"`, QUALITATIVE.map((q) => [q, D.as.qual[q]]), e.likelihood)}</label>
        <label for="${id('mg')}">${t.magnitude}${sel(`id="${id('mg')}" data-nro="${i}" data-k="magnitude"`, QUALITATIVE.map((q) => [q, D.as.qual[q]]), e.magnitude)}</label>
        <label for="${id('hz')}">${t.horizon}${sel(`id="${id('hz')}" data-nro="${i}" data-k="horizon"`, HORIZONS.map((q) => [q, D.as.horizon[q]]), e.horizon)}</label>
        <label for="${id('vc')}">${t.valueChain}${sel(`id="${id('vc')}" data-nro="${i}" data-k="valueChain"`, VALUE_CHAIN.map((q) => [q, D.as.vc[q]]), e.valueChain)}</label>
      </div>
      <label class="wide" for="${id('desc')}">${t.description}<textarea id="${id('desc')}" rows="2" data-nro="${i}" data-k="description">${esc(e.description)}</textarea></label>
      <fieldset class="nro__sites"><legend>${t.sites}</legend>${sites || `<span class="na">${D.sites.empty}</span>`}</fieldset>
      <label class="wide" for="${id('resp')}">${t.response}<textarea id="${id('resp')}" rows="2" data-nro="${i}" data-k="response">${esc(e.response)}</textarea></label>
      ${issues.length ? `<p class="src" data-issues>${D.as.issuesH}: ${issues.map((x) => D.as.issues[x]).join(', ')}</p>` : ''}
      <div class="nsite__actions"><button class="icon-btn" data-nact="del-ro" data-i="${i}">${D.as.del}</button></div></fieldset>`;
  }).join('');
  const sum = summariseRegister(N.register, CATS, ids);
  const defs = (FW.groups as any[]).map((g) => `<h3>${isKo() ? esc(g.name) : xe(g.nameEn)} <span class="src">(${esc(g.ref)})</span></h3>${g.text ? `<p class="small" lang="en">${esc(g.text)}</p>${isKo() ? `<p class="small">${esc(g.textKo)}</p>` : ''}` : ''}
    <dl class="defs">${CATS.filter((c) => c.group === g.id).map((c) => `<dt>${isKo() ? esc(c.name) : xe(c.nameEn)} <span class="src">(${esc(c.ref)})</span></dt><dd><span lang="en">${esc(c.text)}</span>${isKo() ? `<br>${esc(c.textKo)}` : ''}</dd>`).join('')}</dl>`).join('');
  return `${head()}
    <section class="card nsec" id="horizons"><h2>${D.as.horizonsH}</h2><p class="hint">${D.as.horizonsNote}</p><div class="form">${hz}</div></section>
    <section class="nsec" id="register"><h2>${D.as.regH}</h2><p class="hint">${D.as.qualNote}</p><p class="src" id="register-summary">${esc(D.as.summary(sum.risks, sum.opportunities, sum.incomplete))}</p>
      ${cards || `<p class="empty">${D.as.empty}</p>`}
      <div class="actions"><button class="btn" data-nact="add-risk">${D.as.addRisk}</button><button class="btn" data-nact="add-opp">${D.as.addOpp}</button></div></section>
    <details class="card nsec criteria" id="ro-defs"><summary>${D.as.defsH}</summary><p class="small" lang="en">${esc(FW.riskDefinition.text)} <span class="src">(${esc(FW.riskDefinition.ref)})</span></p>${isKo() ? `<p class="small">${esc(FW.riskDefinition.textKo)}</p>` : ''}
      <p class="small" lang="en">${esc(FW.opportunityDefinition.text)} <span class="src">(${esc(FW.opportunityDefinition.ref)})</span></p>${isKo() ? `<p class="small">${esc(FW.opportunityDefinition.textKo)}</p>` : ''}${defs}
      <p class="src">${D.as.defsNote} ${esc(isKo() ? FW.provenance.attributionKo : FW.provenance.attribution)} <a href="${esc(REC_URL)}" target="_blank" rel="noopener noreferrer">TNFD Recommendations (Oct 2026)</a></p></details>`;
}

// ---------- step 6: core metrics ----------
function metricValueCell(r: MetricRow): string {
  if (r.status === 'not-applicable') return `<span class="na">${D.mt.status['not-applicable']}</span>${r.reason ? `<div class="cell-help">${esc(r.reason)}</div>` : ''}`;
  const parts = r.parts.filter((p) => p.value !== null);
  const head = r.value !== null ? `<strong data-mval>${nfmt(r.value)}</strong>` : '';
  const list = parts.length > 1 || (parts.length === 1 && r.value === null) ? `<ul class="plain small">${parts.map((p) => `<li data-part="${esc(p.key)}">${esc(partLabel(r.id, p.key))}: ${nfmt(p.value!)} ${esc(p.unit)}</li>`).join('')}</ul>` : '';
  const notes = r.notes.map((n) => `<div class="cell-help" data-note="${n}">${esc(D.mt.notes[n](r.noteSites.map(siteNameById).join(', ')))}</div>`).join('');
  const src = r.sources.length ? `<div class="cell-help">${D.mt.sources}: ${r.sources.map((x) => esc(srcName(x))).join(', ')}</div>` : '';
  const formula = r.formula ? `<div class="cell-help tab formula">${esc(r.formula)}</div>` : '';
  const text = r.text ? `<div class="small">${esc(r.text)}</div>` : '';
  const reason = r.status === 'not-calculated' && r.reason ? `<div class="cell-help">${esc(r.reason)}</div>` : '';
  return (head || list || text || reason || formula ? `${head}${list}${formula}${src}${text}${reason}${notes}` : `<span class="na">—</span>${reason}${notes}`);
}
const srcName = (id: WaterSource) => { const x = METRICS.waterSources.items.find((w) => w.id === id); return x ? (isKo() ? x.name : x.nameEn) : id; };
function metricEditor(id: string): string {
  const d = mdef(id); const e = N.entries[id] ?? {}; const fid = (k: string) => `nmet-${id}-${k}`.replace(/[^\w-]/g, '_');
  const fields = d.fields.map((f) => `<label for="${fid(f.key)}">${isKo() ? esc(f.name) : xe(f.nameEn)} (${esc(f.unit)})<input id="${fid(f.key)}" type="number" step="any" ${f.unit === '%' ? 'min="0" max="100"' : 'min="0"'} data-nmet="${esc(id)}" data-k="v:${esc(f.key)}" value="${e.v?.[f.key] ?? ''}"></label>`).join('');
  const links = ((d as any).links ?? []).map((l: any) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a>`).join(' · ');
  return `<details class="criteria nmet" data-nmet-edit="${esc(id)}" ${openMet.has(id) ? 'open' : ''}><summary>${D.mt.edit} — ${esc(id)}</summary>
    <p class="small">${isKo() ? esc((d as any).guidance) : xe((d as any).guidanceEn)}</p>${links ? `<p class="small">${D.mt.links}: ${links}</p>` : ''}
    ${fields ? `<div class="form">${fields}</div>` : ''}
    <label class="wide" for="${fid('text')}">${D.mt.note}<textarea id="${fid('text')}" rows="2" data-nmet="${esc(id)}" data-k="text">${esc(e.text ?? '')}</textarea></label>
    <label class="check-inline" for="${fid('na')}"><input id="${fid('na')}" type="checkbox" data-nmet="${esc(id)}" data-k="na" ${e.na ? 'checked' : ''}> ${D.mt.na}</label>
    <label class="wide" for="${fid('reason')}">${D.mt.reason}<input id="${fid('reason')}" type="text" data-nmet="${esc(id)}" data-k="reason" value="${esc(e.reason ?? '')}"></label>
    <details class="small"><summary>${D.mt.metricText}</summary><p lang="en">${esc(d.metric)}</p>${isKo() ? `<p>${esc(d.metricKo)}</p>` : ''}</details></details>`;
}
const openMet = new Set<string>();
document.addEventListener('click', (e) => {
  const sum = (e.target as HTMLElement).closest('summary'); const d = sum?.parentElement;
  if (d instanceof HTMLDetailsElement && d.dataset.nmetEdit) { if (d.open) openMet.delete(d.dataset.nmetEdit); else openMet.add(d.dataset.nmetEdit); }
}, true);

function metricsTable(rows: MetricRow[], edit: boolean): string {
  const st = (s: string) => `<span class="st st--${s === 'calculated' ? 'verified' : s === 'user' ? 'partial' : s === 'not-applicable' ? 'derived' : 'bad'}">${D.mt.status[s]}</span>`;
  const body = rows.map((r) => `<tr data-metric="${esc(r.id)}" data-status="${r.status}"><th scope="row" class="tab">${esc(r.id)}</th><td>${xe(mName(r.id))}${r.id === 'GHG' && r.status === 'not-calculated' ? `<div class="cell-help">${D.mt.ghgLink}</div>` : ''}</td><td>${esc(mUnit(r.id))}</td><td>${metricValueCell(r)}${edit && r.id !== 'GHG' ? metricEditor(r.id) : ''}</td><td>${st(r.status)}</td><td class="src">${esc(r.clause.replace('TNFD Recommendations (Oct 2026) ', ''))}</td></tr>`).join('');
  const th = D.mt.th;
  return `<div class="table-wrap"><table class="table table--metrics" id="metrics-table"><thead><tr><th scope="col">${th.id}</th><th scope="col">${th.name}</th><th scope="col">${th.unit}</th><th scope="col">${th.value}</th><th scope="col">${th.status}</th><th scope="col">${th.clause}</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function viewMetrics(): string {
  const loc = locateById(); const rows = natureMetricRows();
  const water = N.sites.map((s, i) => {
    const l = loc.get(s.id); const sc = !l || l.geo === 'loading' ? 'loading' : String(l.res ? l.res.water.waterScarce : null);
    const id = (k: string) => `nw-${i}-${k}`; const name = sName(s, i);
    const cons = typeof s.withdrawalM3 === 'number' && typeof s.dischargeM3 === 'number' ? nfmt(s.withdrawalM3 - s.dischargeM3) : '—';
    return `<tr data-water-site="${i}"><th scope="row">${esc(name)}</th><td data-scarce="${sc}">${D.mt.scarce[sc]}</td>
      <td class="r"><input id="${id('w')}" type="number" min="0" step="any" class="num-input" data-nwater="${i}" data-k="withdrawalM3" value="${s.withdrawalM3 ?? ''}" aria-label="${esc(`${D.mt.wth.w} · ${name}`)}"></td>
      <td class="r"><input id="${id('d')}" type="number" min="0" step="any" class="num-input" data-nwater="${i}" data-k="dischargeM3" value="${s.dischargeM3 ?? ''}" aria-label="${esc(`${D.mt.wth.d} · ${name}`)}"></td>
      <td class="r tab">${cons}</td>
      <td>${sel(`id="${id('s')}" data-nwater="${i}" data-k="waterSource"`, [['', D.mt.srcNone], ...WATER_SOURCES.map((w) => [w, srcName(w)] as [string, string])], s.waterSource ?? '', `${D.mt.wth.src} · ${name}`)}</td></tr>`;
  }).join('');
  const w = D.mt.wth;
  return `${head()}
    <section class="card nsec" id="water-sites"><h2>${D.mt.waterH}</h2><p class="hint">${D.mt.waterNote}</p>
      ${N.sites.length ? `<div class="table-wrap"><table class="table table--form"><thead><tr><th scope="col">${w.site}</th><th scope="col">${w.scarce}</th><th scope="col" class="r">${w.w}</th><th scope="col" class="r">${w.d}</th><th scope="col" class="r">${w.c}</th><th scope="col">${w.src}</th></tr></thead><tbody>${water}</tbody></table></div>` : `<p class="empty">${D.sites.empty}</p>`}</section>
    <section class="card nsec" id="core-metrics"><h2>${D.mt.tableH}</h2><p class="hint">${D.mt.explain}</p>${metricsTable(rows, true)}
      <p class="src">${D.mt.attr} <a href="${esc(METRICS.source.url)}#page=96" target="_blank" rel="noopener noreferrer">${esc(METRICS.source.title)}</a> (${esc(METRICS.source.version)})</p></section>`;
}

// ---------- step 7: disclosures ----------
function viewDisclosures(): string {
  const ds = drafts(); const recs = FW.disclosures as any[];
  const st = (s: string) => `<span class="st st--${s === 'edited' ? 'verified' : s === 'draft' ? 'partial' : 'bad'}">${D.ds.status[s]}</span>`;
  const pillars = (FW.pillars as any[]).map((p) => {
    const items = recs.filter((r) => r.pillar === p.id).map((r) => {
      const d = ds.find((x) => x.id === r.id)!; const status = disclosureStatus(d, N.disclosures[r.id]); const tid = `nds-${r.id}`.replace(/[^\w-]/g, '_');
      return `<article class="card ndisc" data-disc="${esc(r.id)}" data-status="${status}"><h3>${esc(D.ds.pillar[p.id])} ${esc(r.label)} ${st(status)}</h3>
        <p class="small"><span lang="en">${esc(r.text)}</span>${isKo() ? `<br>${esc(r.textKo)}` : ''} <span class="src">(${esc(r.ref)})</span></p>
        <p class="small"><strong>${D.ds.coverageH}:</strong> ${d.coverage.length ? d.coverage.map((c) => esc(D.ds.coverage[c])).join(', ') : D.ds.coverageNone}</p>
        <label for="${tid}" class="wide">${D.ds.text}<textarea id="${tid}" rows="${Math.min(14, Math.max(3, discText(d).split('\n').length + 1))}" data-ndisc="${esc(r.id)}">${esc(discText(d))}</textarea></label>
        ${status === 'edited' ? `<div class="nsite__actions"><button class="btn btn--quiet" data-nact="ds-reset" data-id="${esc(r.id)}">${D.ds.reset}</button></div>` : ''}</article>`;
    }).join('');
    return `<section class="nsec" data-pillar="${p.id}"><h2>${esc(D.ds.pillar[p.id])}</h2><p class="small" lang="en">${esc(p.text)}</p>${items}</section>`;
  }).join('');
  return `${head()}<p class="notice">${D.ds.note}</p>${pillars}<p class="src">${D.ds.attr} <a href="${esc(REC_URL)}#page=56" target="_blank" rel="noopener noreferrer">TNFD Recommendations (Oct 2026)</a></p>`;
}

// ---------- step 8: report ----------
const climateFilled = () => !!bridge?.ghg();
const integrated = () => N.reportMode === 'integrated' && climateFilled();

function locateTable(rows = locateRows()): string {
  const body = rows.map(({ site: s, res: r, geo }, i) => {
    const name = esc(sName(s, i));
    if (geo === 'loading') return `<tr><th scope="row">${name}</th><td colspan="5" class="na">${D.loc.loading}</td></tr>`;
    if (geo === 'error' || !r) return `<tr><th scope="row">${name}</th><td colspan="5" class="warn">${D.loc.loadFail}</td></tr>`;
    return `<tr data-site-row="${i}"><th scope="row">${name}<div class="cell-help">${esc(cname(s.country))}</div></th><td>${D.loc.basis[r.basis]}${r.basis === 'coords' ? `<div class="cell-help tab">${s.lat}, ${s.lon}</div>` : ''}</td><td>${adm1Cell(r, s, geo)}</td><td data-col="pa">${paCell(r, geo)}</td><td data-col="water">${waterCell(r)}</td><td>${coverageCell(geo)}</td></tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="table" id="locate-table"><thead><tr><th scope="col">${D.loc.th.site}</th><th scope="col">${D.loc.th.basis}</th><th scope="col">${D.loc.th.adm1}</th><th scope="col">${D.loc.th.pa}</th><th scope="col">${D.loc.th.water}</th><th scope="col">${D.loc.th.cov}</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function registerTable(): string {
  if (!N.register.length) return `<p class="empty">${D.rp.noEntries}</p>`;
  const r = D.rp.rth;
  const body = groupEntries(N.register, CATS).flatMap((g) => g.entries).map((e) => `<tr data-ro-row="${esc(e.id)}"><td>${D.as.type[e.type]} · ${esc(g2(e.category))}</td><td>${esc(e.description || '—')}</td><td>${D.as.qual[e.likelihood]}</td><td>${D.as.qual[e.magnitude]}</td><td>${D.as.horizon[e.horizon]}</td><td>${D.as.vc[e.valueChain]}</td><td>${esc(e.siteIds.map(siteNameById).join(', ') || '—')}</td><td>${esc(e.response || '—')}</td></tr>`).join('');
  return `<div class="table-wrap"><table class="table" id="register-table"><thead><tr><th scope="col">${r.type}</th><th scope="col">${r.desc}</th><th scope="col">${r.li}</th><th scope="col">${r.mg}</th><th scope="col">${r.hz}</th><th scope="col">${r.vc}</th><th scope="col">${r.sites}</th><th scope="col">${r.resp}</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
const g2 = (cat: string) => { const g = groupOf(cat); return g ? `${D.as.group[g]} · ${catName(cat)}` : catName(cat) || '—'; };
function priorityTable(pr = priorities()): string {
  const rows = N.sites.flatMap((s, i) => pr[i].items.map((x) => `<tr><td>${esc(sName(s, i))}</td><td>${D.ev.kind[x.kind]}</td><td>${xe(x.source === 'user' ? checkLabel(x.item) : x.item)}</td><td>${x.source === 'encore' ? esc(D.ev.encore(x.rating!, x.file!)) : D.ev.user}</td></tr>`));
  return rows.length ? `<div class="table-wrap"><table class="table" id="priority-table"><thead><tr><th scope="col">${D.rp.sth.name}</th><th scope="col">${D.ev.th.kind}</th><th scope="col">${D.ev.th.item}</th><th scope="col">${D.ev.th.basis}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<p class="empty">${D.ev.none}</p>`;
}
function sourcesList(): string {
  const countries = new Set(N.sites.map((s) => s.country));
  const files = new Set([...countries].flatMap((c) => [MANIFEST.countries[c].geo, ...(MANIFEST.countries[c].protected ?? [])]));
  const used = (MANIFEST.datasets as any[]).filter((d) => files.has(d.file) || ['aqueduct-bws', 'isic', 'tnfd-pressures', 'encore-services'].includes(d.id));
  const enc = N.encore.map((f) => f.name);
  return `<ul class="small" id="report-sources">${used.map((d) => `<li>${esc(d.title)} — ${esc(d.version)} — ${esc(d.licence)}${d.attribution ? `<div class="src">${esc(d.attribution)}</div>` : ''}</li>`).join('')}
    <li>${esc(D.rp.srcTnfd)}</li>${enc.length ? `<li>${esc(D.rp.srcEncore(enc.join(', ')))}</li>` : ''}</ul>`;
}
function viewReport(): string {
  const rows = natureMetricRows(); const ds = drafts(rows); const pr = priorities();
  const title = integrated() ? D.rp.titleInt : D.rp.title;
  const st = (s: string) => `<span class="st st--${s === 'edited' ? 'verified' : s === 'draft' ? 'partial' : 'bad'}">${D.ds.status[s]}</span>`;
  const locs = locateById();
  const siteRows = N.sites.map((s, i) => { const look = siteCode(s) ? isicLookup(ISIC, siteCode(s)) : null; const l = locs.get(s.id)?.res;
    return `<tr><td>${esc(sName(s, i))}</td><td>${esc(cname(s.country))}</td><td>${esc(l?.adm1 ? provName(s.country, l.adm1.iso) || l.adm1.name : '—')}</td><td class="tab">${validLat(s.lat) && validLon(s.lon) && s.lat !== undefined ? `${s.lat}, ${s.lon}` : '—'}</td><td class="r tab">${s.areaHa ?? '—'}</td><td>${look ? `${esc(siteCode(s))} ${esc(isKo() ? look.division.nameKo : look.division.name)}` : '—'}</td></tr>`; }).join('');
  const discRows = ds.map((d) => { const r = (FW.disclosures as any[]).find((x) => x.id === d.id); const status = disclosureStatus(d, N.disclosures[d.id]);
    return `<tr data-disc-row="${esc(d.id)}"><td><strong>${esc(D.ds.pillar[r.pillar])} ${esc(r.label)}</strong><div class="cell-help">${esc(isKo() ? r.textKo : r.text)}</div></td><td>${st(status)}</td><td class="small">${d.coverage.map((c) => esc(D.ds.coverage[c])).join(', ') || '—'}</td><td class="small pre">${esc(discText(d))}</td></tr>`; }).join('');
  const mode = `<label for="nrp-mode">${D.rp.mode}<select id="nrp-mode" data-nmode="1"><option value="nature" ${integrated() ? '' : 'selected'}>${D.rp.modeNature}</option><option value="integrated" ${integrated() ? 'selected' : ''} ${climateFilled() ? '' : 'disabled'}>${D.rp.modeInt}</option></select></label>${climateFilled() ? '' : `<p class="hint">${D.rp.modeIntOff}</p>`}`;
  const maps = locateRows().map(({ site: s, res: r, geo }, i) => (typeof geo === 'object' && r && r.basis === 'coords' ? `<figure class="nmap--report"><figcaption class="small">${esc(D.loc.mapH(sName(s, i)))}</figcaption>${siteMap(s, r, geo, i)}</figure>` : '')).join('');
  const nature = `
    <h2 id="nr-scope">${D.rp.s1}</h2><p>${esc(D.rp.scope(N.sites.length))}</p>
    <div class="table-wrap"><table class="table" id="report-sites"><thead><tr><th scope="col">${D.rp.sth.name}</th><th scope="col">${D.rp.sth.country}</th><th scope="col">${D.rp.sth.adm1}</th><th scope="col">${D.rp.sth.coords}</th><th scope="col" class="r">${D.rp.sth.area}</th><th scope="col">${D.rp.sth.isic}</th></tr></thead><tbody>${siteRows}</tbody></table></div>
    <h2 id="nr-locate">${D.rp.s2}</h2>${locateTable()}<p class="src">${D.loc.bands}</p><p class="src">${esc(AQ.provenance.attribution.split('. Kuzma')[0])}.</p><div class="nmaps nmaps--report">${maps}</div>
    <h2 id="nr-evaluate">${D.rp.s3}</h2><p class="small">${D.ev.rule}</p>${priorityTable(pr)}
    <h2 id="nr-assess">${D.rp.s4}</h2><p class="small">${esc((['short', 'medium', 'long'] as const).map((k) => `${D.as.horizon[k]}: ${N.horizons[k]?.trim() || '—'}`).join(' · '))}</p>${registerTable()}<p class="src">${D.as.qualNote}</p>
    <h2 id="nr-metrics">${D.rp.s5}</h2>${metricsTable(rows, false)}<p class="src">${D.mt.explain}</p>
    <h2 id="nr-disclosures">${D.rp.s6}</h2><div class="table-wrap"><table class="table" id="disclosure-table"><thead><tr><th scope="col">${D.rp.dth.id}</th><th scope="col">${D.rp.dth.status}</th><th scope="col">${D.rp.dth.cov}</th><th scope="col">${D.rp.dth.text}</th></tr></thead><tbody>${discRows}</tbody></table></div>
    <h2 id="nr-sources">${D.rp.s7}</h2>${sourcesList()}<p class="src">${esc(isKo() ? FW.provenance.attributionKo : FW.provenance.attribution)}</p>
    <h2 id="nr-limits">${D.rp.s8}</h2><ul class="small">${D.rp.limits.map((x) => `<li>${esc(x)}</li>`).join('')}<li>${esc(D.rp.calcBy(pkg.version))}</li></ul>`;
  const fp = bridge ? bridge.fpTag() : '';
  return `<div class="no-print">${head()}</div>
    <div class="report-actions no-print"><button class="btn btn--primary" data-nact="n-print">${D.rp.print}</button><button class="btn" data-nact="n-xlsx">${D.rp.xlsx}</button><button class="btn" data-nact="n-csv">${D.rp.csv}</button></div>
    <section class="card nsec no-print" id="nature-report-mode"><div class="form form--inline">${mode}</div></section>
    <section class="card vsec no-print" id="nature-verification"><p class="hint">${D.rp.vpNote}</p><div class="report-actions"><button class="btn" data-nact="n-vp-save">${D.rp.vpSave}</button><button class="btn" data-nact="n-vp-check">${D.rp.vpCheck}</button></div>${bridge ? bridge.verifyPanel() : ''}</section>
    <article class="report report--nature" id="nature-report"><header class="report__cover"><div class="report__eyebrow">${esc(title)} ${N.isSample ? D.rp.sampleTag : ''}</div><h1>${esc(N.company.name || D.rp.noName)}</h1>
      <p>${esc(D.rp.meta(N.company.year ? String(N.company.year) : '—', new Date().toISOString().slice(0, 10)))}</p>${fp ? `<p class="fp-line">${D.rp.fp} ${fp}</p>` : ''}</header>
      ${integrated() ? `<h2 class="part" id="part-climate">${D.rp.partClimate}</h2><div class="climate-part">${bridge!.reportBody()}</div><h2 class="part" id="part-nature">${D.rp.partNature}</h2>` : ''}
      ${nature}</article>`;
}

// ---------- exports ----------
type Cell = { value: string | number; fontWeight?: 'bold' } | null;
const HC = (v: string): Cell => ({ value: v, fontWeight: 'bold' });
const VC = (v: string | number | null | undefined): Cell => (v === null || v === undefined || v === '' ? null : { value: v });
function natureSheets(fp: string): Sheet[] {
  const rows = natureMetricRows(); const ds = drafts(rows); const pr = priorities(); const loc = locateById(); const t = D.rp;
  const headRows = (h: string): Cell[][] => [[HC(h)], [VC(N.company.name || t.noName), VC(N.company.year ?? null)], ...(fp ? [[VC(t.fp), VC(fp)]] : []), []];
  const sites: Cell[][] = [...headRows(t.sheets[0]), ['id', t.sth.name, t.sth.country, 'lat', 'lon', t.sth.adm1, t.sth.area, 'ISIC', D.mt.wth.w, D.mt.wth.d, D.mt.wth.src].map(HC),
    ...N.sites.map((s, i) => [VC(s.id), VC(sName(s, i)), VC(s.country), VC(validLat(s.lat) ? s.lat : null), VC(validLon(s.lon) ? s.lon : null), VC(s.adm1Iso), VC(s.areaHa), VC(siteCode(s)), VC(s.withdrawalM3), VC(s.dischargeM3), VC(s.waterSource ? srcName(s.waterSource) : null)])];
  const locate: Cell[][] = [...headRows(t.sheets[1]), [D.loc.th.site, D.loc.th.basis, D.loc.th.adm1, D.loc.th.pa, 'km', D.loc.th.water, D.loc.score, 'GADM gid', 'C3.0'].map(HC),
    ...N.sites.flatMap((s, i) => { const r = loc.get(s.id)?.res; if (!r) return [[VC(sName(s, i)), VC(D.loc.loading)]];
      const hits = r.protectedScreened.flatMap((d) => d.hits);
      const gapNote = r.protectedScreened.filter((d) => d.coverage !== 'full').map((d) => (d.coverage === 'gap' ? D.loc.paGap(gapName(d.gap!)) : D.loc.paGapUnknown((geoOf(s.country)?.protected.find((x) => x.id === d.datasetId)?.coverageGaps ?? []).map(gapName).join(', '))));
      const pa = [hits.length ? hits.map((h) => `${paName(h)} (${D.loc.prox[h.proximity]})`).join('; ') : r.protectedScreened.some((d) => d.coverage !== 'gap') ? D.loc.paNone : D.loc.paNotScreened, ...gapNote].join(' / ');
      const km = hits.length ? Math.min(...hits.map((h) => h.distanceKm)) : r.protectedScreened[0]?.nearest?.distanceKm ?? null;
      return [[VC(sName(s, i)), VC(D.loc.basis[r.basis]), VC(r.adm1 ? `${provName(s.country, r.adm1.iso) || r.adm1.name} (${r.adm1.iso})` : null), VC(pa), VC(km === null ? null : Math.round(km * 100) / 100), VC(r.water.cat !== undefined && r.water.cat >= 0 ? D.loc.waterCat[r.water.cat] : D.loc.waterNone), VC(r.water.row?.score ?? null), VC(r.water.row?.gid), VC(r.water.waterScarce === null ? D.mt.scarce.null : D.mt.scarce[String(r.water.waterScarce)])]]; }),
    [], [VC(D.loc.bands)], [VC(isKo() ? AQ.waterScarceRule.text : AQ.waterScarceRule.textEn)], [VC(AQ.provenance.attribution)]];
  const dep: Cell[][] = [...headRows(t.sheets[2]), [VC(D.ev.rule)], [], [t.sth.name, D.ev.th.kind, D.ev.th.item, D.ev.th.basis].map(HC),
    ...N.sites.flatMap((s, i) => pr[i].items.map((x) => [VC(sName(s, i)), VC(D.ev.kind[x.kind]), VC(x.source === 'user' ? checkLabel(x.item) : x.item), VC(x.source === 'encore' ? D.ev.encore(x.rating!, x.file!) : D.ev.user)])),
    [], [HC(D.chk.checklistH)], [t.sth.name, D.ev.th.item, D.chk.rel.yes].map(HC),
    ...N.sites.flatMap((s, i) => Object.entries(N.checklist[s.id] ?? {}).map(([k, v]) => [VC(sName(s, i)), VC(checkLabel(k)), VC(D.chk.rel[v])])),
    [], ...(FW.evaluateRefs.pressure as any[]).map((r) => [VC(isKo() ? r.titleKo : r.title), VC(r.ref)]), ...(N.encore.length ? [[VC(D.chk.encoreAttr)]] : [])];
  const reg: Cell[][] = [...headRows(t.sheets[3]), ...(['short', 'medium', 'long'] as const).map((k) => [VC(D.as.horizon[k]), VC(N.horizons[k] ?? null)]), [],
    [t.rth.type, t.rth.desc, t.rth.li, t.rth.mg, t.rth.hz, t.rth.vc, t.rth.sites, t.rth.resp, D.as.issuesH].map(HC),
    ...groupEntries(N.register, CATS).flatMap((g) => g.entries).map((e) => [VC(`${D.as.type[e.type]} · ${g2(e.category)}`), VC(e.description), VC(D.as.qual[e.likelihood]), VC(D.as.qual[e.magnitude]), VC(D.as.horizon[e.horizon]), VC(D.as.vc[e.valueChain]), VC(e.siteIds.map(siteNameById).join(', ')), VC(e.response), VC(checkEntry(e, CATS, N.sites.map((s) => s.id)).map((x) => D.as.issues[x]).join(', '))]),
    [], [VC(D.as.qualNote)], [VC(isKo() ? FW.provenance.attributionKo : FW.provenance.attribution)]];
  const met: Cell[][] = [...headRows(t.sheets[4]), [VC(D.mt.explain)], [],
    [D.mt.th.id, D.mt.th.name, D.mt.metricText, D.mt.th.unit, D.mt.th.value, D.mt.th.status, 'parts', 'formula', D.mt.reason, D.mt.note, D.mt.th.clause].map(HC),
    ...rows.map((r) => [VC(r.id), VC(mName(r.id)), VC(mdef(r.id).metric), VC(mUnit(r.id)), VC(r.status === 'not-applicable' ? null : r.value), VC(D.mt.status[r.status]),
      VC(r.parts.filter((p) => p.value !== null).map((p) => `${partLabel(r.id, p.key)} ${p.value} ${p.unit}`).join('; ')), VC(r.formula), VC([r.reason, ...r.notes.map((n) => D.mt.notes[n](r.noteSites.map(siteNameById).join(', ')))].filter(Boolean).join(' ')), VC(r.text), VC(r.clause)]),
    [], [VC(METRICS.source.attribution)], [VC(METRICS.source.url)]];
  const disc: Cell[][] = [...headRows(t.sheets[5]), [VC(D.ds.note)], [], [t.dth.id, D.ds.rec, t.dth.status, t.dth.cov, t.dth.text].map(HC),
    ...ds.map((d) => { const r = (FW.disclosures as any[]).find((x) => x.id === d.id); return [VC(`${D.ds.pillar[r.pillar]} ${r.label}`), VC(r.text), VC(D.ds.status[disclosureStatus(d, N.disclosures[d.id])]), VC(d.coverage.map((c) => D.ds.coverage[c]).join(', ')), VC(discText(d))]; }),
    [], [VC(D.ds.attr)]];
  const out: Sheet[] = [sites, locate, dep, reg, met, disc].map((rows2, i) => ({ name: t.sheets[i], rows: rows2 as any }));
  if (integrated() && bridge) out.unshift({ name: t.sheetClimate, rows: [[HC(D.rp.climateH)], [], ...bridge.summaryRows().map((r) => r.map((v) => VC(v)))] as any });
  return out;
}
const nFile = (suffix: string, ext: string) => `${(N.company.name || 'kynes-nature').replace(/[^\p{L}\p{N}]+/gu, '_')}_${suffix}.${ext}`;
async function saveNatureXlsx() { await natureEnsureGeo(); const fp = bridge ? await bridge.fingerprint() : ''; await downloadWorkbook(natureSheets(fp), nFile(D.rp.file, 'xlsx')); }
async function saveNatureCsv() {
  await natureEnsureGeo(); const fp = bridge ? await bridge.fingerprint() : '';
  const rows = natureMetricRows();
  const out: (string | number)[][] = [[D.rp.title], [N.company.name, N.company.year ?? ''], ...(fp ? [[D.rp.fp, fp]] : []), [],
    [D.mt.th.id, D.mt.th.name, D.mt.th.unit, D.mt.th.value, D.mt.th.status, 'parts', D.mt.reason, D.mt.note, D.mt.th.clause],
    ...rows.map((r) => [r.id, mName(r.id), mUnit(r.id), r.status === 'not-applicable' || r.value === null ? '' : plainNumber(r.value), D.mt.status[r.status], r.parts.filter((p) => p.value !== null).map((p) => `${partLabel(r.id, p.key)} ${p.value} ${p.unit}`).join('; '), r.reason, r.text, r.clause]),
    [], [D.rp.s1], ['id', D.rp.sth.name, D.rp.sth.country, 'lat', 'lon', D.rp.sth.area, 'ISIC', D.mt.wth.w, D.mt.wth.d, D.mt.wth.src],
    ...N.sites.map((s, i) => [s.id, sName(s, i), s.country, s.lat ?? '', s.lon ?? '', s.areaHa ?? '', siteCode(s), s.withdrawalM3 ?? '', s.dischargeM3 ?? '', s.waterSource ?? '']),
    [], [METRICS.source.attribution]];
  downloadText(toCsv(out), 'text/csv;charset=utf-8', nFile(D.rp.csvFile, 'csv'));
}

const VIEWS = [() => '', viewSites, viewLocate, viewCheck, viewEvaluate, viewAssess, viewMetrics, viewDisclosures, viewReport];

export function natureNav(lang: Lang): string {
  L = lang; D = NDICT[lang];
  return D.steps.slice(1).map((s, i) => `<button class="steptab ${N.step === i + 1 ? 'is-active' : ''} ${N.step > i + 1 ? 'is-done' : ''}" data-ngo="${i + 1}" ${N.step === i + 1 ? 'aria-current="step"' : ''}><span class="steptab__n">${N.step > i + 1 ? '✓' : i + 1}</span>${s}</button>`).join('');
}
export function natureView(lang: Lang): string {
  L = lang; D = NDICT[lang];
  N.step = Math.min(D.steps.length - 1, Math.max(1, N.step));
  const prev = N.step > 1 ? `<button class="btn" data-ngo-rel="-1">${esc(D.steps[N.step - 1])}</button>` : '<span></span>';
  const next = N.step < D.steps.length - 1 ? `<button class="btn btn--primary" data-ngo-rel="1">${esc(D.steps[N.step + 1])}</button>` : '';
  return `<div class="main"><div class="view">${VIEWS[N.step]()}</div><div class="pager no-print">${prev}${next}</div></div>`;
}
export const natureStepsLabel = (lang: Lang) => NDICT[lang].stepsNav;

// ---------- events ----------
let encoreMsg = '';
export function natureClick(t: HTMLButtonElement): boolean {
  const act = t.dataset.nact;
  if (t.dataset.ngo) N.step = +t.dataset.ngo;
  else if (t.dataset.ngoRel) N.step = Math.min(D.steps.length - 1, Math.max(1, N.step + +t.dataset.ngoRel));
  else if (act === 'add-site') { const fromClimate = bridge?.country(); const c = N.sites[N.sites.length - 1]?.country ?? (fromClimate && AQ.countries[fromClimate] ? fromClimate : isKo() ? 'KR' : 'UK'); N.sites.push({ id: `n${Date.now()}${N.sites.length}`, name: D.sites.newName(N.sites.length + 1), country: c }); }
  else if (act === 'del-site') { const s = N.sites.splice(+t.dataset.i!, 1)[0]; if (s) { delete N.checklist[s.id]; N.register.forEach((e) => { e.siteIds = e.siteIds.filter((x) => x !== s.id); }); } }
  else if (act === 'encore-load') { (document.getElementById('encore-input') as HTMLInputElement).click(); return true; }
  else if (act === 'encore-clear') { N.encore = []; encoreMsg = ''; }
  else if (act === 'sample') { N = sampleNature(); }
  else if (act === 'clear') { if (!confirm(D.co.clearConfirm)) return true; N = blank(); }
  else if (act === 'add-risk' || act === 'add-opp') N.register.push({ id: `ro${Date.now()}${N.register.length}`, type: act === 'add-risk' ? 'risk' : 'opportunity', category: '', description: '', likelihood: 'unknown', magnitude: 'unknown', horizon: 'unknown', valueChain: 'direct', siteIds: [], response: '' });
  else if (act === 'del-ro') N.register.splice(+t.dataset.i!, 1);
  else if (act === 'ds-reset') delete N.disclosures[t.dataset.id!];
  else if (act === 'n-print') { window.print(); return true; }
  else if (act === 'n-xlsx') { void saveNatureXlsx(); return true; }
  else if (act === 'n-csv') { void saveNatureCsv(); return true; }
  else if (act === 'n-vp-save') { void natureEnsureGeo().then(() => bridge?.savePackage()); return true; }
  else if (act === 'n-vp-check') { bridge?.checkPackage(); return true; }
  else return false;
  save(); return true;
}

export function natureChange(el: HTMLInputElement | HTMLSelectElement): boolean {
  if (el.dataset.nsite !== undefined) {
    const s = N.sites[+el.dataset.nsite]; if (!s) return true; const k = el.dataset.k!; const v = el.value.trim();
    if (k === 'name') s.name = el.value;
    else if (k === 'country') { if (s.country !== v) { s.country = v; delete s.adm1Iso; } }
    else if (k === 'lat' || k === 'lon' || k === 'areaHa') { const x = Number(v); if (v === '' || !Number.isFinite(x)) delete s[k]; else s[k] = k === 'areaHa' ? Math.max(0, x) : x; }
    else if (k === 'adm1Iso') { if (v) s.adm1Iso = v; else delete s.adm1Iso; }
    else if (k === 'isic') { if (v) s.isic = v; else delete s.isic; }
    else if (k === 'isicDetail') { const c = parseIsicCode(v); if (c) s.isicDetail = c; else delete s.isicDetail; }
    save(); return true;
  }
  const num = (raw: string) => { const x = Number(raw); return raw.trim() === '' || !Number.isFinite(x) ? undefined : x; };
  if (el.dataset.nco) {
    if (el.dataset.nco === 'name') N.company.name = el.value; else { const y = num(el.value); if (y !== undefined && Number.isInteger(y)) N.company.year = y; else delete N.company.year; }
    save(); return true;
  }
  if (el.dataset.nwater !== undefined) {
    const s = N.sites[+el.dataset.nwater]; if (!s) return true; const k = el.dataset.k as 'withdrawalM3' | 'dischargeM3' | 'waterSource';
    if (k === 'waterSource') { if ((WATER_SOURCES as readonly string[]).includes(el.value)) s.waterSource = el.value as WaterSource; else delete s.waterSource; }
    else { const x = num(el.value); if (x === undefined || x < 0) delete s[k]; else s[k] = x; }
    save(); return true;
  }
  if (el.dataset.nmet !== undefined) {
    const id = el.dataset.nmet; const k = el.dataset.k!; const e: MetricEntry = (N.entries[id] ??= {});
    if (k.startsWith('v:')) { const x = num(el.value); e.v ??= {}; if (x === undefined) delete e.v[k.slice(2)]; else e.v[k.slice(2)] = x; }
    else if (k === 'na') e.na = (el as HTMLInputElement).checked || undefined;
    else if (k === 'text' || k === 'reason') e[k] = el.value || undefined;
    openMet.add(id); save(); return true;
  }
  if (el.dataset.nro !== undefined) {
    const e = N.register[+el.dataset.nro]; if (!e) return true; const k = el.dataset.k!;
    if (k === 'site') { const sid = el.dataset.siteId!; e.siteIds = (el as HTMLInputElement).checked ? [...new Set([...e.siteIds, sid])] : e.siteIds.filter((x) => x !== sid); }
    else if (k === 'type') { e.type = el.value === 'opportunity' ? 'opportunity' : 'risk'; if (e.category && groupOf(e.category) && (FW.groups as any[]).find((g) => g.id === groupOf(e.category))?.type !== e.type) e.category = ''; }
    else if (k === 'likelihood' || k === 'magnitude') { if ((QUALITATIVE as readonly string[]).includes(el.value)) e[k] = el.value as RegisterEntry['likelihood']; }
    else if (k === 'horizon') { if ((HORIZONS as readonly string[]).includes(el.value)) e.horizon = el.value as RegisterEntry['horizon']; }
    else if (k === 'valueChain') { if ((VALUE_CHAIN as readonly string[]).includes(el.value)) e.valueChain = el.value as RegisterEntry['valueChain']; }
    else if (k === 'category' || k === 'description' || k === 'response') e[k] = el.value;
    save(); return true;
  }
  if (el.dataset.nhz) { const k = el.dataset.nhz as 'short' | 'medium' | 'long'; if (el.value.trim()) N.horizons[k] = el.value; else delete N.horizons[k]; save(); return true; }
  if (el.dataset.ndisc) {
    const id = el.dataset.ndisc; const d = drafts().find((x) => x.id === id);
    if (!el.value.trim() || (d && el.value === d.text)) delete N.disclosures[id]; else N.disclosures[id] = el.value;
    save(); return true;
  }
  if (el.dataset.nmode) { N.reportMode = el.value === 'integrated' ? 'integrated' : 'nature'; save(); return true; }
  if (el.dataset.nchk !== undefined) {
    const id = el.dataset.nchk, key = el.dataset.key!; const m = (N.checklist[id] ??= {});
    if (el.value === 'yes' || el.value === 'no') m[key] = el.value; else delete m[key];
    save(); return true;
  }
  return false;
}

/** Reads a user-selected ENCORE CSV/XLSX on the device; unrecognised files get a message naming the reason. */
export async function natureEncoreFile(f: File): Promise<void> {
  encoreMsg = '';
  const E = D.chk.encoreErr;
  if (!/\.(csv|txt|xlsx)$/i.test(f.name)) { encoreMsg = E.type(f.name); save(); rerender(); return; }
  let sheets: { name: string; rows: string[][] }[];
  try {
    sheets = /\.xlsx$/i.test(f.name) ? await readXlsx(new Uint8Array(await f.arrayBuffer())) : [{ name: '', rows: parseCsv(await f.text()) }];
  } catch { encoreMsg = E.xlsx(f.name); save(); rerender(); return; }
  let added = 0; const problems: string[] = [];
  for (const sh of sheets) {
    const hint = /pressure|impact/i.test(`${f.name} ${sh.name}`) ? 'pressure' : /depend/i.test(`${f.name} ${sh.name}`) ? 'dependency' : undefined;
    const d = diagnoseEncore(sh.rows, hint);
    const label = sh.name && sheets.length > 1 ? `${f.name} · ${sh.name}` : f.name;
    if (!d.ok) { problems.push(d.problem === 'no-isic' ? E.noIsic(label, d.headers.slice(0, 8).join(', ')) : d.problem === 'no-ratings' ? E.noRatings(label, d.isicColumn ?? '') : d.problem === 'no-records' ? E.noRecords(label) : E.empty(label)); continue; }
    N.encore.push({ name: label, kind: d.table.kind, layout: d.table.layout, records: d.table.records }); added++;
  }
  if (!added) encoreMsg = problems.join(' ') || E.empty(f.name);
  save(); rerender();
}

// ---------- footer (attribution of every bundled dataset) ----------
export function natureFooter(lang: Lang, roadmapItems: { title: string; licence?: string; url?: string }[]): string {
  const d = NDICT[lang];
  const li = (x: { title: string; licence?: string; url?: string; attribution?: string }) => `<li>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a>` : esc(x.title)}${x.licence ? ` — ${d.foot.licence}: ${esc(x.licence)}` : ''}${x.attribution ? `<div class="src">${esc(x.attribution)}</div>` : ''}</li>`;
  const seen = new Set<string>();
  const nature = (MANIFEST.datasets as any[]).filter((x) => { const k = `${x.title}|${x.licence}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return `<details class="foot__attr"><summary>${d.foot.h}</summary><h2>${d.foot.nature}</h2><ul>${nature.map(li).join('')}</ul><h2>${d.foot.roadmap}</h2><ul>${roadmapItems.map(li).join('')}</ul><p class="src">${d.foot.notice}</p></details>`;
}
