import './styles.css';
import { computeEmissions, computeTarget, buildMilestonePathway, cashflow, breakEvenYear, simplePayback, estimateFromEnergy } from '../src/core/index.ts';
import type { EmissionFactor, Measure, TargetRule } from '../src/core/index.ts';
import factorData from '../data/factors.kr.json' with { type: 'json' };
import rulesData from '../data/target-rules.json' with { type: 'json' };
import programs from '../data/programs.kr.json' with { type: 'json' };
import measureTemplates from '../data/measures.kr.json' with { type: 'json' };
import sample from '../design/sample-company.json' with { type: 'json' };
import { hbar, lines, columns, esc } from './charts.ts';
import { downloadCsv, downloadXlsx } from './export.ts';

type ProfileId = keyof typeof factorData.profiles;
interface UIMeasure { id: string; name: string; startYear: number; reductionT: number; capexMan: number; savingMan: number; }
interface State {
  v: 1; step: number; isSample: boolean; profile: ProfileId; ruleId: string;
  company: { name: string; sector: string; sites: number; baseYear: number };
  activity: Record<string, number>; measures: UIMeasure[]; subsidyPct: number; growthPct: number;
  longTerm?: boolean; prices?: { elec?: number; gas?: number; diesel?: number };
  helper?: { row: number; elec: number; gas: number; diesel: number; elecAdd: number };
}

const KEY = 'kynes-roadmap-v1';
const rules = rulesData as TargetRule[];
const STEPS = ['시작', '회사·기준연도', '에너지 사용량', '배출 현황', '목표', '감축수단', '로드맵', '지원사업', '보고서'];
const STEP_TITLE = ['', '회사 정보와 기준연도', '에너지 사용량', '배출 현황', '감축목표', '감축수단 계획', '이행 로드맵', '활용 가능한 지원사업', '보고서 미리보기'];
const STEP_DESC = ['', '회사명, 업종, 사업장 수, 기준연도를 입력합니다.', '전력·연료·냉매 사용량을 고지서 단위로 입력합니다.', '총 배출량과 Scope 1·2, 배출원별 비중을 확인합니다.', '감축 기준과 목표연도로 목표 배출량을 계산합니다.', '감축수단별 감축량, 투자비, 절감액을 정리합니다.', '연도별 배출 경로와 누적 현금흐름을 확인합니다.', '활용 가능한 정부 지원사업을 확인합니다.', 'A4 보고서, 엑셀, 원청 제출용 CSV를 저장합니다.'];

/** Inputs are entered in bill units and converted to factor units. */
const INPUTS: { factorId: string; label: string; unit: string; toFactor: number; help: string }[] = [
  { factorId: 'electricity', label: '전력 사용량', unit: 'kWh', toFactor: 1 / 1000, help: '한전 전기요금 청구서의 "사용전력량"을 12개월 합산합니다.' },
  { factorId: 'city-gas', label: '도시가스 사용량', unit: '㎥', toFactor: 1 / 1000, help: '도시가스 고지서의 "사용량(㎥)"을 12개월 합산합니다.' },
  { factorId: 'diesel-stationary', label: '경유 (보일러·발전기)', unit: 'L', toFactor: 1 / 1000, help: '유류 구매 내역 중 설비 연료로 쓴 양입니다.' },
  { factorId: 'diesel-mobile', label: '경유 (차량·지게차)', unit: 'L', toFactor: 1 / 1000, help: '주유 카드·법인카드 내역의 경유 주유량입니다.' },
  { factorId: 'gasoline-mobile', label: '휘발유 (차량)', unit: 'L', toFactor: 1 / 1000, help: '업무용 차량 휘발유 주유량입니다.' },
  { factorId: 'lpg-propane-stationary', label: 'LPG 프로판 (설비)', unit: 'kg', toFactor: 1 / 1000, help: 'LPG 공급업체 거래명세서의 충전량입니다.' },
  { factorId: 'kerosene-stationary', label: '등유 (설비)', unit: 'L', toFactor: 1 / 1000, help: '난방·건조 설비 등유 구매량입니다.' },
  { factorId: 'refrigerant-r-410a', label: '냉매 R-410A 보충량', unit: 'kg', toFactor: 1, help: '에어컨·냉동기 점검 업체 작업 확인서의 냉매 충전량입니다.' },
  { factorId: 'refrigerant-hfc-134a', label: '냉매 R-134a 보충량', unit: 'kg', toFactor: 1, help: '냉동·냉장 설비 냉매 충전량입니다.' },
];

