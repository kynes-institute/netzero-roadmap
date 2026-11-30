// Start screen (first-run) copy for both tracks, in every interface language.
import type { Lang } from './i18n.ts';

export interface HomeDict {
  eyebrow: string;
  lead: string;
  tracksH: string;
  roadmap: { h: string; lines: string[]; sample: string; new: string; resume: string };
  nature: { h: string; lines: string[]; sample: string; new: string; resume: string; langNote?: string };
  needH: string; need: string[];
  getH: string; get: string[];
  privacyH: string; privacy: string[];
}

const ko: HomeDict = {
  eyebrow: '탄소중립 경로와 자연·생물다양성 보고서 작성 도구',
  lead: '고객사나 공시 기준에서 배출량, 감축목표, 자연 관련 정보를 요청받은 기업이 사용량과 사업장 위치로 결과를 작성하는 오픈소스 도구입니다. 모든 수치에 출처와 버전이 붙고, 같은 입력이면 같은 결과가 나옵니다.',
  tracksH: '두 가지 작성 영역',
  roadmap: {
    h: '탄소중립 경로',
    lines: ['전력·연료·냉매 사용량으로 Scope 1·2 배출량을 산정하고 Scope 3 15개 범주를 선별합니다.', 'SBTi 중소기업 기준의 단기 감축목표와 2050년 넷제로 경로를 계산합니다.', '감축수단별 감축량·투자비·회수기간으로 연도별 로드맵을 정리합니다.'],
    sample: '예시 기업 보기', new: '새로 시작', resume: '이어서 작성',
  },
  nature: {
    h: '자연·생물다양성',
    lines: ['사업장 좌표로 보호지역 근접성(한국 국립공원, 잉글랜드 지정지역, 미국 PAD-US GAP 1·2, 일본 자연공원지역)과 물 스트레스를 확인합니다.', '업종별 자연 의존·영향과 위험·기회를 등급 합산 없이 정성적으로 정리합니다.', 'TNFD 핵심지표 19개와 권고 공시 14개 항목의 초안을 작성합니다(TNFD LEAP 방식).'],
    sample: '예시 사업장 보기', new: '사업장 입력 시작', resume: '작성 중인 사업장 열기',
  },
  needH: '준비할 자료',
  need: ['기준연도 12개월분 전기·가스 고지서', '연료 구매·사용량(경유·LPG 등)과 냉매 충전 기록', '운송·출장·폐기물 자료(Scope 3 산정 시)', '사업장 주소나 좌표, 부지 면적, 취수·배출수량(자연 영역)'],
  getH: '결과물',
  get: ['A4 보고서(브라우저 인쇄로 PDF 저장)', '엑셀 통합문서와 CSV', '원청 질의서 양식: 공통 양식, EFRAG VSME B3, KSSB 제2호, CDP 중소기업, TNFD 핵심지표', '검증 패키지(JSON)와 재현 확인 코드: 제3자가 같은 결과를 다시 계산할 수 있습니다'],
  privacyH: '데이터 보호',
  privacy: ['서버가 없습니다. 입력값은 이 브라우저와 직접 저장한 파일에만 남습니다.', '계정·로그인이 없고, 분석·추적 코드와 외부 글꼴·지도를 쓰지 않습니다.', '한 번 불러온 뒤에는 인터넷 연결 없이도 작동합니다.'],
};

const en: HomeDict = {
  eyebrow: 'Net-zero pathway and nature report builder',
  lead: 'An open-source tool for companies asked by customers or disclosure standards for emissions, reduction targets or nature-related information. It turns energy use and site locations into results in which every number carries its source and version, and the same inputs always give the same results.',
  tracksH: 'Two tracks',
  roadmap: {
    h: 'Net-zero pathway',
    lines: ['Scope 1·2 emissions from electricity, fuel and refrigerant use, and screening of the 15 Scope 3 categories.', 'A near-term target under the SBTi SME route and a 2050 net-zero pathway.', 'A year-by-year roadmap with reductions, investment and payback per measure.'],
    sample: 'See an example', new: 'Start new', resume: 'Continue',
  },
  nature: {
    h: 'Nature and biodiversity',
    lines: ['Protected-area proximity (Korean national parks, designated sites in England, US PAD-US GAP 1–2 areas, Japanese natural park areas) and water stress from site coordinates.', 'Priority dependencies, impacts, risks and opportunities by sector, recorded qualitatively without summing ratings.', 'Draft values for the 19 TNFD core global metrics and wording for the 14 recommended disclosures (TNFD LEAP approach).'],
    sample: 'See example sites', new: 'Begin with sites', resume: 'Open saved sites',
  },
  needH: 'What you need',
  need: ['Twelve months of electricity and gas bills for the base year', 'Fuel purchases or use (diesel, LPG and so on) and refrigerant top-up records', 'Freight, travel and waste data (for Scope 3 calculation)', 'Site addresses or coordinates, site area, water withdrawal and discharge (nature track)'],
  getH: 'What you get',
  get: ['A4 report (print to PDF from the browser)', 'Excel workbook and CSV files', 'Buyer questionnaire templates: generic supplier template, EFRAG VSME B3, KSSB No. 2, CDP SME, TNFD core metrics', 'Verification package (JSON) and reproducibility code, so a third party can recalculate the same results'],
  privacyH: 'Privacy',
  privacy: ['There is no server. Inputs stay in this browser and in files you save yourself.', 'No account or login, no analytics or trackers, no external fonts or map tiles.', 'Works without an internet connection once loaded.'],
};

