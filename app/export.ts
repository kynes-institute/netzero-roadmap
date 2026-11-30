/** The XLSX writer (with its ZIP library) is loaded on the first Excel export, not with the page. */
const xlsxWriter = async () => (await import('write-excel-file')).default;
import type { Dict, Lang } from './i18n.ts';
import { toCsv, pickLang } from '../src/core/index.ts';
import type { LedgerRow, PrecheckItem, QuestionnaireDef, QuestionnaireRow, SbtiCriteriaSet, MarketBasedResult, EnergyBreakdown, Scope3Result, Scope3Line, Scope3Category } from '../src/core/index.ts';

type Cell = { value: string | number; fontWeight?: 'bold'; wrap?: boolean } | null;
export interface Sheet { name: string; rows: Cell[][] }
const H = (v: string): Cell => ({ value: v, fontWeight: 'bold' });
const V = (v: string | number | null | undefined): Cell => (v === null || v === undefined || v === '' ? null : { value: v });

type Calc = { em: { lines: { label: string; scope: number; amount: number; unit: string; tco2e: number; source: { title: string; url: string }; factorStatus: string }[]; scope1: number; scope2: number; total: number };
  target: { baseYear: number; targetYear: number; reductionPct: number; targetEmissions: number; confirmed: boolean } | null;
  path: { points: { year: number; targetPath: number; plannedPath: number }[]; gapT: number } | null; nearGap: number };

function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Flat key-value CSV that maps onto typical customer questionnaire items. */
export function downloadText(text: string, type: string, name: string) { save(new Blob([text], { type }), name); }

export function downloadCsv(S: any, r: Calc, T: Dict, name: string, version: string, fp = '', scope2Market?: number, s3?: Scope3Result) {
  const c = T.csv;
  const rows: (string | number)[][] = [[c.item, c.value, c.unit, c.basis]];
  rows.push([c.company, S.company.name, '', ''], [c.baseYear, S.company.baseYear, '', '']);
  rows.push([c.s1, r1(r.em.scope1), 'tCO2e', c.s1b], [c.s2, r1(r.em.scope2), 'tCO2e', c.s2b]);
  if (scope2Market !== undefined) rows.push([c.s2m, r1(scope2Market), 'tCO2e', c.s2mb]);
  rows.push([c.total, r1(r.em.total), 'tCO2e', '']);
  for (const l of r.em.lines) rows.push([c.src(l.label), r1(l.tco2e), 'tCO2e', `${l.amount} ${l.unit}; ${l.source.title}`]);
  if (s3 && s3.lines.length) {
    rows.push([c.s3, r1(s3.total), 'tCO2e', c.s3b]);
    for (const k of s3.categories.filter((x) => x.tco2e !== null)) rows.push([c.s3cat(k.category), r1(k.tco2e!), 'tCO2e', k.methods.join(', ')]);
  }
  if (r.target) {
    rows.push([c.ruleBasis, S.ruleLabel ?? 'SBTi SME', '', r.target.confirmed ? '' : c.toConfirm]);
    rows.push([c.target, c.targetText(r.target.baseYear, r.target.targetYear, r.target.reductionPct), '', ''], [c.targetE, r1(r.target.targetEmissions), 'tCO2e', '']);
  }
  if (r.path) rows.push([c.gap, r1(r.nearGap), 'tCO2e', c.gapB]);
  rows.push([c.tool, `KYNES Net-Zero Roadmap v${version}`, '', 'https://github.com/kynes-institute/netzero-roadmap']);
  if (fp) rows.push([T.fp.label, fp, '', 'SHA-256']);
  save(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), name);
}

export async function downloadXlsx(S: any, r: Calc, T: Dict, name: string, extra: Sheet[] = []) {
  const th = T.rp.th;
  const emissions = [[H(th.src), H(th.scope), H(th.act), H(T.csv.unit), H('tCO2e'), H(th.fsrc), H(T.csv.status)],
    ...r.em.lines.map((l) => [{ value: l.label }, { value: `Scope ${l.scope}` }, { value: l.amount }, { value: l.unit }, { value: l.tco2e }, { value: l.source.title }, { value: T.status[l.factorStatus] ?? l.factorStatus }]),
    [H(T.csv.total), null, null, null, { value: r.em.total, fontWeight: 'bold' as const }, null, null]];
  const measures = [[H(th.m), H(th.start), H(th.red), H(th.capex('')), H(th.saving(''))],
    ...S.measures.map((m: any) => [{ value: m.name }, { value: m.startYear }, { value: m.reductionT }, { value: m.capex }, { value: m.saving }])];
  const path = [[H(T.csv.year), H(T.csv.tpath), H(T.csv.ppath)], ...(r.path?.points ?? []).map((p) => [{ value: p.year }, { value: p.targetPath }, { value: p.plannedPath }])];
  const [ledger, ...rest] = extra;
  const data = [emissions, measures, path, ...(ledger ? [ledger.rows] : []), ...rest.map((x) => x.rows)];
  const sheets = [...T.csv.sheets.slice(0, ledger ? 4 : 3), ...rest.map((x) => x.name)];
  const blob = (await (await xlsxWriter())(data as any, { sheets })) as unknown as Blob;
  save(blob, name);
}

