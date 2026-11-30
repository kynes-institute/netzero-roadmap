/**
 * 국립공원공단 국립공원 공원경계 (data.go.kr 15017313) vertex CSV → data/nature/protected/kr-knps.json
 *
 *   node scripts/nature/build-kr-parks.ts [--src <dir>]
 *
 * Input: <src>/KR_국립공원_공원경계_vertices_UTF8.csv (columns 객체ID, 공원코드, 공원명, X좌표, Y좌표; the
 * data.go.kr download is CP949 and was converted to UTF-8). X/Y are longitude/latitude in decimal degrees.
 *
 * Ring reconstruction (the file has no part or ring column):
 *  1. Vertices are grouped by park in file order; consecutive duplicate vertices are dropped.
 *  2. A ring closes when a vertex equals the ring's first vertex and the ring has at least 4 vertices.
 *  3. Vertices left after the last closed ring (an unclosed tail) are split wherever two consecutive
 *     vertices are more than TAIL_JUMP_KM apart; each piece is closed implicitly if its end lies within
 *     TAIL_CLOSE_KM of its start, otherwise it is dropped and logged.
 *  4. Outer rings and holes are kept together and evaluated with the even-odd rule. The check is the
 *     park area: the signed ring-area sum is compared with the area of the original vertices.
 *  5. Each ring is simplified with Douglas–Peucker (SIMPLIFY_M) and rounded to 5 decimals (~1 m);
 *     rings smaller than MIN_RING_KM2 after simplification are dropped (slivers).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { haversineKm, ringAreaKm2, type Ring } from '../../src/core/nature/geometry.ts';
import { srcDir, writeJson, compactRings, bbox, ACCESSED, isMain } from './common.ts';

export const SIMPLIFY_M = 100;
export const TAIL_JUMP_KM = 3;
export const TAIL_CLOSE_KM = 0.5;
export const MIN_RING_KM2 = 0.001;

const EN: Record<string, string> = {
  지리산: 'Jirisan', 계룡산: 'Gyeryongsan', 한려해상: 'Hallyeohaesang', 설악산: 'Seoraksan', 속리산: 'Songnisan', 한라산: 'Hallasan', 내장산: 'Naejangsan',
  가야산: 'Gayasan', 덕유산: 'Deogyusan', 오대산: 'Odaesan', 주왕산: 'Juwangsan', 다도해해상: 'Dadohaehaesang', 북한산: 'Bukhansan', 치악산: 'Chiaksan',
  월악산: 'Woraksan', 소백산: 'Sobaeksan', 월출산: 'Wolchulsan', 변산반도: 'Byeonsanbando', 경주: 'Gyeongju', 태안해안: 'Taeanhaean', 무등산: 'Mudeungsan', 태백산: 'Taebaeksan',
};

export function rebuildRings(pts: number[][]): { rings: Ring[]; log: string[] } {
  const rings: Ring[] = []; const log: string[] = []; let cur: number[][] = [];
  for (const p of pts) {
    const last = cur[cur.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    cur.push(p);
    if (cur.length >= 4 && p[0] === cur[0][0] && p[1] === cur[0][1]) { rings.push(cur.slice(0, -1).flat()); cur = []; }
  }
  if (cur.length) {
    let piece: number[][] = [];
    const flush = () => {
      if (piece.length >= 3) {
        const gap = haversineKm(piece[0][0], piece[0][1], piece[piece.length - 1][0], piece[piece.length - 1][1]);
        if (gap <= TAIL_CLOSE_KM) { rings.push(piece.flat()); log.push(`tail piece of ${piece.length} vertices closed implicitly (gap ${gap.toFixed(3)} km)`); }
        else log.push(`tail piece of ${piece.length} vertices dropped (end ${gap.toFixed(2)} km from start)`);
      } else if (piece.length) log.push(`tail piece of ${piece.length} vertices dropped (fewer than 3 vertices)`);
      piece = [];
    };
    for (const p of cur) {
      const prev = piece[piece.length - 1];
      if (prev && haversineKm(prev[0], prev[1], p[0], p[1]) > TAIL_JUMP_KM) flush();
      piece.push(p);
    }
    flush();
  }
  return { rings, log };
}

export function readVertexCsv(path: string): Map<string, { code: string; pts: number[][] }> {
  const lines = readFileSync(path, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(',');
  if (head.join(',') !== '객체ID,공원코드,공원명,X좌표,Y좌표') throw new Error(`unexpected header: ${lines[0]}`);
  const parks = new Map<string, { code: string; pts: number[][] }>();
  for (const l of lines.slice(1)) {
    const [, code, name, x, y] = l.split(',');
    if (!parks.has(name)) parks.set(name, { code, pts: [] });
    parks.get(name)!.pts.push([+x, +y]);
  }
  return parks;
}

export function buildKrParks() {
  const path = join(srcDir(), 'KR_국립공원_공원경계_vertices_UTF8.csv');
  const parks = readVertexCsv(path);
  const report: string[] = []; const areas: any[] = []; let vIn = 0, vOut = 0;
  for (const [name, { code, pts }] of parks) {
    const { rings, log } = rebuildRings(pts);
    const rawArea = Math.abs(rings.reduce((a, r) => a + ringAreaKm2(r), 0));
    const cr = compactRings(rings, SIMPLIFY_M, 5, MIN_RING_KM2);
    const area = Math.abs(cr.rings.reduce((a, r) => a + ringAreaKm2(r), 0));
    vIn += pts.length; vOut += cr.vertices;
    const short = name.replace(/국립공원$/, '');
    areas.push({ id: `KR-NP-${code.padStart(2, '0')}`, name, nameEn: `${EN[short] ?? short} National Park`, designation: '국립공원', designationEn: 'National park', parkCode: +code,
      areaKm2: +area.toFixed(2), sourceAreaKm2: +rawArea.toFixed(2), bbox: bbox(cr.rings), rings: cr.rings, ...(log.length ? { buildLog: log } : {}) });
    report.push(`${name} code=${code} vertices ${pts.length}→${cr.vertices} rings ${rings.length}→${cr.rings.length} area ${rawArea.toFixed(2)}→${area.toFixed(2)} km²${log.length ? ' | ' + log.join('; ') : ''}`);
  }
  areas.sort((a, b) => a.parkCode - b.parkCode);
  const data = {
    _note: '국립공원 경계(참고용). 법적 효력이 없는 자료이며 선별 목적의 단순화본입니다.',
    id: 'kr-knps', title: '국립공원 공원경계(국립공원공단)', titleEn: 'Korea National Park boundaries (Korea National Park Service)',
    coverage: '대한민국 국립공원 22개(원자료 기준). 23번째 국립공원인 팔공산(2023-05-23 국립공원위원회 의결)은 원자료에 없습니다. 도립·군립공원, 습지보호지역, 생태·경관보전지역 등 다른 보호지역은 포함하지 않습니다.',
    coverageEn: 'The 22 Korean national parks in the source file. Palgongsan, the 23rd national park (approved by the National Park Committee on 2023-05-23), is not in the source file. Provincial and county parks, wetland protected areas, ecological and landscape conservation areas and other protected areas are not included.',
    disclaimer: '국립공원공단 원자료 안내: "본 데이터는 공원경계에 대한 법적 효력이 없음", "참고용으로만 사용". 이 도구는 이를 다시 단순화했습니다.',
    disclaimerEn: 'Source notice (Korea National Park Service): the data have no legal effect on park boundaries and are for reference only. This tool has further simplified them.',
    provenance: {
      source: '국립공원공단_국립공원 공원경계 (공공데이터포털 파일데이터 15017313)', url: 'https://www.data.go.kr/data/15017313/fileData.do',
      version: '기준일 2023-12-31, 수정일 2025-11-21 (vertex CSV, 22 parks, 449,496 vertices)', licence: '이용허락범위 제한 없음 (공공데이터포털)', licenceUrl: 'https://www.data.go.kr/data/15017313/fileData.do',
      attribution: '출처: 국립공원공단, 국립공원 공원경계(공공데이터포털). 법적 효력 없음, 참고용. KYNES Institute가 링 재구성·단순화',
      accessed: ACCESSED,
      simplification: `rings rebuilt from vertex order (closure on repeat of first vertex; unclosed tails split at jumps > ${TAIL_JUMP_KM} km and closed if end within ${TAIL_CLOSE_KM} km); Douglas–Peucker ${SIMPLIFY_M} m; 5 decimals; rings < ${MIN_RING_KM2} km² dropped. Coordinates assumed WGS 84 longitude/latitude.`,
      note: 'Source has 22 parks. Palgongsan was approved as the 23rd national park by the 138th National Park Committee on 2023-05-23 (Ministry of Environment, korea.kr policy news 156571300); the effective date of designation was not confirmed from the official notice. The park is absent from this file (see docs/methodology.md, section 13).',
    },
    vertices: { source: vIn, bundled: vOut },
    areas,
  };
  writeJson('protected/kr-knps.json', data, false);
  return report;
}

if (isMain(import.meta.url)) console.log(buildKrParks().join('\n'));
