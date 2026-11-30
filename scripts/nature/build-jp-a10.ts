/**
 * 国土数値情報 自然公園地域データ (A10) 2015年度版, excluding 岡山県 → data/nature/protected/jp-a10.json
 *
 *   node scripts/nature/build-jp-a10.ts [--src <dir>] [--fetch]
 *
 * Input: <src>/JP/A10-15_2026-11-30/A10-15_<pp>_GML.zip (pp = 01…47 except 33), downloaded with --fetch from
 * https://nlftp.mlit.go.jp/ksj/gml/data/A10/A10-15/A10-15_<pp>_GML.zip, and the dataset page
 * KsjTmplt-A10-2015.html saved at download time (licence check).
 *
 * Licence (dataset page, 2015 edition): "オープンデータ（CC_BY_4.0（一部制限））", "岡山県のみ非商用".
 * The build therefore never reads prefecture 33 (岡山県) and fails if the saved page no longer states
 * CC BY 4.0 with the 岡山県 restriction. Other editions (2006, 2010, 2011) are not used.
 *
 * Content: the shapefiles in each archive hold three layers (LAYER_NO 11 自然公園地域, 12 特別地域,
 * 13 特別保護地区). The 2015 edition carries no park names or park class (国立・国定・都道府県立) in its
 * attributes, so areas are named by layer and prefecture. Coordinates are JGD2000 geographic (sub-metre
 * difference from WGS 84). The dataset page notes that layers 12 and 13 are reference displays without
 * guaranteed accuracy.
 *
 * Processing: per prefecture and layer, all polygons form one area (even-odd rings; the polygons of one layer
 * do not overlap); Douglas–Peucker SIMPLIFY_M; DIGITS decimals; delta encoding (src/core/nature/codec.ts).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ringAreaKm2, type Ring } from '../../src/core/nature/geometry.ts';
import { unzipEntries } from '../../src/core/nature/encore.ts';
import { encodeRingDelta } from '../../src/core/nature/codec.ts';
import { srcDir, writeJson, bbox, ACCESSED, isMain, compactKeep } from './common.ts';
import { readShpPolygons, readDbf } from './shapefile.ts';

export const SIMPLIFY_M = Number(process.env.A10_SIMPLIFY_M ?? 50);
export const DIGITS = 4;
export const MIN_RING_KM2 = Number(process.env.A10_MIN_RING_KM2 ?? 0);
export const JP_DIR = 'JP/A10-15_2026-11-30';
export const EXCLUDED_PREF = '33';
const PAGE = 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A10-2015.html';
const ZIP = (pp: string) => `https://nlftp.mlit.go.jp/ksj/gml/data/A10/A10-15/A10-15_${pp}_GML.zip`;

/** 都道府県 (JIS X 0401 order). */
export const PREF_JA = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'];

const LAYER = {
  '11': { ja: '自然公園地域', ko: '자연공원지역', en: 'Natural park area', designation: '자연공원지역(국립·국정·도도부현립 자연공원)', designationEn: 'Natural park area (national, quasi-national or prefectural natural park)' },
  '12': { ja: '特別地域', ko: '특별지역', en: 'Special zone', designation: '자연공원 특별지역', designationEn: 'Natural park special zone' },
  '13': { ja: '特別保護地区', ko: '특별보호지구', en: 'Special protection zone', designation: '자연공원 특별보호지구', designationEn: 'Natural park special protection zone' },
} as const;

const prefs = () => PREF_JA.map((_, i) => String(i + 1).padStart(2, '0')).filter((pp) => pp !== EXCLUDED_PREF);

export async function fetchJp(force: boolean) {
  const dir = join(srcDir(), JP_DIR); mkdirSync(dir, { recursive: true }); const log: string[] = [];
  if (force || !existsSync(join(dir, 'KsjTmplt-A10-2015.html'))) writeFileSync(join(dir, 'KsjTmplt-A10-2015.html'), await (await fetch(PAGE)).text());
  for (const pp of prefs()) {
    const f = join(dir, `A10-15_${pp}_GML.zip`);
    if (!force && existsSync(f)) continue;
    const r = await fetch(ZIP(pp)); if (!r.ok) throw new Error(`${ZIP(pp)}: HTTP ${r.status}`);
    writeFileSync(f, new Uint8Array(await r.arrayBuffer())); log.push(`downloaded A10-15_${pp}`);
  }
  return log;
}