/** Workbook with the given sheets (used by the Nature report). */
export async function downloadWorkbook(sheets: Sheet[], name: string) {
  const blob = (await (await xlsxWriter())(sheets.map((x) => x.rows) as any, { sheets: sheets.map((x) => x.name) })) as unknown as Blob;
  save(blob, name);
}

interface LedgerInfo { meta: string; fp: string; total: number; s3?: Scope3Line[]; s3Total?: number }
const ledgerHeader = (T: Dict) => { const th = T.lg.th; return [th.src, th.id, th.scope, th.qty, T.csv.unit, th.factor, th.profile, th.gwp, th.status, th.source, th.url, th.formula, th.t]; };
const ledgerRow = (l: LedgerRow, T: Dict) => [l.label, l.factorId, `Scope ${l.scope}`, l.quantity, l.unit, `${l.factorValue} ${l.factorUnit}`, l.profile, l.gwp, T.status[l.factorStatus] ?? l.factorStatus, `${l.sourceTitle} (${l.sourceVersion})`, l.sourceUrl, l.formula, l.tco2e];
/** Scope 3 line in the ledger layout: the scope column carries the category, the factor-set column the method. */
const s3LedgerRow = (l: Scope3Line, T: Dict) => [l.label, l.factorId, `Scope 3 · ${T.s3.catLabel(l.category)}`, l.amount, l.unit, `${l.factorValue} ${l.factorUnit}`, l.method, l.gwp, T.status[l.status] ?? l.status, `${l.sourceTitle}${l.sourceVersion ? ` (${l.sourceVersion})` : ''}${l.ref ? `; ${l.ref}` : ''}`, l.sourceUrl, l.formula, l.tco2e];

/** Calculation-basis sheet: one row per emission line plus the reproducibility code. */
export function ledgerSheet(rows: LedgerRow[], T: Dict, info: LedgerInfo): Sheet {
  return { name: T.csv.sheets[3], rows: [
    [H(T.lg.title)], [V(info.meta)], [H(T.fp.label), V(info.fp), V('SHA-256')], [],
    ledgerHeader(T).map(H),
    ...rows.map((l) => ledgerRow(l, T).map(V)),
    [H(T.csv.total), null, null, null, null, null, null, null, null, null, null, null, { value: info.total, fontWeight: 'bold' }],
    ...(info.s3?.length ? [[], [H(T.s3.ledgerH)], ...info.s3.map((l) => s3LedgerRow(l, T).map(V)), [H(T.s3.total), null, null, null, null, null, null, null, null, null, null, null, { value: info.s3Total ?? 0, fontWeight: 'bold' as const }]] : []),
  ] };
}

export function ledgerCsv(rows: LedgerRow[], T: Dict, info: LedgerInfo): string {
  const s3 = info.s3?.length ? [[], [T.s3.ledgerH], ...info.s3.map((l) => s3LedgerRow(l, T)), [T.s3.total, '', '', '', '', '', '', '', '', '', '', '', info.s3Total ?? 0]] : [];
  return toCsv([[T.lg.title], [info.meta], [T.fp.label, info.fp, 'SHA-256'], [], ledgerHeader(T), ...rows.map((l) => ledgerRow(l, T)), [T.csv.total, '', '', '', '', '', '', '', '', '', '', '', info.total], ...s3]);
}

/** One questionnaire mapping: source document reference on top, then field id, name, value, unit, status, reference. */
export function questionnaireSheet(def: QuestionnaireDef, rows: QuestionnaireRow[], T: Dict, lang: Lang, fp: string): Cell[][] {
  const th = T.q.th;
  return [
    [H(pickLang(def, 'title', lang) ?? def.title)],
    [V(T.q.source), V(`${def.source.title} (${def.source.version ?? ''})`)], [null, V(def.source.url)],
    ...(def.context ?? []).map((c) => [V(T.q.context), V(pickLang(c, 'text', lang) ?? c.text), V(c.url)]),
    [V(T.fp.label), V(fp)], [],
    [th.id, th.name, th.value, th.unit, th.status, th.ref, th.note].map(H),
    ...rows.map((r) => [V(r.id + (r.idVerified ? '' : ` [${T.q.unverifiedId}]`)), V(r.name), V(r.value), V(r.unit), V(T.q.status[r.status]), V(r.ref), V(r.note)]),
  ];
}

