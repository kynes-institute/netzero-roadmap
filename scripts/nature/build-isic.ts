/**
 * ISIC Rev.4 sections and divisions → data/nature/isic.json
 *
 *   node scripts/nature/build-isic.ts [--src <dir>]
 *
 * Titles: NACE Rev.2 (Eurostat 2008, KS-RA-07-015-EN), whose sections and divisions are identical to
 * ISIC Rev.4 (para. 121). Eurostat content may be re-used with acknowledgement. The UN ISIC text is not
 * bundled (UN website terms: personal, non-commercial use).
 *
 * Checks (fail the build):
 *  - every English title is found in the NACE Rev.2 text (<src>/NACE_Rev2_<date>/KS-RA-07-015-EN.txt, the
 *    pdftotext output of the PDF), compared on letters only so line breaks and PDF spacing do not matter;
 *  - the codes and the section of each division equal the UN ISIC Rev.4 structure file
 *    (<src>/ISIC_Rev4_<date>/ISIC_Rev_4_english_structure.txt), used for checking only.
 * Korean titles are this project's own translation (not KSIC).
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseCsv } from '../../src/core/nature/encore.ts';
import { srcDir, writeJson, ACCESSED, isMain } from './common.ts';

const S: [string, string, string][] = [
  ['A', 'Agriculture, forestry and fishing', '농업, 임업 및 어업'],
  ['B', 'Mining and quarrying', '광업'],
  ['C', 'Manufacturing', '제조업'],
  ['D', 'Electricity, gas, steam and air conditioning supply', '전기, 가스, 증기 및 공기조절 공급업'],
  ['E', 'Water supply; sewerage, waste management and remediation activities', '수도, 하수 및 폐기물 처리, 원료 재생업'],
  ['F', 'Construction', '건설업'],
  ['G', 'Wholesale and retail trade; repair of motor vehicles and motorcycles', '도매 및 소매업; 자동차·이륜차 수리업'],
  ['H', 'Transportation and storage', '운수 및 창고업'],
  ['I', 'Accommodation and food service activities', '숙박 및 음식점업'],
  ['J', 'Information and communication', '정보통신업'],
  ['K', 'Financial and insurance activities', '금융 및 보험업'],
  ['L', 'Real estate activities', '부동산업'],
  ['M', 'Professional, scientific and technical activities', '전문, 과학 및 기술 서비스업'],
  ['N', 'Administrative and support service activities', '사업시설 관리, 사업 지원 서비스업'],
  ['O', 'Public administration and defence; compulsory social security', '공공 행정, 국방 및 사회보장 행정'],
  ['P', 'Education', '교육 서비스업'],
  ['Q', 'Human health and social work activities', '보건업 및 사회복지 서비스업'],
  ['R', 'Arts, entertainment and recreation', '예술, 스포츠 및 여가관련 서비스업'],
  ['S', 'Other service activities', '협회 및 단체, 수리 및 기타 개인 서비스업'],
  ['T', 'Activities of households as employers; undifferentiated goods- and services-producing activities of households for own use', '가구 내 고용활동 및 자가소비 생산활동'],
  ['U', 'Activities of extraterritorial organisations and bodies', '국제 및 외국기관'],
];
const D: [string, string, string][] = [
  ['01', 'Crop and animal production, hunting and related service activities', '작물 재배·축산, 수렵 및 관련 서비스업'],
  ['02', 'Forestry and logging', '임업'], ['03', 'Fishing and aquaculture', '어업 및 양식업'],
  ['05', 'Mining of coal and lignite', '석탄 및 갈탄 광업'], ['06', 'Extraction of crude petroleum and natural gas', '원유 및 천연가스 채굴업'],
  ['07', 'Mining of metal ores', '금속 광업'], ['08', 'Other mining and quarrying', '기타 광업(채석 포함)'], ['09', 'Mining support service activities', '광업 지원 서비스업'],
  ['10', 'Manufacture of food products', '식료품 제조업'], ['11', 'Manufacture of beverages', '음료 제조업'], ['12', 'Manufacture of tobacco products', '담배 제조업'],
  ['13', 'Manufacture of textiles', '섬유제품 제조업'], ['14', 'Manufacture of wearing apparel', '의복 제조업'], ['15', 'Manufacture of leather and related products', '가죽 및 관련 제품 제조업'],
  ['16', 'Manufacture of wood and of products of wood and cork, except furniture; manufacture of articles of straw and plaiting materials', '목재 및 나무·코르크 제품 제조업(가구 제외)'],
  ['17', 'Manufacture of paper and paper products', '펄프, 종이 및 종이제품 제조업'], ['18', 'Printing and reproduction of recorded media', '인쇄 및 기록매체 복제업'],
  ['19', 'Manufacture of coke and refined petroleum products', '코크스 및 정제 석유제품 제조업'], ['20', 'Manufacture of chemicals and chemical products', '화학물질 및 화학제품 제조업'],
  ['21', 'Manufacture of basic pharmaceutical products and pharmaceutical preparations', '의약품 제조업'], ['22', 'Manufacture of rubber and plastic products', '고무 및 플라스틱제품 제조업'],
  ['23', 'Manufacture of other non-metallic mineral products', '비금속 광물제품 제조업'], ['24', 'Manufacture of basic metals', '1차 금속 제조업'],
  ['25', 'Manufacture of fabricated metal products, except machinery and equipment', '금속 가공제품 제조업(기계·장비 제외)'],
  ['26', 'Manufacture of computer, electronic and optical products', '컴퓨터, 전자 및 광학제품 제조업'], ['27', 'Manufacture of electrical equipment', '전기장비 제조업'],
  ['28', 'Manufacture of machinery and equipment n.e.c.', '기타 기계 및 장비 제조업'], ['29', 'Manufacture of motor vehicles, trailers and semi-trailers', '자동차 및 트레일러 제조업'],
  ['30', 'Manufacture of other transport equipment', '기타 운송장비 제조업'], ['31', 'Manufacture of furniture', '가구 제조업'], ['32', 'Other manufacturing', '기타 제품 제조업'],
  ['33', 'Repair and installation of machinery and equipment', '기계 및 장비 수리·설치업'],
  ['35', 'Electricity, gas, steam and air conditioning supply', '전기, 가스, 증기 및 공기조절 공급업'],
  ['36', 'Water collection, treatment and supply', '수도업'], ['37', 'Sewerage', '하수 처리업'],
  ['38', 'Waste collection, treatment and disposal activities; materials recovery', '폐기물 수집·처리 및 원료 재생업'], ['39', 'Remediation activities and other waste management services', '환경 정화 및 복원업'],
  ['41', 'Construction of buildings', '건물 건설업'], ['42', 'Civil engineering', '토목 건설업'], ['43', 'Specialised construction activities', '전문직별 공사업'],
  ['45', 'Wholesale and retail trade and repair of motor vehicles and motorcycles', '자동차·이륜차 판매 및 수리업'], ['46', 'Wholesale trade, except of motor vehicles and motorcycles', '도매업(자동차 제외)'],
  ['47', 'Retail trade, except of motor vehicles and motorcycles', '소매업(자동차 제외)'],
  ['49', 'Land transport and transport via pipelines', '육상 운송 및 파이프라인 운송업'], ['50', 'Water transport', '수상 운송업'], ['51', 'Air transport', '항공 운송업'],
  ['52', 'Warehousing and support activities for transportation', '창고 및 운송관련 서비스업'], ['53', 'Postal and courier activities', '우편 및 택배업'],
  ['55', 'Accommodation', '숙박업'], ['56', 'Food and beverage service activities', '음식점 및 주점업'],
  ['58', 'Publishing activities', '출판업'], ['59', 'Motion picture, video and television programme production, sound recording and music publishing activities', '영상·오디오 기록물 제작 및 배급업'],
  ['60', 'Programming and broadcasting activities', '방송업'], ['61', 'Telecommunications', '통신업'], ['62', 'Computer programming, consultancy and related activities', '컴퓨터 프로그래밍, 시스템 통합 및 관리업'],
  ['63', 'Information service activities', '정보 서비스업'],
  ['64', 'Financial service activities, except insurance and pension funding', '금융업(보험·연금 제외)'], ['65', 'Insurance, reinsurance and pension funding, except compulsory social security', '보험 및 연금업'],
  ['66', 'Activities auxiliary to financial services and insurance activities', '금융 및 보험 관련 서비스업'], ['68', 'Real estate activities', '부동산업'],
  ['69', 'Legal and accounting activities', '법무 및 회계 서비스업'], ['70', 'Activities of head offices; management consultancy activities', '본사 및 경영 컨설팅 서비스업'],
  ['71', 'Architectural and engineering activities; technical testing and analysis', '건축기술, 엔지니어링 및 기술 시험·분석 서비스업'], ['72', 'Scientific research and development', '연구개발업'],
  ['73', 'Advertising and market research', '광고 및 시장조사업'], ['74', 'Other professional, scientific and technical activities', '기타 전문, 과학 및 기술 서비스업'], ['75', 'Veterinary activities', '수의업'],
  ['77', 'Rental and leasing activities', '임대업'], ['78', 'Employment activities', '고용 알선 및 인력 공급업'],
  ['79', 'Travel agency, tour operator reservation service and related activities', '여행사 및 여행 보조 서비스업'], ['80', 'Security and investigation activities', '경비 및 경호 서비스업'],
  ['81', 'Services to buildings and landscape activities', '사업시설 관리 및 조경 서비스업'], ['82', 'Office administrative, office support and other business support activities', '사업 지원 서비스업'],
  ['84', 'Public administration and defence; compulsory social security', '공공 행정, 국방 및 사회보장 행정'], ['85', 'Education', '교육 서비스업'],
  ['86', 'Human health activities', '보건업'], ['87', 'Residential care activities', '거주 복지시설 운영업'], ['88', 'Social work activities without accommodation', '비거주 복지시설 운영업'],
  ['90', 'Creative, arts and entertainment activities', '창작 및 예술관련 서비스업'], ['91', 'Libraries, archives, museums and other cultural activities', '도서관, 기록보존소, 박물관 및 기타 문화 관련 서비스업'],
  ['92', 'Gambling and betting activities', '사행시설 관리 및 운영업'], ['93', 'Sports activities and amusement and recreation activities', '스포츠 및 오락관련 서비스업'],
  ['94', 'Activities of membership organisations', '협회 및 단체'], ['95', 'Repair of computers and personal and household goods', '컴퓨터 및 개인·가정용품 수리업'],
  ['96', 'Other personal service activities', '기타 개인 서비스업'], ['97', 'Activities of households as employers of domestic personnel', '가구 내 고용활동'],
  ['98', 'Undifferentiated goods- and services-producing activities of private households for own use', '달리 분류되지 않은 자가 소비를 위한 가구의 재화·서비스 생산활동'],
  ['99', 'Activities of extraterritorial organisations and bodies', '국제 및 외국기관'],
];

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
/** Letters-only match tolerant of US/UK -ize/-ise spelling (the check compares wording, not spelling). */
const key = (s: string) => letters(s).replace(/iz/g, 'is');

