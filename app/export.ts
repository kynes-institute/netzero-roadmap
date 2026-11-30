import writeXlsxFile from 'write-excel-file';
import type { Dict } from './i18n.ts';

type Calc = { em: { lines: { label: string; scope: number; amount: number; unit: string; tco2e: number; source: { title: string; url: string }; factorStatus: string }[]; scope1: number; scope2: number; total: number };
  target: { baseYear: number; targetYear: number; reductionPct: number; targetEmissions: number; confirmed: boolean } | null;
  path: { points: { year: number; targetPath: number; plannedPath: number }[]; gapT: number } | null; nearGap: number };

function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Flat key-value CSV that maps onto typical customer questionnaire items. */
export function downloadCsv(S: any, r: Calc, T: Dict, name: string, version: string) {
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
  const csv = '\uFEFF' + rows.map((row) => row.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  save(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name);
}

export async function downloadXlsx(S: any, r: Calc, T: Dict, name: string) {
  const H = (v: string) => ({ value: v, fontWeight: 'bold' as const });
  const th = T.rp.th;
  const emissions = [[H(th.src), H(th.scope), H(th.act), H(T.csv.unit), H('tCO2e'), H(th.fsrc), H(T.csv.status)],
    ...r.em.lines.map((l) => [{ value: l.label }, { value: `Scope ${l.scope}` }, { value: l.amount }, { value: l.unit }, { value: l.tco2e }, { value: l.source.title }, { value: T.status[l.factorStatus] ?? l.factorStatus }]),
    [H(T.csv.total), null, null, null, { value: r.em.total, fontWeight: 'bold' as const }, null, null]];
  const measures = [[H(th.m), H(th.start), H(th.red), H(th.capex('')), H(th.saving(''))],
    ...S.measures.map((m: any) => [{ value: m.name }, { value: m.startYear }, { value: m.reductionT }, { value: m.capex }, { value: m.saving }])];
  const path = [[H(T.csv.year), H(T.csv.tpath), H(T.csv.ppath)], ...(r.path?.points ?? []).map((p) => [{ value: p.year }, { value: p.targetPath }, { value: p.plannedPath }])];
  const blob = (await writeXlsxFile([emissions, measures, path] as any, { sheets: T.csv.sheets })) as unknown as Blob;
  save(blob, name);
}