function sampleState(): State {
  return {
    v: 1, step: 3, isSample: true, profile: 'kr-ets4-sar', ruleId: rules[0].id,
    company: { name: sample.company.name, sector: sample.company.sector, sites: 1, baseYear: sample.baseYear },
    activity: {
      electricity: sample.activity.electricity_MWh * 1000,
      'city-gas': sample.activity.cityGas_thousandNm3 * 1000,
      'diesel-mobile': sample.activity.diesel_kL * 1000,
      'refrigerant-r-410a': 14.5,
    },
    measures: [
      ...sample.measures.map((m, i) => ({ id: `m${i}`, name: m.name, startYear: m.startYear, reductionT: m.reduction_t, capexMan: m.capex_10k_krw, savingMan: m.saving_10k_krw_per_yr })),
      { id: 'm-re', name: `재생에너지 전력 구매 (약 ${sample.renewablePurchase2030_MWh} MWh)`, startYear: 2030, reductionT: 94, capexMan: 0, savingMan: 0 },
    ],
    subsidyPct: sample.subsidyRatePct_assumed, growthPct: 0, longTerm: false,
    prices: { elec: 170, gas: 1000, diesel: 1500 },
  };
}
function blankState(): State {
  return { v: 1, step: 1, isSample: false, profile: 'kr-ets4-sar', ruleId: rules[0].id,
    company: { name: '', sector: '', sites: 1, baseYear: 2025 }, activity: {}, measures: [], subsidyPct: 0, growthPct: 0 };
}
function load(): State | null { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s?.v === 1 ? s : null; } catch { return null; } }
let S: State = load() ?? { ...blankState(), step: 0 };
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

const n = (v: number, d = 0) => (Number.isFinite(v) ? v : 0).toLocaleString('ko-KR', { maximumFractionDigits: d, minimumFractionDigits: d });
const factors = () => factorData.profiles[S.profile].factors as EmissionFactor[];
const rule = () => rules.find((r) => r.id === S.ruleId) ?? rules[0];

function calc() {
  const inputs = INPUTS.filter((i) => (S.activity[i.factorId] ?? 0) > 0).map((i) => ({ factorId: i.factorId, amount: S.activity[i.factorId] * i.toFactor }));
  const em = computeEmissions(inputs, factors());
  let target = null; let targetError = '';
  try { target = computeTarget(rule(), S.company.baseYear, em.total); } catch (e) { targetError = (e as Error).message; }
  const measures: Measure[] = S.measures.map((m) => ({ id: m.id, name: m.name, startYear: m.startYear, reductionT: m.reductionT, capexKrw: m.capexMan * 1e4, annualSavingKrw: m.savingMan * 1e4, origin: 'user' }));
  const nzRule = rules.find((r) => r.id === 'sbti-sme-net-zero-2050');
  let longTarget = null;
  if (S.longTerm && nzRule && target && target.targetYear < nzRule.targetYear) { try { longTarget = computeTarget(nzRule, S.company.baseYear, em.total); } catch { longTarget = null; } }
  const milestones = target ? [{ year: target.targetYear, emissions: target.targetEmissions }, ...(longTarget ? [{ year: longTarget.targetYear, emissions: longTarget.targetEmissions }] : [])] : [];
  const path = target ? buildMilestonePathway(target.baseYear, em.total, milestones, measures, S.growthPct) : null;
  const nearGap = path && target ? Math.max(0, (path.points.find((p) => p.year === target.targetYear)?.plannedPath ?? 0) - target.targetEmissions) : 0;
  const cf = target ? cashflow(measures, target.baseYear + 1, target.targetYear + 5, S.subsidyPct) : [];
  return { em, target, longTarget, targetError, measures, path, nearGap, cf, be: breakEvenYear(cf) };
}

const badge = () => '';
const head = () => `<div class="step-head"><div class="step-meta"><span class="step-count">${S.step}단계 / ${STEPS.length - 1}</span>${S.isSample ? '<span class="badge badge--sample">예시 데이터 · 예시정밀(주)</span>' : ''}</div><h1 class="step-title">${STEP_TITLE[S.step]}</h1><p class="step-desc">${STEP_DESC[S.step]}</p></div>`;
const card = (label: string, value: string, sub = '') => `<div class="kpi"><div class="kpi__label">${label}</div><div class="kpi__value">${value}</div>${sub ? `<div class="kpi__sub">${sub}</div>` : ''}</div>`;
const statusLabel: Record<string, string> = { verified: '확인', partial: '부분 확인', derived: '계산값', unverified: '미확인' };

