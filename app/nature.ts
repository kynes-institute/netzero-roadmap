/**
 * Nature (TNFD LEAP) track: sites, Locate results and the activity dependency/impact check.
 * Boundary and protected-area files are lazy-loaded from the same origin (Vite chunks); nothing is
 * fetched from other origins and no site information leaves the browser.
 */
import {
  locateSite, interpretEncore, parseCsv, readXlsx, filterByIsic, ratingOrder, parseIsicCode, isicLookup, guidanceFor, bboxDistanceKm, EARTH_RADIUS_KM,
} from '../src/core/index.ts';
import type { NatureCountryGeo, ProtectedDataset, AqueductData, LocateResult, EncoreRecord, IsicData, SectorGuidance, Ring } from '../src/core/index.ts';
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
const COUNTRY_NAMES: Record<string, { ko: string; en: string }> = { KR: { ko: '대한민국', en: 'Republic of Korea' }, JP: { ko: '일본', en: 'Japan' }, CN: { ko: '중국', en: 'China' }, UK: { ko: '영국', en: 'United Kingdom' }, US: { ko: '미국', en: 'United States' } };

const GEO_LOAD: Record<string, () => Promise<{ default: unknown }>> = {
  KR: () => import('../data/nature/geo/kr.json'), JP: () => import('../data/nature/geo/jp.json'), CN: () => import('../data/nature/geo/cn.json'),
  UK: () => import('../data/nature/geo/uk.json'), US: () => import('../data/nature/geo/us.json'),
};
const PROT_LOAD: Record<string, () => Promise<{ default: unknown }>> = { 'kr-knps': () => import('../data/nature/protected/kr-knps.json') };

export interface NSite { id: string; name: string; country: string; lat?: number; lon?: number; adm1Iso?: string; areaHa?: number; isic?: string; isicDetail?: string }
interface EncoreFile { name: string; kind: string; layout: string; records: EncoreRecord[] }
export interface NState { v: 1; step: number; sites: NSite[]; checklist: Record<string, Record<string, 'yes' | 'no'>>; encore: EncoreFile[] }

const KEY = 'kynes-nature-v1';
function loadState(): NState {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1 && Array.isArray(s.sites)) return { checklist: {}, encore: [], ...s }; } catch { /* ignore */ }
  return { v: 1, step: 1, sites: [], checklist: {}, encore: [] };
}
let N: NState = loadState();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(N)); } catch { localStorage.setItem(KEY, JSON.stringify({ ...N, encore: [] })); } };
export const natureState = () => N;
export function resetNature() { N = { v: 1, step: 1, sites: [], checklist: {}, encore: [] }; save(); }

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
    .then(([g, ...ps]) => { geoCache.set(cc, { ...(g.default as any), protected: ps.map((p) => p.default as ProtectedDataset) }); rerender(); })
    .catch(() => { geoCache.set(cc, 'error'); rerender(); });
  return 'loading';
}

