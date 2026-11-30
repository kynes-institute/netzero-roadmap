/**
 * "TNFD core metrics" questionnaire mapping: one row per Annex 1 metric, filled from the nature results.
 * Rows built from site data or the climate results are "calculated"; rows typed in by the user are "user".
 */
import type { QuestionnaireDef, Facts } from '../questionnaire.ts';
import type { MetricsData, MetricRow, MetricDef } from './metrics.ts';
import { metricClause } from './metrics.ts';

export const TNFD_QUESTIONNAIRE_ID = 'tnfd-core';
export const tnfdFactKey = (id: string) => `tnfd.${id}`;

export function tnfdQuestionnaire(data: MetricsData & { source: { title: string; url: string; version?: string } }): QuestionnaireDef {
  return {
    id: TNFD_QUESTIONNAIRE_ID,
    title: 'TNFD 핵심 글로벌 공시 지표(부속서 1)', titleEn: 'TNFD core global disclosure metrics (Annex 1)',
    sheet: 'TNFD 핵심지표', sheetEn: 'TNFD core metrics',
    source: { title: data.source.title, url: data.source.url, version: data.source.version },
    context: [{
      text: '핵심 지표는 준수 또는 설명 방식으로 보고합니다. 보고하지 않는 지표는 이유를 짧게 설명합니다(부속서 1, 98쪽).',
      textEn: 'Core metrics are reported on a comply-or-explain basis; a short statement explains any metric not reported (Annex 1, p. 98).',
    }],
    fields: data.metrics.map((m: MetricDef) => ({
      id: m.id, idVerified: true, name: `${m.indicator}`, nameEn: m.indicatorEn, ref: metricClause(m),
      unit: m.unit, unitEn: m.unitEn ?? m.unit, key: tnfdFactKey(m.id),
      note: m.numbered === false ? '부속서 1 표 3의 번호 없는 행입니다. IFRS S2를 따릅니다.' : undefined,
      noteEn: m.numbered === false ? 'Unnumbered row of Annex 1 Table 3; refers to IFRS S2.' : undefined,
    })),
  };
}

/**
 * Facts for the TNFD mapping. Single-number metrics give the number; multi-part metrics give
 * "label value unit; …" text; not-applicable rows give the reason.
 */
export function tnfdFacts(rows: MetricRow[], partLabel: (metricId: string, key: string) => string, naLabel: string): Facts {
  const out: Facts = {};
  for (const r of rows) {
    if (r.status === 'not-calculated') continue;
    const origin = r.status === 'calculated' ? 'calculated' : 'user';
    if (r.status === 'not-applicable') { out[tnfdFactKey(r.id)] = { value: r.reason ? `${naLabel}: ${r.reason}` : naLabel, origin: 'user' }; continue; }
    const filled = r.parts.filter((p) => p.value !== null);
    if (filled.length > 1 || (filled.length === 1 && r.parts.length > 1 && r.value === null)) {
      // C1.0 is defined as a sum of its parts, so the total leads; for other metrics the headline value is one of the parts.
      const total = r.id === 'C1.0' && r.value !== null ? `${partLabel(r.id, '_total')} ${r.value} ${r.unit}; ` : '';
      out[tnfdFactKey(r.id)] = { value: total + filled.map((p) => `${partLabel(r.id, p.key)} ${p.value} ${p.unit}`).join('; ') + (r.text ? `; ${r.text}` : ''), origin };
    } else if (r.value !== null) out[tnfdFactKey(r.id)] = { value: r.value, origin };
    else if (r.text) out[tnfdFactKey(r.id)] = { value: r.text, origin };
  }
  return out;
}