const ja: HomeDict = {
  eyebrow: 'カーボンニュートラル経路と自然・生物多様性レポートの作成ツール',
  lead: '取引先や開示基準から排出量、削減目標、自然関連情報を求められた企業が、エネルギー使用量と事業所の位置から結果を作成するためのオープンソースツールです。すべての数値に出典とバージョンが付き、同じ入力からは同じ結果が得られます。',
  tracksH: '二つの作成領域',
  roadmap: {
    h: 'カーボンニュートラル経路',
    lines: ['電力・燃料・冷媒の使用量から Scope 1·2 排出量を算定し、Scope 3 の15カテゴリをスクリーニングします。', 'SBTi 中小企業ルートの短期削減目標と2050年ネットゼロ経路を計算します。', '削減対策ごとの削減量・投資額・投資回収年数から年次ロードマップを整理します。'],
    sample: '例の企業を表示', new: '新規作成', resume: '続きから作成',
  },
  nature: {
    h: '自然・生物多様性',
    lines: ['事業所の座標から保護地域への近接性（韓国の国立公園、イングランドの指定地域、米国 PAD-US の GAP 1·2、日本の自然公園地域）と水ストレスを確認します。', '業種別の自然への依存・影響とリスク・機会を、評価を合算せず定性的に整理します。', 'TNFD コア・グローバル指標19項目と推奨開示14項目の草案を作成します（TNFD LEAP アプローチ）。'],
    sample: '例の事業所を表示', new: '事業所の入力から開始', resume: '保存した事業所を開く',
    langNote: 'この領域の画面は現在英語で表示されます。',
  },
  needH: '準備する資料',
  need: ['基準年12か月分の電気・ガスの請求書', '燃料の購入量・使用量（軽油・LPG など）と冷媒の充塡記録', '輸送・出張・廃棄物のデータ（Scope 3 を算定する場合）', '事業所の住所または座標、敷地面積、取水量・排水量（自然領域）'],
  getH: '作成される成果物',
  get: ['A4レポート（ブラウザの印刷機能でPDF保存）', 'Excel ブックと CSV', '取引先質問票の様式：共通様式、EFRAG VSME B3、KSSB 第2号、CDP 中小企業、TNFD コア指標', '検証パッケージ（JSON）と再現確認コード：第三者が同じ結果を再計算できます'],
  privacyH: 'データの保護',
  privacy: ['サーバーはありません。入力値はこのブラウザと、自分で保存したファイルにのみ残ります。', 'アカウント・ログインは不要で、分析・トラッキングコードや外部のフォント・地図は使用しません。', '一度読み込んだ後は、インターネット接続なしでも動作します。'],
};

const zh: HomeDict = {
  eyebrow: '净零路径与自然·生物多样性报告编制工具',
  lead: '本开源工具面向被客户企业或披露准则要求提供排放量、减排目标或自然相关信息的企业，依据能源使用量和场所位置编制结果。每个数值均附有来源和版本，相同输入始终得到相同结果。',
  tracksH: '两个编制领域',
  roadmap: {
    h: '净零路径',
    lines: ['依据电力、燃料和制冷剂使用量核算 Scope 1·2 排放量，并筛查 Scope 3 的15个类别。', '计算 SBTi 中小企业路径的近期减排目标和2050年净零路径。', '按措施汇总减排量、投资额和回收期，形成逐年路线图。'],
    sample: '查看示例企业', new: '新建', resume: '继续编辑',
  },
  nature: {
    h: '自然·生物多样性',
    lines: ['依据场所坐标确认与保护地的距离（韩国国家公园、英格兰指定地区、美国 PAD-US GAP 1·2、日本自然公园地区）和水资源压力。', '按行业定性整理对自然的依赖、影响及风险与机遇，不对评级进行加总。', '编制 TNFD 19项核心全球指标和14项建议披露的草稿（TNFD LEAP 方法）。'],
    sample: '查看示例场所', new: '从录入场所开始', resume: '打开已保存的场所',
    langNote: '该领域的界面目前以英文显示。',
  },
  needH: '需准备的资料',
  need: ['基准年全年12个月的电费和燃气缴费单据', '燃料购买量或使用量（柴油、液化石油气等）和制冷剂充注记录', '运输、差旅和废弃物数据（核算 Scope 3 时）', '场所地址或坐标、占地面积、取水量和排水量（自然领域）'],
  getH: '输出成果',
  get: ['A4报告（通过浏览器打印保存为PDF）', 'Excel 工作簿和 CSV', '客户企业问卷模板：通用模板、EFRAG VSME B3、KSSB 第2号、CDP 中小企业、TNFD 核心指标', '核验包（JSON）和复现校验码：第三方可重新计算出相同结果'],
  privacyH: '数据保护',
  privacy: ['没有服务器。输入的数据仅保留在本浏览器和您自行保存的文件中。', '无需账户或登录，不使用分析、跟踪代码，也不加载外部字体或地图。', '首次加载后，无需联网也可使用。'],
};

export const HOME: Record<Lang, HomeDict> = { ko, en, ja, zh };