export function precheckSheet(items: PrecheckItem[], T: Dict, lang: Lang, set: SbtiCriteriaSet, subLabel: (id: string) => string): Cell[][] {
  const th = T.sb.th;
  const out: Cell[][] = [[H(T.sb.h)], [V(T.sb.hint)], ...Object.values(set.sources).map((s) => [V(T.q.source), V(`${s.title} (${s.version ?? ''})`), V(s.url)]), [], [th.c, th.s, th.o, th.r].map(H)];
  for (const it of items) {
    out.push([V(pickLang(it, 'label', lang) ?? it.label), V(T.sb.status[it.status]), V(it.observed), V(it.ref)]);
    for (const s of it.sub ?? []) out.push([V(`  – ${subLabel(s.id)}`), V(T.sb.status[s.status]), V(s.observed), null]);
  }
  return out;
}

/** Scope 2 market-based sheet: totals, the instrument register with status and checks, the formula per line and the disclosures. */
export function instrumentSheet(m: MarketBasedResult, T: Dict, typeLabel: (t: string) => string, notes: string[]): Sheet {
  const t = T.s2.th;
  return { name: T.csv.sheets[4], rows: [
    [H(T.s2.h)], [V(T.s2.loc), V(m.scope2Location), V('tCO2e')], [V(T.s2.mkt), V(m.scope2Market), V('tCO2e')],
    [V(T.s2.grid), V(m.gridMWh), V('MWh')], [V(T.s2.covered), V(m.claimedMWh), V('MWh')], [V(T.s2.onsite), V(m.onsiteRenewableMWh), V('MWh')], [],
    [t.type, t.mwh, t.vintage, t.ref, t.status, t.claimed, t.flags, t.note].map(H),
    ...m.instruments.map((r) => [V(typeLabel(r.type)), V(r.mwh), V(r.vintage), V(r.ref), V(T.s2.status[r.status]), V(r.claimedMWh), V(r.flags.map((f) => T.s2.flags[f]).join('; ')), V(r.note)]),
    [], [H(T.s2.ledgerH)], ...m.ledger.map((l) => [V(l.label), V(l.factorId), V(l.formula), V(l.tco2e)]),
    [], ...notes.map((x) => [V(x)]),
  ] };
}

/** Energy sheet (VSME B3 para 29 layout) with the conversion formula per source. */
export function energySheet(e: EnergyBreakdown, T: Dict, sources: string[]): Sheet {
  const t = T.ener;
  const row = (label: string, r: { renewable: number | null; nonRenewable: number | null; total: number | null }) => [V(label), r.renewable === null ? V(t.na) : V(r.renewable), r.nonRenewable === null ? V(t.na) : V(r.nonRenewable), r.total === null ? V(t.na) : V(r.total)];
  return { name: T.csv.sheets[5], rows: [
    [H(t.h)], [V(t.hint)], [], [t.th.item, t.th.ren, t.th.non, t.th.total].map(H),
    row(t.elec, e.electricity), row(t.fuels, e.fuels), row(t.total, e.total), [],
    [H(t.ledgerH)], ...e.rows.filter((r) => r.formula).map((r) => [V(r.factorId), V(r.formula), V(r.mwh)]),
    [], ...sources.map((x) => [V(t.src), V(x)]),
  ] };
}

/** Scope 3 sheet: screening table for all 15 categories (relevance, reason, calculated tCO2e, methods, checks), then the lines. */
export function scope3Sheet(r: Scope3Result, cats: Scope3Category[], T: Dict, lang: Lang, notes: string[]): Sheet {
  const t = T.s3.th;
  const cat = (n: number) => cats.find((c) => c.n === n)!;
  return { name: T.s3.sheet, rows: [
    [H(T.s3.screenH)], ...notes.map((x) => [V(x)]), [],
    [t.n, t.name, t.desc, t.rel, t.reason, t.t, t.method, t.flags].map(H),
    ...r.categories.map((c) => [V(c.category), V(pickLang(cat(c.category), 'name', lang) ?? ''), V(pickLang(cat(c.category), 'description', lang) ?? ''), V(T.s3.rel[c.relevance]), V(c.reason), V(c.tco2e), V(c.methods.join(', ')), V(c.flags.map((f) => T.s3.flags[f]).join('; '))]),
    [H(T.s3.total), null, null, null, null, { value: r.total, fontWeight: 'bold' }, null, null],
    [], [H(T.s3.ledgerH)],
    [T.s3.ath.cat, T.lg.th.src, T.lg.th.id, T.lg.th.qty, T.csv.unit, T.lg.th.factor, T.lg.th.gwp, T.lg.th.status, T.lg.th.source, T.lg.th.url, T.lg.th.formula, 'tCO2e'].map(H),
    ...r.lines.map((l) => [V(l.category), V(l.label), V(l.factorId), V(l.amount), V(l.unit), V(`${l.factorValue} ${l.factorUnit}`), V(l.gwp), V(T.status[l.status] ?? l.status), V(`${l.sourceTitle}${l.sourceVersion ? ` (${l.sourceVersion})` : ''}${l.ref ? `; ${l.ref}` : ''}`), V(l.sourceUrl), V(l.formula), V(l.tco2e)]),
  ] };
}
