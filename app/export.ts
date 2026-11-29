import writeXlsxFile from 'write-excel-file';

type Calc = { em: { lines: { label: string; scope: number; amount: number; unit: string; tco2e: number; source: { title: string; url: string }; factorStatus: string }[]; scope1: number; scope2: number; total: number };
  target: { baseYear: number; targetYear: number; reductionPct: number; targetEmissions: number; confirmed: boolean } | null;
  path: { points: { year: number; targetPath: number; plannedPath: number }[]; gapT: number } | null };

function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const slug = (s: any) => (s.company.name || 'company').replace(/[^\p{L}\p{N}]+/gu, '_');

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Flat key-value CSV that maps onto typical customer questionnaire items. */
export function downloadCsv(S: any, r: Calc) {
  const rows: (string | number)[][] = [['항목', '값', '단위', '근거']];
  rows.push(['회사명', S.company.name, '', '']);
  rows.push(['기준연도', S.company.baseYear, '', '']);
  rows.push(['Scope 1 배출량', r1(r.em.scope1), 'tCO2e', '연료·냉매 × 국가 계수']);
  rows.push(['Scope 2 배출량(위치 기반)', r1(r.em.scope2), 'tCO2e', '전력 × 국가 전력 배출계수']);
  rows.push(['Scope 1·2 합계', r1(r.em.total), 'tCO2e', '']);
  for (const l of r.em.lines) rows.push([`배출원: ${l.label}`, r1(l.tco2e), 'tCO2e', `${l.amount} ${l.unit}; ${l.source.title}`]);
  if (r.target) {
    rows.push(['감축목표 기준', 'SBTi 중소기업 트랙 단기 목표', '', r.target.confirmed ? '' : '감축률 확인 필요']);
    rows.push(['감축목표', `${r.target.baseYear}년 대비 ${r.target.targetYear}년 ${r.target.reductionPct}% 감축`, '', '']);
    rows.push(['목표연도 배출량', r1(r.target.targetEmissions), 'tCO2e', '']);
  }
  if (r.path) rows.push(['목표연도 격차', r1(r.path.gapT), 'tCO2e', '로드맵 이행 시']);
  rows.push(['산정 도구', 'KYNES 감축 로드맵 v0.1', '', 'https://github.com/kynes-institute/netzero-roadmap-kr']);
  const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  save(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${slug(S)}_탄소자료.csv`);
}

export async function downloadXlsx(S: any, r: Calc) {
  const H = (v: string) => ({ value: v, fontWeight: 'bold' as const });
  const emissions = [[H('배출원'), H('범위'), H('활동량'), H('단위'), H('tCO2e'), H('계수 출처'), H('확인 상태')],
    ...r.em.lines.map((l) => [{ value: l.label }, { value: `Scope ${l.scope}` }, { value: l.amount }, { value: l.unit }, { value: l.tco2e }, { value: l.source.title }, { value: l.factorStatus }]),
    [H('합계'), null, null, null, { value: r.em.total, fontWeight: 'bold' as const }, null, null]];
  const measures = [[H('감축수단'), H('시작연도'), H('감축량(t/년)'), H('투자비(만원)'), H('연간 절감(만원)')],
    ...S.measures.map((m: any) => [{ value: m.name }, { value: m.startYear }, { value: m.reductionT }, { value: m.capexMan }, { value: m.savingMan }])];
  const path = [[H('연도'), H('목표 경로(tCO2e)'), H('이행 경로(tCO2e)')], ...(r.path?.points ?? []).map((p) => [{ value: p.year }, { value: p.targetPath }, { value: p.plannedPath }])];
  const blob = await writeXlsxFile([emissions, measures, path] as any, { sheets: ['배출 현황', '감축수단', '로드맵'] }) as unknown as Blob;
  save(blob, `${slug(S)}_감축로드맵.xlsx`);
}