export function buildIsic() {
  const src = srcDir();
  const naceDir = readdirSync(src).filter((d) => d.startsWith('NACE_Rev2_')).sort().pop();
  const isicDir = readdirSync(src).filter((d) => d.startsWith('ISIC_Rev4_')).sort().pop();
  if (!naceDir || !isicDir) throw new Error('NACE_Rev2_* or ISIC_Rev4_* folder missing in source');
  const txtPath = join(src, naceDir, 'KS-RA-07-015-EN.txt');
  if (!existsSync(txtPath)) execFileSync('pdftotext', [join(src, naceDir, 'KS-RA-07-015-EN.pdf'), txtPath]);
  const nace = key(readFileSync(txtPath, 'utf8'));
  const un = parseCsv(readFileSync(join(src, isicDir, 'ISIC_Rev_4_english_structure.txt'), 'utf8')).slice(1);
  const unSections = un.filter((r) => /^[A-U]$/.test(r[0])).map((r) => r[0]);
  const unDivisions = new Map<string, string>(); let sec = '';
  for (const r of un) { if (/^[A-U]$/.test(r[0])) sec = r[0]; else if (/^\d{2}$/.test(r[0])) unDivisions.set(r[0], sec); }
  const errors: string[] = [];
  if (unSections.join() !== S.map((s) => s[0]).join()) errors.push('section codes differ from UN ISIC Rev.4');
  if ([...unDivisions.keys()].join() !== D.map((d) => d[0]).join()) errors.push('division codes differ from UN ISIC Rev.4');
  for (const [c, t] of [...S, ...D]) if (!nace.includes(key(t))) errors.push(`${c} title not found in NACE Rev.2 text: ${t}`);
  if (errors.length) throw new Error(errors.join('\n'));
  writeJson('isic.json', {
    _note: 'ISIC Rev.4 sections and divisions for site activity selection. Korean titles are this project\'s translation (not the Korean Standard Industrial Classification).',
    provenance: {
      source: 'Eurostat (2008) NACE Rev. 2 – Statistical classification of economic activities in the European Community, Methodologies and Working papers KS-RA-07-015-EN',
      url: 'https://ec.europa.eu/eurostat/documents/3859598/5902521/KS-RA-07-015-EN.PDF', version: 'NACE Rev. 2 (2008); ISIC Rev. 4 sections and divisions (identical, para. 121)',
      licence: 'Eurostat re-use policy (Commission Decision 2011/833/EU): re-use authorised provided the source is acknowledged', licenceUrl: 'https://ec.europa.eu/eurostat/web/main/help/copyright-notice',
      attribution: 'Source: Eurostat, NACE Rev. 2 (2008). © European Communities, 2008. Section and division titles (identical to ISIC Rev. 4); Korean translation added by KYNES Institute.',
      accessed: ACCESSED, note: 'Codes checked against the UN ISIC Rev.4 structure file (https://unstats.un.org/unsd/classifications/Econ/isic), which is not redistributed.',
    },
    sections: S.map(([code, name, nameKo]) => ({ code, name, nameKo })),
    divisions: D.map(([code, name, nameKo]) => ({ code, section: unDivisions.get(code)!, name, nameKo })),
  });
  return [`isic: ${S.length} sections, ${D.length} divisions; all titles found in NACE Rev.2 text; codes equal UN ISIC Rev.4`];
}

if (isMain(import.meta.url)) console.log(buildIsic().join('\n'));