function viewStart(): string {
  const r = calc();
  return `<section class="hero"><div class="hero__text">
    <p class="eyebrow">협력사 온실가스 감축목표·이행 로드맵 작성 도구</p>
    <h1>KYNES 감축 로드맵</h1>
    <p class="lead">원청에서 감축목표와 배출량 자료를 요청받은 협력사가 전력·연료 사용량으로 배출량을 산정하고, 감축목표와 연도별 이행 로드맵을 작성하는 도구입니다. 결과는 A4 보고서, 엑셀, 원청 제출용 CSV로 저장합니다.</p>
    <div class="actions"><button class="btn btn--primary" data-act="sample">예시 기업 보기</button><button class="btn" data-act="new">새로 시작</button>${load() && !S.isSample ? '<button class="btn btn--ghost" data-act="resume">이어서 작성</button>' : ''}</div>
    <div class="notice"><strong>입력한 데이터는 이 브라우저 안에만 저장되며 서버로 전송되지 않습니다.</strong> 로그인이 없고, 외부 분석·추적 코드를 사용하지 않습니다.</div>
  </div><div class="hero__chart panel"><div class="panel__head"><span>예시정밀(주) 배출 경로</span><span class="badge badge--sample">예시 데이터</span></div>
    ${lines(Object.entries(sample.pathway_tCO2e).map(([y, v], i, a) => ({ year: +y, b: v as number, a: sample.emissions_tCO2e.total + (sample.target.target_tCO2e - sample.emissions_tCO2e.total) * i / (a.length - 1) })), { a: '목표 경로', b: '이행 경로' })}
    <div class="legend"><span class="lg lg--target">목표 경로(점선)</span><span class="lg lg--plan">이행 경로(실선)</span></div></div></section>
  <section class="steps-overview"><h2>작성 순서</h2><ol>${STEPS.slice(1).map((s, i) => `<li><span class="num">${i + 1}</span><div><strong>${s}</strong><p>${STEP_DESC[i + 1]}</p></div></li>`).join('')}</ol></section>
  <section class="foot-note">오픈소스 · Apache-2.0 · <a href="https://github.com/kynes-institute/netzero-roadmap-kr" target="_blank" rel="noopener">소스 코드</a> · 산정 결과는 참고용이며 제3자 검증이나 SBTi 승인을 대체하지 않습니다.${r ? '' : ''}</section>`;
}