/** Checks the saved dataset page for the 2015 licence statement. Returns the quoted statement. */
export function checkLicencePage(html: string): string {
  const t = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const lic = /オープンデータ（CC_BY_4\.0（一部制限））/.exec(t); const ok = /岡山県のみ非商用/.test(t);
  if (!lic || !ok) throw new Error('A10 2015 page does not state "オープンデータ（CC_BY_4.0（一部制限））" with "岡山県のみ非商用"; licence must be re-checked');
  return 'オープンデータ（CC_BY_4.0（一部制限））; 【重要：データ利用時の注意事項】岡山県のみ非商用';
}

export async function buildJpA10() {
  const dir = join(srcDir(), JP_DIR);
  const licenceQuote = checkLicencePage(readFileSync(join(dir, 'KsjTmplt-A10-2015.html'), 'utf8'));
  const areas: any[] = []; const report: string[] = []; let vIn = 0, vOut = 0, droppedRings = 0, polygons = 0;
  for (const pp of prefs()) {
    const zipPath = join(dir, `A10-15_${pp}_GML.zip`);
    if (!existsSync(zipPath)) throw new Error(`missing ${zipPath} (run with --fetch)`);
    const z = unzipEntries(new Uint8Array(readFileSync(zipPath)));
    const byLayer = new Map<string, Ring[]>();
    for (const name of z.keys()) {
      if (!/\.shp$/i.test(name)) continue;
      const shp = readShpPolygons(await z.get(name)!());
      const dbfName = name.replace(/\.shp$/i, '.dbf'); const rows = readDbf(await z.get(dbfName)!(), 'shift_jis');
      if (rows.length !== shp.length) throw new Error(`${name}: ${shp.length} shapes, ${rows.length} rows`);
      shp.forEach((rings, i) => {
        const row = rows[i]; if (row._deleted) return;
        if (row.PREFEC_CD && row.PREFEC_CD.padStart(2, '0') !== pp) throw new Error(`${name}: PREFEC_CD ${row.PREFEC_CD} in archive ${pp}`);
        const layer = row.LAYER_NO;
        if (!(layer in LAYER)) throw new Error(`${name}: unexpected LAYER_NO ${layer}`);
        if (!byLayer.has(layer)) byLayer.set(layer, []);
        byLayer.get(layer)!.push(...rings); polygons++;
      });
    }
    for (const [layer, rings] of [...byLayer].sort()) {
      vIn += rings.reduce((a, r) => a + r.length / 2, 0);
      const cr = compactKeep(rings, SIMPLIFY_M, DIGITS);
      const kept = cr.rings.filter((r) => Math.abs(ringAreaKm2(r)) >= MIN_RING_KM2);
      droppedRings += cr.rings.length - kept.length;
      if (!kept.length) continue;
      vOut += kept.reduce((a, r) => a + r.length / 2, 0);
      const L = LAYER[layer as keyof typeof LAYER]; const pref = PREF_JA[+pp - 1];
      areas.push({ id: `JP-A10-${pp}-${layer}`, name: `${L.ja}（${pref}）`, nameEn: `${L.en} (${pref})`, designation: L.designation, designationEn: L.designationEn,
        prefecture: `JP-${pp}`, areaKm2: +Math.abs(kept.reduce((a, r) => a + ringAreaKm2(r), 0)).toFixed(1), bbox: bbox(kept), rings: kept.map((r) => encodeRingDelta(r, DIGITS)) });
    }
  }
  report.push(`jp-a10: ${polygons} polygons → ${areas.length} areas (46 prefectures × layers 11–13), vertices ${vIn} → ${vOut}, ${droppedRings} rings < ${MIN_RING_KM2} km² dropped, tolerance ${SIMPLIFY_M} m`);
  const data = {
    _note: '일본 자연공원지역(국토수치정보 A10, 2015년도판, 오카야마현 제외). 선별 목적의 단순화본이며 법적 경계가 아닙니다.',
    id: 'jp-a10', encoding: `delta-e${DIGITS}`,
    title: '자연공원지역(국토수치정보 A10, 2015년도판, 오카야마현 제외)', titleEn: 'Natural park areas (National Land Numerical Information A10, 2015 edition, excluding Okayama)',
    coverage: '46개 도도부현의 자연공원지역(국립공원·국정공원·도도부현립 자연공원)과 그 안의 특별지역·특별보호지구입니다. 2015년도판 자료(2016년 작성)이므로 그 뒤의 지정·변경은 반영되지 않습니다. 오카야마현은 이 판의 이용 조건이 비상업용으로 제한되어 넣지 않았습니다(선별 안 함). 원자료에 공원 이름과 공원 종류가 없어 이름 대신 도도부현과 구역 종류로 표시합니다. 자연환경보전지역, 조수보호구 등 다른 보호지역은 포함하지 않습니다.',
    coverageEn: 'Natural park areas (national, quasi-national and prefectural natural parks) of 46 prefectures, with their special zones and special protection zones. The data are the 2015 edition (compiled in 2016); later designations and changes are not reflected. Okayama is excluded because the licence of this edition restricts Okayama data to non-commercial use (not screened). The source carries no park names or park class, so areas are labelled by prefecture and zone type. Nature conservation areas, wildlife protection areas and other protected areas are not included.',
    disclaimer: `원자료는 국토교통성 국토수치정보(CC BY 4.0, 오카야마현 제외)이며, 이 도구가 ${SIMPLIFY_M} m 허용치로 단순화했습니다. 원자료 안내에 따르면 특별지역·특별보호지구는 참고 표시이며 정확도가 보증되지 않습니다.`,
    disclaimerEn: `Source: MLIT National Land Numerical Information (CC BY 4.0, Okayama excluded), simplified by this tool with a ${SIMPLIFY_M} m tolerance. According to the source page, special zones and special protection zones are reference displays without guaranteed accuracy.`,
    dataYear: '2015年度（平成27年度）版',
    coverageGaps: [{ iso: `JP-${EXCLUDED_PREF}`, name: 'Okayama (岡山県)', nameKo: '오카야마현(岡山県)', reason: 'A10 2015 edition: Okayama data are licensed for non-commercial use only ("岡山県のみ非商用"); not bundled' }],
    provenance: {
      source: '国土交通省 国土数値情報 自然公園地域データ（A10）2015年度（平成27年度）版',
      url: PAGE,
      version: '2015年度（平成27年度）版 (A10-15_<pp>_GML.zip, shapefile layers 11–13; files dated 2016)',
      licence: 'CC BY 4.0 (2015 edition; 岡山県 excluded: non-commercial only)', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
      attribution: '出典：「国土数値情報（自然公園地域データ）」（国土交通省）（https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A10-2015.html）を加工して作成. Source: National Land Numerical Information (Natural Park Areas, 2015), MLIT Japan, CC BY 4.0; simplified by KYNES Institute.',
      accessed: ACCESSED,
      simplification: `per prefecture and layer, polygons merged; Douglas–Peucker ${SIMPLIFY_M} m; ${DIGITS} decimals; ${MIN_RING_KM2 ? `rings smaller than ${MIN_RING_KM2} km² dropped; ` : ''}delta-encoded integers (1e-${DIGITS} degree).`,
      note: `Licence statement on the dataset page: ${licenceQuote}. Prefecture 33 (岡山県) is never read by the build.`,
    },
    vertices: { source: vIn, bundled: vOut },
    areas,
  };
  writeJson('protected/jp-a10.json', data, false);
  return report;
}

if (isMain(import.meta.url)) {
  if (process.argv.includes('--fetch')) console.log((await fetchJp(true)).join('\n'));
  console.log((await buildJpA10()).join('\n'));
}