// ---------- helpers ----------
let D: NDict = NDICT.ko; let L: Lang = 'ko';
const isKo = () => L === 'ko';
const num = (v: number, d = 1) => v.toLocaleString(isKo() ? 'ko-KR' : 'en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
const cname = (cc: string) => (isKo() ? COUNTRY_NAMES[cc].ko : COUNTRY_NAMES[cc].en);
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
  return `<div class="step-head"><div class="step-meta"><span class="step-count">${D.stepCount(N.step, D.steps.length - 1)}</span></div><h1 class="step-title">${D.steps[N.step]}</h1><p class="step-desc">${D.stepDesc[N.step]}</p></div>`;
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
  return `${head()}<div class="notice">${D.intro} ${D.roundNote}</div>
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
    if (!p.hits.length) {
      const nr = p.nearest ? ds.areas.find((a) => a.name === p.nearest!.name) : undefined;
      return `<div>${D.loc.paNone}${p.nearest && nr ? `<div class="cell-help">${esc(D.loc.paNearest(paName(nr), num(p.nearest.distanceKm)))}</div>` : ''}</div>`;
    }
    return `<ul class="plain">${p.hits.map((h) => `<li data-pa="${esc(h.id)}" data-prox="${h.proximity}"><span class="st st--${h.proximity === 'inside' ? 'bad' : 'partial'}">${D.loc.prox[h.proximity]}</span> ${esc(paName(h))}${h.proximity !== 'inside' ? ` · ${num(h.distanceKm)} km` : ''}</li>`).join('')}</ul>`;
  }).join('');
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
  const pa = geo.protected.length ? geo.protected.map((d) => `<div>${esc(D.loc.cov.screened(dsTitle(d)))}</div>`).join('') : `<div>${D.loc.cov.notScreened}</div>`;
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
  const pas = geo.protected.flatMap((ds) => ds.areas).filter((a) => bboxDistanceKm(lon0, lat0, a.bbox) <= reach).map((a) => `<path d="${a.rings.map((rg) => ringPath(rg, lon0, lat0)).join('')}" class="m-pa"><title>${esc(paName(a))}</title></path>`).join('');
  const name = s.name || D.sites.siteLabel(idx + 1); const tid = `nmap-t-${idx}`;
  return `<figure class="nmap"><svg viewBox="${-W} ${-W} ${2 * W} ${2 * W}" role="img" aria-labelledby="${tid}" class="nmap__svg" data-map="${idx}">
    <title id="${tid}">${esc(D.loc.mapAria(name, 2 * W))}</title>
    <rect x="${-W}" y="${-W}" width="${2 * W}" height="${2 * W}" class="m-bg"/>${pas}${adm}
    <circle r="5" class="m-ring"/><circle r="1" class="m-ring"/><circle r="0.28" class="m-site"/>
    <g class="m-scale"><line x1="${-W + 0.6}" y1="${W - 0.8}" x2="${-W + 5.6}" y2="${W - 0.8}"/><text x="${-W + 0.6}" y="${W - 1.3}">${D.loc.scale(5)}</text></g></svg>
    <figcaption class="src"><span class="lgd lgd--site">${D.loc.legend.site}</span> <span class="lgd lgd--pa">${D.loc.legend.pa}</span> <span class="lgd lgd--adm">${D.loc.legend.adm}</span> <span class="lgd lgd--ring">${D.loc.legend.ring}</span></figcaption></figure>`;
}

function externalLinks(countries: string[]): string {
  const item = (x: any) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a> — ${esc(isKo() ? x.why : x.whyEn)} <span class="src">(${esc(x.terms)})</span></li>`;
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
  const disclaimers = countries.flatMap((c) => { const g = geoCache.get(c); return typeof g === 'object' ? g.protected.map((d) => `<li>${esc(dsTitle(d))}: ${esc(isKo() ? d.disclaimer ?? '' : d.disclaimerEn ?? '')} ${esc(isKo() ? d.coverage : d.coverageEn ?? d.coverage)}</li>`) : []; });
  return `${head()}
    <section class="card nsec"><h2>${D.loc.h}</h2><div class="table-wrap"><table class="table" id="locate-table"><thead><tr><th scope="col">${D.loc.th.site}</th><th scope="col">${D.loc.th.basis}</th><th scope="col">${D.loc.th.adm1}</th><th scope="col">${D.loc.th.pa}</th><th scope="col">${D.loc.th.water}</th><th scope="col">${D.loc.th.cov}</th></tr></thead><tbody>${body}</tbody></table></div>
    <p class="src">${D.loc.bands}</p>
    <details class="criteria"><summary>${D.loc.scarceRule}</summary><p class="small">${esc(isKo() ? AQ.waterScarceRule.text : AQ.waterScarceRule.textEn)}</p><ul class="small">${AQ.waterScarceRule.refs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>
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
  return `<tr><th scope="row"><label for="${id}">${esc(label)}</label></th><td><select id="${id}" data-nchk="${esc(siteId)}" data-key="${esc(key)}">${Object.entries(D.chk.rel).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`;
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

const VIEWS = [() => '', viewSites, viewLocate, viewCheck];

export function natureNav(lang: Lang): string {
  L = lang; D = NDICT[lang];
  const fb = lang === 'ja' || lang === 'zh' ? ' lang="en"' : '';
  return D.steps.slice(1).map((s, i) => `<button${fb} class="steptab ${N.step === i + 1 ? 'is-active' : ''} ${N.step > i + 1 ? 'is-done' : ''}" data-ngo="${i + 1}" ${N.step === i + 1 ? 'aria-current="step"' : ''}><span class="steptab__n">${N.step > i + 1 ? '✓' : i + 1}</span>${s}</button>`).join('');
}
export function natureView(lang: Lang): string {
  L = lang; D = NDICT[lang];
  N.step = Math.min(D.steps.length - 1, Math.max(1, N.step));
  const prev = N.step > 1 ? `<button class="btn" data-ngo-rel="-1">${esc(D.steps[N.step - 1])}</button>` : '<span></span>';
  const next = N.step < D.steps.length - 1 ? `<button class="btn btn--primary" data-ngo-rel="1">${esc(D.steps[N.step + 1])}</button>` : '';
  const fallback = lang === 'ja' || lang === 'zh' ? ' lang="en"' : '';
  return `<div class="main"${fallback}><div class="view">${VIEWS[N.step]()}</div><div class="pager no-print">${prev}${next}</div></div>`;
}
export const natureStepsLabel = (lang: Lang) => NDICT[lang].stepsNav;

// ---------- events ----------
let encoreMsg = '';
export function natureClick(t: HTMLButtonElement): boolean {
  const act = t.dataset.nact;
  if (t.dataset.ngo) N.step = +t.dataset.ngo;
  else if (t.dataset.ngoRel) N.step = Math.min(D.steps.length - 1, Math.max(1, N.step + +t.dataset.ngoRel));
  else if (act === 'add-site') { const c = N.sites[N.sites.length - 1]?.country ?? (isKo() ? 'KR' : 'UK'); N.sites.push({ id: `n${Date.now()}${N.sites.length}`, name: D.sites.newName(N.sites.length + 1), country: c }); }
  else if (act === 'del-site') { const s = N.sites.splice(+t.dataset.i!, 1)[0]; if (s) delete N.checklist[s.id]; }
  else if (act === 'encore-load') { (document.getElementById('encore-input') as HTMLInputElement).click(); return true; }
  else if (act === 'encore-clear') { N.encore = []; encoreMsg = ''; }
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
  if (el.dataset.nchk !== undefined) {
    const id = el.dataset.nchk, key = el.dataset.key!; const m = (N.checklist[id] ??= {});
    if (el.value === 'yes' || el.value === 'no') m[key] = el.value; else delete m[key];
    save(); return true;
  }
  return false;
}

/** Reads a user-selected ENCORE CSV/XLSX on the device. */
export async function natureEncoreFile(f: File): Promise<void> {
  encoreMsg = '';
  try {
    const sheets = /\.xlsx$/i.test(f.name) ? await readXlsx(new Uint8Array(await f.arrayBuffer())) : [{ name: '', rows: parseCsv(await f.text()) }];
    let added = 0;
    for (const sh of sheets) {
      const hint = /pressure|impact/i.test(`${f.name} ${sh.name}`) ? 'pressure' : /depend/i.test(`${f.name} ${sh.name}`) ? 'dependency' : undefined;
      const t = interpretEncore(sh.rows, hint);
      if (!t || !t.records.length) continue;
      N.encore.push({ name: sh.name && sheets.length > 1 ? `${f.name} · ${sh.name}` : f.name, kind: t.kind, layout: t.layout, records: t.records }); added++;
    }
    if (!added) encoreMsg = D.chk.encoreBad(f.name);
  } catch { encoreMsg = D.chk.encoreBad(f.name); }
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
