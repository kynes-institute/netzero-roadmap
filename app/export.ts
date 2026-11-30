import writeXlsxFile from 'write-excel-file';
import type { Dict } from './i18n.ts';
import { toCsv } from '../src/core/index.ts';
import type { LedgerRow, PrecheckItem, QuestionnaireDef, QuestionnaireRow, SbtiCriteriaSet } from '../src/core/index.ts';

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

export function downloadCsv(S: any, r: Calc, T: Dict, name: string, version: string, fp = '') {
  const c = T.csv;
  const rows: (string | number)[][] = [[c.item, c.value, c.unit, c.basis]];
  rows.push([c.company, S.company.name, '', ''], [c.baseYear, S.company.baseYear, '', '']);
  rows.push([c.s1, r1(r.em.scope1), 'tCO2e', c.s1b], [c.s2, r1(r.em.scope2), 'tCO2e', c.s2b], [c.total, r1(r.em.total), 'tCO2e', '']);
  for (const l of r.em.lines) rows.push([c.src(l.label), r1(l.tco2e), 'tCO2e', `${l.amount} ${l.unit}; ${l.source.title}`]);
  if (r.target) {
    rows.push([c.ruleBasis, 'SBTi SME', '', r.target.confirmed ? '' : c.toConfirm]);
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
  const blob = (await writeXlsxFile(data as any, { sheets })) as unknown as Blob;
  save(blob, name);
}

interface LedgerInfo { meta: string; fp: string; total: number }
const ledgerHeader = (T: Dict) => { const th = T.lg.th; return [th.src, th.id, th.scope, th.qty, T.csv.unit, th.factor, th.profile, th.gwp, th.status, th.source, th.url, th.formula, th.t]; };
const ledgerRow = (l: LedgerRow, T: Dict) => [l.label, l.factorId, `Scope ${l.scope}`, l.quantity, l.unit, `${l.factorValue} ${l.factorUnit}`, l.profile, l.gwp, T.status[l.factorStatus] ?? l.factorStatus, `${l.sourceTitle} (${l.sourceVersion})`, l.sourceUrl, l.formula, l.tco2e];

/** Calculation-basis sheet: one row per emission line plus the reproducibility code. */
export function ledgerSheet(rows: LedgerRow[], T: Dict, info: LedgerInfo): Sheet {
  return { name: T.csv.sheets[3], rows: [
    [H(T.lg.title)], [V(info.meta)], [H(T.fp.label), V(info.fp), V('SHA-256')], [],
    ledgerHeader(T).map(H),
    ...rows.map((l) => ledgerRow(l, T).map(V)),
    [H(T.csv.total), null, null, null, null, null, null, null, null, null, null, null, { value: info.total, fontWeight: 'bold' }],
  ] };
}

export function ledgerCsv(rows: LedgerRow[], T: Dict, info: LedgerInfo): string {
  return toCsv([[T.lg.title], [info.meta], [T.fp.label, info.fp, 'SHA-256'], [], ledgerHeader(T), ...rows.map((l) => ledgerRow(l, T)), [T.csv.total, '', '', '', '', '', '', '', '', '', '', '', info.total]]);
}

/** One questionnaire mapping: source document reference on top, then field id, name, value, unit, status, reference. */
export function questionnaireSheet(def: QuestionnaireDef, rows: QuestionnaireRow[], T: Dict, lang: 'ko' | 'en', fp: string): Cell[][] {
  const th = T.q.th;
  return [
    [H(lang === 'en' ? def.titleEn : def.title)],
    [V(T.q.source), V(`${def.source.title} (${def.source.version ?? ''})`)], [null, V(def.source.url)],
    [V(T.fp.label), V(fp)], [],
    [th.id, th.name, th.value, th.unit, th.status, th.ref, th.note].map(H),
    ...rows.map((r) => [V(r.id + (r.idVerified ? '' : ` [${T.q.unverifiedId}]`)), V(r.name), V(r.value), V(r.unit), V(T.q.status[r.status]), V(r.ref), V(r.note)]),
  ];
}

export function precheckSheet(items: PrecheckItem[], T: Dict, lang: 'ko' | 'en', set: SbtiCriteriaSet, subLabel: (id: string) => string): Cell[][] {
  const th = T.sb.th;
  const out: Cell[][] = [[H(T.sb.h)], [V(T.sb.hint)], ...Object.values(set.sources).map((s) => [V(T.q.source), V(`${s.title} (${s.version ?? ''})`), V(s.url)]), [], [th.c, th.s, th.o, th.r].map(H)];
  for (const it of items) {
    out.push([V(lang === 'en' ? it.labelEn : it.label), V(T.sb.status[it.status]), V(it.observed), V(it.ref)]);
    for (const s of it.sub ?? []) out.push([V(`  – ${subLabel(s.id)}`), V(T.sb.status[s.status]), V(s.observed), null]);
  }
  return out;
}
