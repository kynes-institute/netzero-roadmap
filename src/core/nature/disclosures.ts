/**
 * LEAP Prepare: the 14 TNFD recommended disclosures (Recommendations, Figure 22, October 2026), what the tool's
 * outputs cover for each, and draft wording built from the inputs by fixed templates (no generated text).
 * Parts the tool cannot support are marked "[작성 필요 …]" / "[To be written: …]".
 */
import type { RegisterEntry, RoCategory } from './assess.ts';
import { summariseRegister } from './assess.ts';
import type { MetricRow, MetricStatus } from './metrics.ts';

export type Coverage = 'locate' | 'evaluate' | 'assess' | 'metrics';
export type DisclosureStatus = 'edited' | 'draft' | 'missing';
export const DISCLOSURE_IDS = ['GOV-A', 'GOV-B', 'GOV-C', 'STR-A', 'STR-B', 'STR-C', 'STR-D', 'RIM-A(i)', 'RIM-A(ii)', 'RIM-B', 'RIM-C', 'MT-A', 'MT-B', 'MT-C'] as const;

/** Tool outputs that inform each disclosure (empty = not covered by the tool). */
export const DISCLOSURE_COVERAGE: Record<string, Coverage[]> = {
  'GOV-A': [], 'GOV-B': [], 'GOV-C': [],
  'STR-A': ['evaluate', 'assess'], 'STR-B': ['assess'], 'STR-C': [], 'STR-D': ['locate', 'evaluate'],
  'RIM-A(i)': ['locate', 'evaluate', 'assess'], 'RIM-A(ii)': [], 'RIM-B': ['assess'], 'RIM-C': [],
  'MT-A': ['metrics'], 'MT-B': ['metrics'], 'MT-C': [],
};

export interface DraftSite {
  id: string; name: string;
  /** Closest protected-area hit from the Locate step (null = none within 5 km or not screened). */
  protectedHit: { name: string; proximity: 'inside' | 'within1km' | 'within5km' } | null;
  protectedScreened: boolean;
  waterScarce: boolean | null;
  /** Priority items from the Evaluate step, by kind. */
  priorities: { dependency: number; pressure: number };
}
export interface DraftContext {
  lang: 'ko' | 'en';
  company: string;
  year?: number;
  sites: DraftSite[];
  register: RegisterEntry[];
  categories: RoCategory[];
  categoryName: (id: string) => string;
  horizons: { short?: string; medium?: string; long?: string };
  metrics: MetricRow[];
  metricName: (id: string) => string;
  encoreUsed: boolean;
  /** Dataset names used for the sensitive-location screening. */
  screeningData: string[];
}
export interface DisclosureDraft { id: string; coverage: Coverage[]; status: Exclude<DisclosureStatus, 'edited'>; text: string }