function viewCompany(): string {
  const c = S.company;
  return `${head()}<div class="form card">
    <label>회사명<input data-bind="company.name" value="${esc(c.name)}" placeholder="예: ○○정밀(주)"></label>
    <label>업종<input data-bind="company.sector" value="${esc(c.sector)}" placeholder="예: 자동차 부품 제조"></label>
    <label>사업장 수<input type="number" min="1" data-bind="company.sites" value="${c.sites}"></label>
    <label>기준연도<select data-bind="company.baseYear">${[2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y) => `<option ${y === c.baseYear ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
    <label>계수 기준<select data-bind="profile">${Object.entries(factorData.profiles).map(([id, p]) => `<option value="${id}" ${id === S.profile ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
  </div><p class="hint">기준연도는 1년치 고지서가 모두 있는 가장 최근 연도가 적합합니다. 계수 기준은 원청이 요구하는 방식이 없다면 기본값(배출권거래제 4기 기준)을 사용합니다.</p>`;
}

function viewEnergy(): string {
  const f = factors();
  return `${head()}<p class="hint">${S.company.baseYear}년 1년치 사용량을 고지서 단위 그대로 입력합니다. 해당 없는 항목은 비워 둡니다.</p>
  <table class="table table--form"><thead><tr><th>항목</th><th class="r">사용량</th><th>단위</th><th>적용 계수 · 출처</th></tr></thead><tbody>
  ${INPUTS.map((i) => { const fac = f.find((x) => x.id === i.factorId)!; return `<tr><td><div class="cell-title">${i.label}</div><div class="cell-help">${i.help}</div></td>
    <td class="r"><input type="number" min="0" step="any" class="num-input" data-act-input="${i.factorId}" value="${S.activity[i.factorId] ?? ''}" aria-label="${i.label}"></td><td>${i.unit}</td>
    <td class="src">${fac.tco2ePerUnit} tCO2e/${fac.unit} · <span class="st st--${fac.status}">${statusLabel[fac.status]}</span><br><a href="${fac.source.url}" target="_blank" rel="noopener">${esc(fac.source.title)}</a></td></tr>`; }).join('')}
  </tbody></table>`;
}

function viewEmissions(): string {
  const { em } = calc();
  if (!em.total) return `${head()}<p class="empty">입력된 사용량이 없습니다. 에너지 사용량 단계에서 값을 입력합니다.</p>`;
  const items = [...em.lines].sort((a, b) => b.tco2e - a.tco2e).map((l) => ({ label: l.label, value: l.tco2e, tag: `Scope ${l.scope}` }));
  const top = items[0];
  return `${head()}<div class="kpis">${card('총 배출량', `${n(em.total)} <small>tCO2e</small>`, `${S.company.baseYear}년, Scope 1·2`)}${card('Scope 1 직접배출', `${n(em.scope1)} <small>tCO2e</small>`, `${n((em.scope1 / em.total) * 100)}%`)}${card('Scope 2 간접배출(전력)', `${n(em.scope2)} <small>tCO2e</small>`, `${n((em.scope2 / em.total) * 100)}%`)}${card('가장 큰 배출원', esc(top.label.split(' (')[0]), `${n((top.value / em.total) * 100)}%`)}</div>
  <div class="panel"><div class="panel__head"><span>배출원별 배출량 (tCO2e)</span></div>${hbar(items, { unit: 'tCO2e' })}</div>
  ${em.warnings.length ? `<p class="warn">일부 계수(${em.warnings.map((id) => esc(factors().find((f) => f.id === id)?.label ?? id)).join(', ')})는 부분 확인 또는 계산값입니다. 보고서에도 같은 표시가 들어갑니다.</p>` : ''}`;
}

function viewTarget(): string {
  const { em, target, targetError } = calc();
  const r = rule();
  return `${head()}<div class="form card"><label>목표 기준<select data-bind="ruleId">${rules.map((x) => `<option value="${x.id}" ${x.id === S.ruleId ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label></div>
  ${target ? `<div class="kpis">${card('기준연도 배출량', `${n(em.total)} <small>tCO2e</small>`, `${target.baseYear}년`)}${card('감축률', `${target.reductionPct}%`, target.confirmed ? '원문 확인' : '<span class="st st--partial">확인 필요</span>')}${card(`${target.targetYear}년 목표 배출량`, `${n(target.targetEmissions)} <small>tCO2e</small>`, `감축 필요량 ${n(em.total - target.targetEmissions)} t`)}</div>` : `<p class="warn">${esc(targetError)}</p>`}
  <p class="hint">${esc(r.note ?? '')}</p><p class="src">출처: <a href="${r.source.url}" target="_blank" rel="noopener">${esc(r.source.title)}</a> (${esc(r.source.version ?? '')})</p>
  ${(() => { const nz = rules.find((x) => x.id === 'sbti-sme-net-zero-2050'); if (!nz) return ''; const lt = S.longTerm ? (() => { try { return computeTarget(nz, S.company.baseYear, em.total); } catch { return null; } })() : null;
    return `<div class="card longterm"><label class="check"><input type="checkbox" data-bind="longTerm" ${S.longTerm ? 'checked' : ''}> 2050 넷제로 장기 경로 함께 보기</label>
    ${lt ? `<p>${lt.targetYear}년 목표 배출량 <strong>${n(lt.targetEmissions)} tCO2e</strong> (기준연도 대비 ${lt.reductionPct}% 감축, Scope 1·2 기준)</p>` : ''}
    <p class="hint">${esc(nz.note ?? '')}</p><p class="src">출처: <a href="${nz.source.url}" target="_blank" rel="noopener">${esc(nz.source.title)}</a> (${esc(nz.source.version ?? '')})</p></div>`; })()}`;
}

function viewMeasures(): string {
  const tpl = (measureTemplates as { templates: { id: string; name: string; category: string }[] }).templates;
  const rows = S.measures.map((m, i) => { const pb = simplePayback(m.capexMan, m.savingMan), pb2 = simplePayback(m.capexMan, m.savingMan, S.subsidyPct);
    return `<tr><td><input class="txt-input" data-m="${i}" data-k="name" value="${esc(m.name)}" aria-label="감축수단 이름"><span class="badge badge--user">사용자 입력</span></td>
      <td class="r"><input type="number" class="num-input sm" data-m="${i}" data-k="startYear" value="${m.startYear}" aria-label="시작연도"></td>
      <td class="r"><input type="number" class="num-input sm" data-m="${i}" data-k="reductionT" value="${m.reductionT}" aria-label="감축량"></td>
      <td class="r"><input type="number" class="num-input" data-m="${i}" data-k="capexMan" value="${m.capexMan}" aria-label="투자비"></td>
      <td class="r"><input type="number" class="num-input" data-m="${i}" data-k="savingMan" value="${m.savingMan}" aria-label="연간 절감액"></td>
      <td class="r tab">${pb === null ? '–' : n(pb, 1)}</td><td class="r tab strong">${pb2 === null ? '–' : n(pb2, 1)}</td>
      <td><button class="icon-btn" data-del="${i}" aria-label="삭제">삭제</button></td></tr>`; }).join('');
  return `${head()}<p class="hint">감축량·투자비·절감액은 현장 진단이나 견적 값을 입력합니다. 이 도구는 출처 없는 기본값을 넣지 않습니다.</p>
  <div class="form form--inline"><label>보조율(%)<input type="number" min="0" max="100" data-bind="subsidyPct" value="${S.subsidyPct}"></label>
  <label>템플릿 추가<select data-act-add><option value="">선택</option>${tpl.map((t) => `<option value="${esc(t.name)}">${esc(t.category)} · ${esc(t.name)}</option>`).join('')}</select></label><button class="btn" data-act="add-blank">빈 행 추가</button></div>
  <div class="table-wrap"><table class="table"><thead><tr><th>감축수단</th><th class="r">시작연도</th><th class="r">감축량(t/년)</th><th class="r">투자비(만원)</th><th class="r">연 절감(만원)</th><th class="r">회수(년)</th><th class="r">보조 ${S.subsidyPct}% 시</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="8" class="empty">감축수단이 없습니다.</td></tr>'}</tbody></table></div>
  ${helperPanel()}`;
}

function helperPanel(): string {
  const h = S.helper ?? { row: 0, elec: 0, gas: 0, diesel: 0, elecAdd: 0 };
  const pr = S.prices ?? {};
  const est = helperEstimate();
  const field = (k: string, label: string, unit: string, v: number | undefined, group: 'helper' | 'prices') => `<label>${label}<span class="unit-input"><input type="number" min="0" step="any" data-bind="${group}.${k}" value="${v ?? ''}"><span>${unit}</span></span></label>`;
  return `<section class="card helper"><h3>계산 도우미: 에너지 절감량으로 감축량·절감액 계산</h3>
    <p class="hint">현장 진단이나 설비 사양에서 나온 연간 에너지 변화량을 넣으면, 적용 중인 배출계수로 감축량을 계산합니다. 단가는 고지서의 요금 ÷ 사용량으로 구한 값을 입력합니다. 이 도구는 단가 기본값을 두지 않습니다.</p>
    <div class="form form--inline"><label>대상 감축수단<select data-bind="helper.row">${S.measures.map((m, i) => `<option value="${i}" ${i === h.row ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label></div>
    <div class="helper__grid"><div><h4>연간 변화량</h4><div class="form">${field('elec', '전력 절감', 'kWh/년', h.elec || undefined, 'helper')}${field('gas', '도시가스 절감', '㎥/년', h.gas || undefined, 'helper')}${field('diesel', '경유(차량) 절감', 'L/년', h.diesel || undefined, 'helper')}${field('elecAdd', '전력 증가(연료 전환 시)', 'kWh/년', h.elecAdd || undefined, 'helper')}</div></div>
    <div><h4>에너지 단가 (사용자 입력)</h4><div class="form">${field('elec', '전력', '원/kWh', pr.elec, 'prices')}${field('gas', '도시가스', '원/㎥', pr.gas, 'prices')}${field('diesel', '경유', '원/L', pr.diesel, 'prices')}</div></div></div>
    <div class="helper__out"><span>감축량 <strong>${n(est.reductionT, 1)}</strong> tCO2e/년</span><span>연간 절감액 <strong>${est.annualSavingKrw === null ? '단가 입력 필요' : n(est.annualSavingKrw / 1e4) + ' 만원'}</strong></span>
    <button class="btn btn--primary" data-act="apply-helper" ${S.measures.length ? '' : 'disabled'}>선택한 감축수단에 반영</button></div></section>`;
}

function helperEstimate() {
  const h = S.helper ?? { row: 0, elec: 0, gas: 0, diesel: 0, elecAdd: 0 };
  const pr = S.prices ?? {};
  const changes = [{ factorId: 'electricity', delta: (-(h.elec || 0) + (h.elecAdd || 0)) / 1000 }, { factorId: 'city-gas', delta: -(h.gas || 0) / 1000 }, { factorId: 'diesel-mobile', delta: -(h.diesel || 0) / 1000 }];
  const prices: Record<string, number | undefined> = { electricity: pr.elec === undefined ? undefined : pr.elec * 1000, 'city-gas': pr.gas === undefined ? undefined : pr.gas * 1000, 'diesel-mobile': pr.diesel === undefined ? undefined : pr.diesel * 1000 };
  return estimateFromEnergy(changes, factors(), prices);
}

function viewRoadmap(): string {
  const { target, longTarget, path, nearGap, cf, be, measures } = calc();
  if (!target || !path) return `${head()}<p class="empty">배출량과 목표를 먼저 입력합니다.</p>`;
  const capex = measures.reduce((s, m) => s + m.capexKrw, 0), saving = measures.reduce((s, m) => s + m.annualSavingKrw, 0);
  return `${head()}<div class="kpis">${card(`${target.targetYear}년 이행 경로`, `${n(path.points.find((p) => p.year === target.targetYear)!.plannedPath)} <small>tCO2e</small>`, `목표 ${n(target.targetEmissions)} t${longTarget ? ` · 2050년 격차 ${n(path.gapT)} t` : ''}`)}${card(`${target.targetYear}년 남는 격차`, `${n(nearGap)} <small>t</small>`, nearGap > 0 ? '재생에너지 구매 등 추가 수단 필요' : '단기 목표 달성')}${card('총 투자', `${n(capex / 1e8, 1)} <small>억원</small>`, `보조 ${S.subsidyPct}% 시 자부담 ${n((capex * (1 - S.subsidyPct / 100)) / 1e8, 1)}억원`)}${card('연간 절감(전체 도입 후)', `${n(saving / 1e8, 1)} <small>억원</small>`, be ? `누적 흑자 전환 ${be}년` : '')}</div>
  <div class="grid2"><div class="panel"><div class="panel__head"><span>배출 경로 (tCO2e)</span></div>${lines(path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: '목표 경로', b: '이행 경로' })}<div class="legend"><span class="lg lg--target">목표 경로(점선)</span><span class="lg lg--plan">이행 경로(실선)</span></div></div>
  <div class="panel"><div class="panel__head"><span>누적 현금흐름 (억원, 자부담 기준)</span></div>${columns(cf.map((p) => ({ label: String(p.year), value: p.cumulativeKrw / 1e8 })), '억원')}<p class="src">시작연도에 자부담 투자, 다음 해부터 절감액 반영.</p></div></div>
  <div class="form form--inline"><label>연간 활동량 증가율(%)<input type="number" step="0.5" data-bind="growthPct" value="${S.growthPct}"></label></div>`;
}

function viewPrograms(): string {
  return `${head()}<p class="hint">공고 시기와 요건은 해마다 바뀝니다. 신청 전에 공고 원문을 확인합니다.</p><div class="cards">${(programs as any[]).map((p) => `<article class="pcard"><h3>${esc(p.name)}</h3><div class="pcard__org">${esc(p.org)}</div><p>${esc(p.support)}</p>${p.schedule ? `<p class="pcard__meta">${esc(p.schedule)}</p>` : ''}<div class="pcard__foot"><a href="${p.url}" target="_blank" rel="noopener">공고·안내</a><span>확인 ${p.checked}</span></div></article>`).join('')}</div>`;
}

function viewReport(): string {
  const { em, target, path, measures, cf, be } = calc();
  const c = S.company;
  return `<div class="no-print">${head()}</div><div class="report-actions no-print"><button class="btn btn--primary" data-act="print">PDF 저장</button><button class="btn" data-act="xlsx">엑셀 저장</button><button class="btn" data-act="csv">원청 제출용 CSV</button></div>
  <article class="report"><header class="report__cover"><div class="report__eyebrow">온실가스 감축목표·이행 로드맵 ${S.isSample ? '(예시 데이터)' : ''}</div><h1>${esc(c.name || '회사명 미입력')}</h1><p>${esc(c.sector)} · 기준연도 ${c.baseYear} · 작성일 ${new Date().toISOString().slice(0, 10)}</p></header>
  <h2>1. 배출 현황</h2><table class="table"><thead><tr><th>배출원</th><th>범위</th><th class="r">활동량</th><th class="r">tCO2e</th><th>계수 출처</th></tr></thead><tbody>${em.lines.map((l) => `<tr><td>${esc(l.label)}</td><td>Scope ${l.scope}</td><td class="r tab">${n(l.amount, 2)} ${l.unit}</td><td class="r tab">${n(l.tco2e, 1)}</td><td class="src">${esc(l.source.title)} · ${statusLabel[l.factorStatus]}</td></tr>`).join('')}<tr class="total"><td colspan="3">합계 (Scope 1 ${n(em.scope1)} / Scope 2 ${n(em.scope2)})</td><td class="r tab">${n(em.total, 1)}</td><td></td></tr></tbody></table>
  ${target ? `<h2>2. 감축목표</h2><p>${esc(rule().label)}: ${target.baseYear}년 대비 ${target.targetYear}년까지 ${target.reductionPct}% 감축, 목표 배출량 ${n(target.targetEmissions)} tCO2e${target.confirmed ? '' : ' (감축률 확인 필요)'}.</p>` : ''}
  <h2>3. 감축수단</h2><table class="table"><thead><tr><th>감축수단</th><th class="r">시작</th><th class="r">감축(t/년)</th><th class="r">투자(만원)</th><th class="r">연 절감(만원)</th></tr></thead><tbody>${S.measures.map((m) => `<tr><td>${esc(m.name)}</td><td class="r">${m.startYear}</td><td class="r tab">${n(m.reductionT)}</td><td class="r tab">${n(m.capexMan)}</td><td class="r tab">${n(m.savingMan)}</td></tr>`).join('')}</tbody></table>
  ${path ? `<h2>4. 로드맵</h2>${lines(path.points.map((p) => ({ year: p.year, a: p.targetPath, b: p.plannedPath })), { a: '목표 경로', b: '이행 경로' })}<p>${target ? `${target.targetYear}년` : '목표연도'} 격차 ${n(calc().nearGap)} t${calc().longTarget ? `, 2050년 넷제로 목표 대비 격차 ${n(path.gapT)} t` : ''}. 총 투자 ${n(measures.reduce((s, m) => s + m.capexKrw, 0) / 1e8, 1)}억원, 보조율 ${S.subsidyPct}% 가정${be ? `, 누적 현금흐름 ${be}년 흑자 전환` : ''}.</p>` : ''}
  <h2>5. 가정과 한계</h2><ul class="small"><li>Scope 1·2 위치 기반 산정이며 Scope 3와 시장 기반 산정은 포함하지 않습니다.</li><li>감축수단 값은 사용자 입력값이며, 감축 효과는 시작연도부터 전량 반영합니다.</li><li>보조율은 가정값이며 실제 지원 여부와 비율은 공고에 따라 다릅니다.</li><li>이 보고서는 참고 자료이며 제3자 검증이나 SBTi 승인을 대체하지 않습니다.</li><li>계산: KYNES 감축 로드맵 v0.2 (오픈소스), 배출계수 korea-ghg-factors v${factorData.version}.</li></ul>
  </article>
  <section class="contact no-print"><h3>KYNES 상담</h3><p>KYNES(카인즈연구소)는 협력사 감축목표 수립, 현장 진단, SBTi 신청, 정부 지원사업 연계에 관한 상담을 열어 두고 있습니다. 범위와 일정은 상담을 통해 정합니다. 문의 메일에는 이 보고서 파일을 직접 첨부합니다. 이 도구는 데이터를 자동으로 전송하지 않습니다.</p><p><a href="mailto:j.park@kynes.institute">j.park@kynes.institute</a></p></section>`;
}

const VIEWS = [viewStart, viewCompany, viewEnergy, viewEmissions, viewTarget, viewMeasures, viewRoadmap, viewPrograms, viewReport];

function aside(): string {
  const { em, target, path, nearGap, longTarget } = calc();
  const plan = target ? path?.points.find((p) => p.year === target.targetYear)?.plannedPath : undefined;
  const row = (k: string, v: string) => `<div class="sum__row"><span>${k}</span><strong>${v}</strong></div>`;
  const msg = !em.total ? '사용량을 입력하면 요약이 표시됩니다.' : !path || !target ? '목표 기준을 확인합니다.' : nearGap > 0 ? `${target.targetYear}년까지 ${n(nearGap)} tCO2e를 더 줄여야 합니다.` : `현재 계획으로 ${target.targetYear}년 목표에 도달합니다.${longTarget ? ` 2050년 목표까지는 ${n(path.gapT)} tCO2e가 남습니다.` : ''}`;
  return `<aside class="side no-print"><section class="sum card"><div class="sum__head"><span>요약</span><span>${esc(S.company.name || '회사명 미입력')}</span></div>
    ${row(`기준연도 배출 (${S.company.baseYear})`, `${n(em.total)} <small>tCO2e</small>`)}
    ${target ? row(`목표 (${target.targetYear})`, `${n(target.targetEmissions)} <small>tCO2e</small>`) : ''}
    ${plan !== undefined && target ? row(`이행 경로 (${target.targetYear})`, `${n(plan)} <small>tCO2e</small>`) : ''}
    ${path ? row('남는 격차', `${n(nearGap)} <small>tCO2e</small>`) : ''}
    ${longTarget ? row(`넷제로 목표 (${longTarget.targetYear})`, `${n(longTarget.targetEmissions)} <small>tCO2e</small>`) : ''}
    <div class="sum__msg">${msg}</div></section>
    <section class="card store"><h3><span class="dot"></span>데이터 저장 위치</h3><p>입력값은 이 브라우저의 로컬 저장소에만 보관되며 서버로 전송되지 않습니다. 브라우저 데이터를 삭제하면 함께 지워집니다.</p><div class="store__btns"><button class="btn btn--sm" data-act="save-file">작업 파일 저장</button><button class="btn btn--sm" data-act="load-file">작업 파일 불러오기</button><button class="btn btn--sm btn--quiet" data-act="clear">저장값 삭제</button></div></section></aside>`;
}

function render() {
  document.getElementById('sample-pill')!.hidden = !S.isSample || S.step === 0;
  const app = document.getElementById('app')!;
  const nav = document.getElementById('stepper')!;
  nav.innerHTML = S.step === 0 ? '' : STEPS.slice(1).map((s, i) => `<button class="steptab ${S.step === i + 1 ? 'is-active' : ''} ${S.step > i + 1 ? 'is-done' : ''}" data-go="${i + 1}" ${S.step === i + 1 ? 'aria-current="step"' : ''}><span class="steptab__n">${S.step > i + 1 ? '✓' : i + 1}</span>${s}</button>`).join('');
  nav.hidden = S.step === 0;
  const prev = S.step === 1 ? '<button class="btn" data-act="home">처음 화면</button>' : `<button class="btn" data-go-rel="-1">이전 단계</button>`;
  const next = S.step < STEPS.length - 1 ? `<button class="btn btn--primary" data-go-rel="1">다음 단계: ${STEPS[S.step + 1]}</button>` : '';
  const pager = S.step === 0 ? '' : `<div class="pager no-print">${prev}${next}</div>`;
  app.className = S.step === 0 ? 'container' : 'container layout';
  app.innerHTML = S.step === 0 ? `<div class="view">${VIEWS[0]()}</div>` : `<div class="main"><div class="view">${VIEWS[S.step]()}</div>${pager}</div>${S.step === 8 ? '' : aside()}`;
}

function setPath(path: string, raw: string) {
  const num = (v: string) => (v === '' ? 0 : Number(v));
  if (path === 'profile') S.profile = raw as ProfileId;
  else if (path === 'ruleId') S.ruleId = raw;
  else if (path === 'subsidyPct') S.subsidyPct = Math.min(100, Math.max(0, num(raw)));
  else if (path === 'growthPct') S.growthPct = num(raw);
  else if (path === 'longTerm') S.longTerm = raw === 'true';
  else if (path.startsWith('prices.')) { S.prices ??= {}; (S.prices as any)[path.split('.')[1]] = raw === '' ? undefined : num(raw); }
  else if (path.startsWith('helper.')) { S.helper ??= { row: 0, elec: 0, gas: 0, diesel: 0, elecAdd: 0 }; (S.helper as any)[path.split('.')[1]] = num(raw); }
  else if (path.startsWith('company.')) { const k = path.split('.')[1] as keyof State['company']; (S.company as any)[k] = k === 'name' || k === 'sector' ? raw : num(raw); }
}

document.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!t) return;
  const act = t.dataset.act;
  if (act === 'sample') S = sampleState();
  else if (act === 'new') S = blankState();
  else if (act === 'resume') S = load() ?? S;
  else if (act === 'home') S.step = 0;
  else if (act === 'clear') { if (confirm('이 브라우저에 저장된 입력값을 모두 삭제합니다.')) { localStorage.removeItem(KEY); S = { ...blankState(), step: 0 }; } }
  else if (act === 'add-blank') S.measures.push({ id: `m${Date.now()}`, name: '새 감축수단', startYear: S.company.baseYear + 1, reductionT: 0, capexMan: 0, savingMan: 0 });
  else if (act === 'apply-helper') { const h = S.helper ?? { row: 0, elec: 0, gas: 0, diesel: 0, elecAdd: 0 }; const m = S.measures[h.row]; if (!m) return; const e = helperEstimate(); m.reductionT = Math.round(e.reductionT * 10) / 10; if (e.annualSavingKrw !== null) m.savingMan = Math.round(e.annualSavingKrw / 1e4); }
  else if (act === 'save-file') { const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(S.company.name || 'kynes-roadmap').replace(/[^\p{L}\p{N}]+/gu, '_')}_작업파일.json`; a.click(); return; }
  else if (act === 'load-file') { (document.getElementById('file-input') as HTMLInputElement).click(); return; }
  else if (act === 'print') { window.print(); return; }
  else if (act === 'csv') { const r = calc(); downloadCsv(S, r); return; }
  else if (act === 'xlsx') { const r = calc(); void downloadXlsx(S, r); return; }
  else if (t.dataset.go) S.step = +t.dataset.go;
  else if (t.dataset.goRel) S.step = Math.min(STEPS.length - 1, Math.max(1, S.step + +t.dataset.goRel));
  else if (t.dataset.del) S.measures.splice(+t.dataset.del, 1);
  else return;
  save(); render(); window.scrollTo({ top: 0 });
});

document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.dataset.bind) setPath(el.dataset.bind, (el as HTMLInputElement).type === 'checkbox' ? String((el as HTMLInputElement).checked) : el.value);
  else if (el.dataset.actInput) { const v = el.value === '' ? 0 : Math.max(0, Number(el.value)); if (v) S.activity[el.dataset.actInput] = v; else delete S.activity[el.dataset.actInput]; }
  else if (el.dataset.m) { const m = S.measures[+el.dataset.m] as any; const k = el.dataset.k!; m[k] = k === 'name' ? el.value : Number(el.value || 0); }
  else if ((el as HTMLSelectElement).hasAttribute('data-act-add') && el.value) { S.measures.push({ id: `m${Date.now()}`, name: el.value, startYear: S.company.baseYear + 1, reductionT: 0, capexMan: 0, savingMan: 0 }); }
  else return;
  if (S.isSample && !el.dataset.bind?.startsWith('subsidy')) { /* editing sample keeps the badge so values stay labelled */ }
  save(); render();
});

document.getElementById('file-input')?.addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  try { const data = JSON.parse(await f.text()); if (data?.v !== 1 || !data.company || !data.activity) throw new Error('형식 오류'); S = { ...blankState(), ...data, step: Math.max(1, data.step ?? 1) }; save(); render(); }
  catch { alert('KYNES 감축 로드맵 작업 파일이 아닙니다.'); }
  (e.target as HTMLInputElement).value = '';
});
document.getElementById('home')?.addEventListener('click', () => { S.step = 0; save(); render(); });
render();