const W = {
  ko: {
    todo: (s: string) => `[작성 필요: ${s}]`,
    gov: {
      'GOV-A': '이사회 또는 위원회가 자연 관련 의존·영향·위험·기회를 보고받는 절차와 빈도, 전략·예산·위험관리 정책 검토에서 이를 고려하는 방식',
      'GOV-B': '자연 관련 사항을 평가·관리하는 경영진의 역할, 책임 부서와 보고 체계',
      'GOV-C': '원주민, 지역사회, 영향받는 이해관계자에 관한 인권 정책과 참여 활동, 이사회·경영진의 감독',
    } as Record<string, string>,
    notTool: '이 항목은 이 도구의 입력으로 작성하지 않습니다.',
    scope: (c: string, n: number, y?: number) => `이 보고서는 ${c ? `${c}의 ` : ''}직접 운영 사업장 ${n}곳을 대상으로${y ? ` ${y}년 기준` : ''} TNFD LEAP 접근법에 따라 자연 관련 의존·영향과 위험·기회를 검토했습니다.`,
    priorities: (d: number, p: number) => `우선 의존·영향으로 생태계서비스 의존 ${d}건과 영향 동인 ${p}건을 식별했습니다.`,
    regCount: (r: number, ph: number, tr: number, sy: number, o: number) => `위험 ${r}건(물리적 ${ph}건, 전환 ${tr}건, 시스템 ${sy}건)과 기회 ${o}건을 등록했습니다.`,
    byHorizon: (s: number, m: number, l: number, u: number) => `기간별로는 단기 ${s}건, 중기 ${m}건, 장기 ${l}건${u ? `, 미정 ${u}건` : ''}입니다.`,
    horizonDef: (s: string, m: string, l: string) => `기간 정의: 단기 ${s}, 중기 ${m}, 장기 ${l}.`,
    horizonTodo: '단기·중기·장기의 기간 정의',
    noRegister: '위험·기회 등록부에 항목이 없습니다.',
    entry: (type: string, cat: string, d: string, sites: string, h: string, li: string, mg: string) => `- [${type}·${cat}] ${d} (사업장: ${sites}; 기간: ${h}; 가능성: ${li}; 영향 규모: ${mg})`,
    type: { risk: '위험', opportunity: '기회' } as Record<string, string>,
    horizon: { short: '단기', medium: '중기', long: '장기', unknown: '미정' } as Record<string, string>,
    qual: { high: '높음', medium: '중간', low: '낮음', unknown: '미판단' } as Record<string, string>,
    allSites: '해당 사업장 없음',
    strB: '등록부의 위험·기회별 대응은 다음과 같습니다.',
    strBTodo: '사업 모델, 가치사슬, 전략, 재무 계획에 미친 영향과 전환 계획·분석',
    response: (d: string, r: string) => `- ${d}: ${r}`,
    strC: '시나리오를 고려한 전략의 회복력(사용한 시나리오, 기간, 주요 결과)',
    strD: (k: number, n: number) => `이 도구의 선별 기준에 따라 민감 지역 후보에 해당하는 사업장은 ${n}곳 중 ${k}곳입니다.`,
    sensSite: (name: string, parts: string[]) => `- ${name}: ${parts.join('; ')}`,
    prox: { inside: '내부', within1km: '1 km 이내', within5km: '5 km 이내' } as Record<string, string>,
    paHit: (pa: string, prox: string) => `보호지역 ${pa} ${prox}`,
    water: '물 스트레스 높음 이상(Aqueduct 4.0)',
    material: (names: string) => `중대 지역 후보(우선 의존·영향이 있는 사업장): ${names}.`,
    materialNone: '우선 의존·영향이 표시된 사업장이 없습니다.',
    strDMethod: (ds: string) => `민감 지역 선별에는 ${ds}를 사용했습니다. 보호지역 거리 구간(내부, 1 km 이내, 5 km 이내)과 물 부족 지역 기준(Aqueduct 물 스트레스 높음 이상)은 이 도구의 선별 기준이며 TNFD가 정한 값이 아닙니다.`,
    strDGap: '생물다양성 중요 지역(KBA 등), 생태계 온전성, 업스트림·다운스트림 가치사슬 위치',
    paNotScreened: (names: string) => `보호지역 자료가 번들되지 않아 보호지역을 선별하지 않은 사업장: ${names}.`,
    rimA: (n: number, encore: boolean) => [
      `직접 운영 사업장 ${n}곳에 대해 다음 절차를 거쳤습니다.`,
      '(1) 위치 확인: 사업장 좌표 또는 광역 행정구역을 기준으로 보호지역과의 거리 구간, Aqueduct 4.0 물 스트레스 범주, 광역 행정구역을 확인했습니다.',
      `(2) 의존·영향 평가: ${encore ? '사용자가 불러온 ENCORE 등급 중 매우 높음·높음 항목과 ' : ''}사용자가 관련 있음으로 표시한 항목을 우선 의존·영향으로 정했습니다. 등급은 합산하거나 점수로 바꾸지 않았습니다.`,
      '(3) 위험·기회 진단: TNFD 범주(물리적·전환·시스템 위험, 기회 범주)에 따라 위험·기회를 등록하고, 가능성과 영향 규모를 정성적으로 판단했습니다.',
    ].join('\n'),
    rimAii: '업스트림·다운스트림 가치사슬의 식별·평가·우선순위 절차(이 도구는 직접 운영 사업장만 다룹니다)',
    rimB: '등록부에 적은 관리 대응은 다음과 같습니다.',
    rimBTodo: '관리 절차(완화 위계 적용, 책임 부서, 모니터링 방식)',
    rimC: '자연 관련 위험 절차와 전사 위험관리 절차의 통합 방식',
    mtA: 'TNFD 핵심 위험·기회 지표(C7.0~C7.4)의 작성 상태는 다음과 같습니다.',
    mtB: (c: number, u: number, na: number, nc: number) => `TNFD 핵심 의존·영향 지표의 작성 상태: 계산됨 ${c}개, 사용자 입력 ${u}개, 해당 없음 ${na}개, 미산정 ${nc}개.`,
    mtRow: (id: string, name: string, st: string, extra: string) => `- ${id} ${name}: ${st}${extra ? ` (${extra})` : ''}`,
    mtExplain: '미산정 지표는 보고하지 않은 이유를 설명합니다(준수 또는 설명, 부속서 1 98쪽).',
    mtC: '자연 관련 목표와 그 성과',
    status: { calculated: '계산됨', user: '사용자 입력', 'not-calculated': '미산정', 'not-applicable': '해당 없음' } as Record<MetricStatus, string>,
    locale: 'ko-KR',
  },
  en: {
    todo: (s: string) => `[To be written: ${s}]`,
    gov: {
      'GOV-A': 'how and how often the board or its committees are informed about nature-related dependencies, impacts, risks and opportunities, and how they are considered when reviewing strategy, budgets and risk policies',
      'GOV-B': "management's role in assessing and managing nature-related issues, responsible functions and reporting lines",
      'GOV-C': 'human rights policies and engagement with Indigenous Peoples, Local Communities and affected stakeholders, and oversight by the board and management',
    } as Record<string, string>,
    notTool: 'This item is not built from the inputs of this tool.',
    scope: (c: string, n: number, y?: number) => `This report covers ${n} direct-operation site${n === 1 ? '' : 's'}${c ? ` of ${c}` : ''}${y ? ` for ${y}` : ''}, reviewed for nature-related dependencies, impacts, risks and opportunities following the TNFD LEAP approach.`,
    priorities: (d: number, p: number) => `Priority items identified: ${d} ecosystem service dependencies and ${p} impact drivers.`,
    regCount: (r: number, ph: number, tr: number, sy: number, o: number) => `The register holds ${r} risks (${ph} physical, ${tr} transition, ${sy} systemic) and ${o} opportunities.`,
    byHorizon: (s: number, m: number, l: number, u: number) => `By time horizon: ${s} short, ${m} medium, ${l} long${u ? `, ${u} not set` : ''}.`,
    horizonDef: (s: string, m: string, l: string) => `Time horizons: short ${s}, medium ${m}, long ${l}.`,
    horizonTodo: 'definition of the short, medium and long term',
    noRegister: 'The risk and opportunity register is empty.',
    entry: (type: string, cat: string, d: string, sites: string, h: string, li: string, mg: string) => `- [${type}, ${cat}] ${d} (sites: ${sites}; horizon: ${h}; likelihood: ${li}; magnitude: ${mg})`,
    type: { risk: 'Risk', opportunity: 'Opportunity' } as Record<string, string>,
    horizon: { short: 'short', medium: 'medium', long: 'long', unknown: 'not set' } as Record<string, string>,
    qual: { high: 'high', medium: 'medium', low: 'low', unknown: 'not assessed' } as Record<string, string>,
    allSites: 'no site',
    strB: 'Responses recorded in the register:',
    strBTodo: 'effects on the business model, value chain, strategy and financial planning, and any transition plans or analysis',
    response: (d: string, r: string) => `- ${d}: ${r}`,
    strC: 'resilience of the strategy under different scenarios (scenarios used, time horizons, key insights)',
    strD: (k: number, n: number) => `Under the screening criteria of this tool, ${k} of ${n} sites are candidate sensitive locations.`,
    sensSite: (name: string, parts: string[]) => `- ${name}: ${parts.join('; ')}`,
    prox: { inside: 'inside', within1km: 'within 1 km', within5km: 'within 5 km' } as Record<string, string>,
    paHit: (pa: string, prox: string) => `protected area ${pa}, ${prox}`,
    water: 'baseline water stress High or above (Aqueduct 4.0)',
    material: (names: string) => `Candidate material locations (sites with priority dependencies or impacts): ${names}.`,
    materialNone: 'No site has priority dependencies or impacts marked.',
    strDMethod: (ds: string) => `Sensitive locations were screened with ${ds}. The distance bands (inside, within 1 km, within 5 km) and the water-scarcity rule (Aqueduct water stress High or above) are screening criteria of this tool, not values set by the TNFD.`,
    strDGap: 'key biodiversity areas, ecosystem integrity, and upstream and downstream value-chain locations',
    paNotScreened: (names: string) => `Protected areas were not screened (no bundled data) for: ${names}.`,
    rimA: (n: number, encore: boolean) => [
      `The following process was applied to ${n} direct-operation site${n === 1 ? '' : 's'}.`,
      '(1) Locate: protected-area distance band, Aqueduct 4.0 water stress category and province were determined from site coordinates or the selected province.',
      `(2) Evaluate: ${encore ? 'items rated Very High or High in the user-loaded ENCORE files and ' : ''}items marked relevant by the user were taken as priority dependencies and impacts. Ratings were not added up or converted to scores.`,
      '(3) Assess: risks and opportunities were recorded in TNFD categories (physical, transition and systemic risks; opportunity categories) with qualitative likelihood and magnitude.',
    ].join('\n'),
    rimAii: 'processes for the upstream and downstream value chain (this tool covers direct-operation sites only)',
    rimB: 'Management responses recorded in the register:',
    rimBTodo: 'management processes (application of the mitigation hierarchy, responsible functions, monitoring)',
    rimC: 'integration of nature-related risk processes into overall risk management',
    mtA: 'Status of the TNFD core risk and opportunity metrics (C7.0-C7.4):',
    mtB: (c: number, u: number, na: number, nc: number) => `Status of the TNFD core dependency and impact metrics: ${c} calculated, ${u} user input, ${na} not applicable, ${nc} not calculated.`,
    mtRow: (id: string, name: string, st: string, extra: string) => `- ${id} ${name}: ${st}${extra ? ` (${extra})` : ''}`,
    mtExplain: 'Metrics not calculated are explained (comply or explain, Annex 1 p. 98).',
    mtC: 'nature-related targets and performance against them',
    status: { calculated: 'calculated', user: 'user input', 'not-calculated': 'not calculated', 'not-applicable': 'not applicable' } as Record<MetricStatus, string>,
    locale: 'en-GB',
  },
};

const C7 = ['C7.0', 'C7.1', 'C7.2', 'C7.3', 'C7.4'];

export function buildDisclosureDrafts(ctx: DraftContext): DisclosureDraft[] {
  const w = W[ctx.lang];
  const num = (v: number) => v.toLocaleString(w.locale, { maximumFractionDigits: 3 });
  const siteName = (id: string) => ctx.sites.find((s) => s.id === id)?.name ?? id;
  const siteIds = ctx.sites.map((s) => s.id);
  const sum = summariseRegister(ctx.register, ctx.categories, siteIds);
  const prioDep = ctx.sites.reduce((s, x) => s + x.priorities.dependency, 0);
  const prioPrs = ctx.sites.reduce((s, x) => s + x.priorities.pressure, 0);
  const prioCount = (s: DraftSite) => s.priorities.dependency + s.priorities.pressure;
  const out: DisclosureDraft[] = [];
  const add = (id: string, status: DisclosureDraft['status'], lines: string[]) => out.push({ id, coverage: DISCLOSURE_COVERAGE[id], status, text: lines.filter(Boolean).join('\n') });
  const entryLine = (e: RegisterEntry) => w.entry(w.type[e.type], ctx.categoryName(e.category), e.description.trim() || '—', e.siteIds.map(siteName).join(', ') || w.allSites, w.horizon[e.horizon], w.qual[e.likelihood], w.qual[e.magnitude]);

  for (const id of ['GOV-A', 'GOV-B', 'GOV-C']) add(id, 'missing', [w.notTool, w.todo(w.gov[id])]);

  // STR-A
  const hasA = ctx.register.length > 0 || prioDep + prioPrs > 0;
  const h = ctx.horizons;
  const hz = h.short?.trim() && h.medium?.trim() && h.long?.trim() ? w.horizonDef(h.short.trim(), h.medium.trim(), h.long.trim()) : w.todo(w.horizonTodo);
  add('STR-A', hasA ? 'draft' : 'missing', hasA ? [
    w.scope(ctx.company, ctx.sites.length, ctx.year),
    prioDep + prioPrs ? w.priorities(prioDep, prioPrs) : '',
    ctx.register.length ? `${w.regCount(sum.risks, sum.byGroup.physical, sum.byGroup.transition, sum.byGroup.systemic, sum.opportunities)} ${w.byHorizon(sum.byHorizon.short, sum.byHorizon.medium, sum.byHorizon.long, sum.byHorizon.unknown)}` : w.noRegister,
    hz,
    ...ctx.register.map(entryLine),
  ] : [w.todo(w.horizonTodo), w.noRegister]);

  // STR-B
  const resp = ctx.register.filter((e) => e.response.trim());
  add('STR-B', resp.length ? 'draft' : 'missing', [...(resp.length ? [w.strB, ...resp.map((e) => w.response(e.description.trim() || '—', e.response.trim()))] : []), w.todo(w.strBTodo)]);

  add('STR-C', 'missing', [w.notTool, w.todo(w.strC)]);

  // STR-D
  if (ctx.sites.length) {
    const sens = ctx.sites.map((s) => ({ s, parts: [...(s.protectedHit ? [w.paHit(s.protectedHit.name, w.prox[s.protectedHit.proximity])] : []), ...(s.waterScarce ? [w.water] : [])] })).filter((x) => x.parts.length);
    const mat = ctx.sites.filter((s) => prioCount(s) > 0).map((s) => s.name);
    const notScreened = ctx.sites.filter((s) => !s.protectedScreened).map((s) => s.name);
    add('STR-D', 'draft', [
      w.strD(sens.length, ctx.sites.length), ...sens.map((x) => w.sensSite(x.s.name, x.parts)),
      mat.length ? w.material(mat.join(', ')) : w.materialNone,
      notScreened.length ? w.paNotScreened(notScreened.join(', ')) : '',
      w.strDMethod(ctx.screeningData.join(', ')),
      w.todo(w.strDGap),
    ]);
  } else add('STR-D', 'missing', [w.todo(w.strDGap)]);

  add('RIM-A(i)', ctx.sites.length ? 'draft' : 'missing', ctx.sites.length ? [w.rimA(ctx.sites.length, ctx.encoreUsed)] : [w.todo(w.rimAii)]);
  add('RIM-A(ii)', 'missing', [w.notTool, w.todo(w.rimAii)]);
  add('RIM-B', resp.length ? 'draft' : 'missing', [...(resp.length ? [w.rimB, ...resp.map((e) => w.response(e.description.trim() || '—', e.response.trim()))] : []), w.todo(w.rimBTodo)]);
  add('RIM-C', 'missing', [w.notTool, w.todo(w.rimC)]);

  // MT-A: C7 metrics
  const c7 = ctx.metrics.filter((m) => C7.includes(m.id));
  const c7Has = c7.some((m) => m.status === 'user' || m.status === 'not-applicable');
  add('MT-A', c7Has ? 'draft' : 'missing', [w.mtA, ...c7.map((m) => w.mtRow(m.id, ctx.metricName(m.id), w.status[m.status], m.text || m.reason)), w.mtExplain]);

  // MT-B: dependency/impact and state-of-nature metrics
  const di = ctx.metrics.filter((m) => !C7.includes(m.id));
  const st = { calculated: 0, user: 0, 'not-calculated': 0, 'not-applicable': 0 } as Record<MetricStatus, number>;
  for (const m of di) st[m.status]++;
  const valueText = (m: MetricRow) => (m.value !== null ? `${num(m.value)} ${m.unit}` : m.text || m.reason);
  add('MT-B', st.calculated + st.user + st['not-applicable'] > 0 ? 'draft' : 'missing', [
    w.mtB(st.calculated, st.user, st['not-applicable'], st['not-calculated']),
    ...di.filter((m) => m.status !== 'not-calculated').map((m) => w.mtRow(m.id, ctx.metricName(m.id), w.status[m.status], valueText(m))),
    w.mtExplain,
  ]);
  add('MT-C', 'missing', [w.notTool, w.todo(w.mtC)]);

  // keep the TNFD order
  return DISCLOSURE_IDS.map((id) => out.find((d) => d.id === id)!);
}

/** Status for display: user-edited text wins over the template. */
export function disclosureStatus(draft: DisclosureDraft, userText: string | undefined): DisclosureStatus {
  return userText !== undefined && userText.trim() && userText !== draft.text ? 'edited' : draft.status;
}
