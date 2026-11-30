import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGIN = 'http://localhost:4176';

async function open(page: Page, lang: 'ko' | 'en' | 'ja' | 'zh' = 'ko') {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l); sessionStorage.setItem('init', '1'); }
  }, lang);
  await page.goto('/');
  await page.locator('[data-track="nature"]').click();
}
async function fill(page: Page, sel: string, v: string) { const f = page.locator(sel); await f.fill(v); await f.press('Tab'); }
async function addSite(page: Page, i: number, o: { name: string; lat: string; lon: string; isic?: string; detail?: string; area?: string }) {
  await page.locator('[data-nact="add-site"]').click();
  await fill(page, `#ns-${i}-name`, o.name);
  await fill(page, `#ns-${i}-lat`, o.lat);
  await fill(page, `#ns-${i}-lon`, o.lon);
  if (o.area) await fill(page, `#ns-${i}-area`, o.area);
  if (o.isic) await page.locator(`#ns-${i}-isic`).selectOption(o.isic);
  if (o.detail) await fill(page, `#ns-${i}-isicd`, o.detail);
}
async function dl(page: Page, act: string): Promise<{ name: string; buf: Buffer }> {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-nact="${act}"]`).click()]);
  return { name: d.suggestedFilename(), buf: readFileSync((await d.path())!) };
}
/** Minimal ZIP reader (central directory + raw deflate) to inspect XLSX parts without dependencies. */
function unzip(buf: Buffer): Record<string, string> {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    out[name] = (method === 8 ? inflateRawSync(raw) : raw).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

test('nature LEAP flow (KR, 2 sites): Evaluate, Assess, core metrics, disclosures, report and exports', async ({ page }) => {
  await open(page);
  await fill(page, '#nco-name', '테스트화학');
  await fill(page, '#nco-year', '2025');
  await addSite(page, 0, { name: '양주 공장', lat: '37.75', lon: '127.06', isic: '20', area: '4.2' });
  await addSite(page, 1, { name: '전주 공장', lat: '35.8242', lon: '127.148', isic: '20', detail: '2011', area: '6.8' });
  // Dependencies and impacts: one user mark per site, and an ENCORE file for 2011.
  await page.locator('[data-ngo="3"]').click();
  await page.locator('[data-check-site="0"] details.nchk summary').click();
  await page.locator('[data-check-site="0"] select[data-key="prs:water-pollutants"]').selectOption('yes');
  const csv = 'ISIC Unique code,ISIC Class,Water supply,Pollination\nC_20_201_2011,Manufacture of basic chemicals,H,VL\n';
  await page.locator('#encore-input').setInputFiles({ name: 'encore_dependency_ratings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#encore-files')).toBeVisible();

  // Evaluate: VH/H ENCORE item and the user mark are listed; VL is counted, not listed; sensitive-location line.
  await page.locator('[data-ngo="4"]').click();
  const e0 = page.locator('[data-eval-site="0"]'), e1 = page.locator('[data-eval-site="1"]');
  await expect(e0.locator('[data-sens]')).toContainText('북한산국립공원 5 km 이내');
  await expect(e0.locator('tbody tr[data-prio-src="user"]')).toContainText('수질 오염물질');
  await expect(e1.locator('[data-sens]')).toContainText('C3.0 물 부족 지역');
  await expect(e1.locator('tbody tr[data-prio-src="encore"]')).toHaveCount(1);
  await expect(e1.locator('tbody tr[data-prio-src="encore"]')).toContainText('ENCORE 등급 H');
  await expect(e1).toContainText('ENCORE 등급 2건 중 높음 미만 1건');
  await expect(e1.locator('a[href*="LEAP-Guidance-2.0"][href$="#page=112"]')).toHaveCount(1);
  await expect(page.locator('.view')).toContainText('등급은 합산하거나 점수로 바꾸지 않습니다');

  // Assess: horizons and one risk entry.
  await page.locator('[data-ngo="5"]').click();
  await fill(page, '#nhz-short', '1년 이내'); await fill(page, '#nhz-medium', '1~5년'); await fill(page, '#nhz-long', '5년 초과');
  await page.locator('[data-nact="add-risk"]').click();
  await expect(page.locator('[data-ro="0"] [data-issues]')).toContainText('내용 없음');
  await page.locator('#nro-0-cat').selectOption('chronic');
  await fill(page, '#nro-0-desc', '전주 공장 용수 공급 제약');
  await page.locator('#nro-0-li').selectOption('medium');
  await page.locator('#nro-0-mg').selectOption('high');
  await page.locator('#nro-0-hz').selectOption('medium');
  await page.locator('[data-ro="0"] input[data-site-id]').nth(1).check();
  await fill(page, '#nro-0-resp', '재이용 설비 검토');
  await expect(page.locator('[data-ro="0"] [data-issues]')).toHaveCount(0);
  await expect(page.locator('#register-summary')).toContainText('위험 1건, 기회 0건');
  await page.locator('#ro-defs summary').click();
  await expect(page.locator('#ro-defs')).toContainText('Gradual changes to the state of nature');
  await expect(page.locator('#ro-defs')).toContainText('CC BY 4.0');
  // An opportunity cannot keep a risk category.
  await page.locator('[data-nact="add-opp"]').click();
  await expect(page.locator('#nro-1-cat option[value="chronic"]')).toHaveCount(0);
  await page.locator('[data-ro="1"] [data-nact="del-ro"]').click();

  // Core metrics: water volumes give C3.0 and C2.1; C1.0 from site areas; a user entry and a not-applicable row.
  await page.locator('[data-ngo="6"]').click();
  await fill(page, '[data-nwater="0"][data-k="withdrawalM3"]', '52000');
  await fill(page, '[data-nwater="0"][data-k="dischargeM3"]', '41000');
  await fill(page, '[data-nwater="1"][data-k="withdrawalM3"]', '86000');
  await fill(page, '[data-nwater="1"][data-k="dischargeM3"]', '63000');
  await page.locator('[data-nwater="1"][data-k="waterSource"]').selectOption('groundwater');
  const m = (id: string) => page.locator(`#metrics-table tr[data-metric="${id}"]`);
  await expect(m('C3.0')).toHaveAttribute('data-status', 'calculated');
  await expect(m('C3.0').locator('[data-mval]')).toHaveText('86,000');
  await expect(m('C3.0').locator('[data-part="consumption"]')).toContainText('23,000');
  await expect(m('C3.0')).toContainText('수원: 지하수');
  await expect(m('C2.1').locator('[data-mval]')).toHaveText('104,000');
  await expect(m('C1.0').locator('[data-mval]')).toHaveText('0.11');
  await expect(m('GHG')).toHaveAttribute('data-status', 'not-calculated');
  await m('C2.4').locator('summary').first().click();
  await fill(page, '#nmet-C2_4-nox', '3.1');
  await expect(m('C2.4')).toHaveAttribute('data-status', 'user');
  await m('C4.0').locator('summary').first().click();
  await page.locator('#nmet-C4_0-na').check();
  await fill(page, '#nmet-C4_0-reason', '해당 활동 없음');
  await expect(m('C4.0')).toHaveAttribute('data-status', 'not-applicable');
  await expect(m('C7.0')).toHaveAttribute('data-status', 'not-calculated');
  await expect(page.locator('#metrics-table tbody tr')).toHaveCount(19);

  // Disclosures: 14 items; drafts from inputs; an edit is kept and can be reverted.
  await page.locator('[data-ngo="7"]').click();
  await expect(page.locator('article[data-disc]')).toHaveCount(14);
  await expect(page.locator('[data-disc="STR-D"] textarea')).toHaveValue(/양주 공장: 보호지역 북한산국립공원 5 km 이내/);
  await expect(page.locator('[data-disc="STR-D"] textarea')).toHaveValue(/전주 공장: 물 스트레스 높음 이상/);
  await expect(page.locator('[data-disc="STR-A"] textarea')).toHaveValue(/기간 정의: 단기 1년 이내/);
  await expect(page.locator('[data-disc="MT-B"] textarea')).toHaveValue(/C3\.0 .*86,000 m³/);
  await expect(page.locator('[data-disc="GOV-A"]')).toHaveAttribute('data-status', 'missing');
  await fill(page, '[data-disc="GOV-A"] textarea', '이사회 산하 ESG위원회가 반기마다 보고받습니다.');
  await expect(page.locator('[data-disc="GOV-A"]')).toHaveAttribute('data-status', 'edited');
  await page.locator('[data-disc="GOV-A"] [data-nact="ds-reset"]').click();
  await expect(page.locator('[data-disc="GOV-A"]')).toHaveAttribute('data-status', 'missing');
  await fill(page, '[data-disc="GOV-A"] textarea', '이사회 산하 ESG위원회가 반기마다 보고받습니다.');

  // Report.
  await page.locator('[data-ngo="8"]').click();
  const rp = page.locator('#nature-report');
  await expect(rp.locator('.report__cover h1')).toHaveText('테스트화학');
  await expect(rp.locator('.report__cover code[data-fp]')).toHaveText(/^[0-9a-f]{12}$/);
  for (const id of ['nr-scope', 'nr-locate', 'nr-evaluate', 'nr-assess', 'nr-metrics', 'nr-disclosures', 'nr-sources', 'nr-limits']) await expect(rp.locator(`#${id}`)).toBeVisible();
  await expect(rp.locator('svg[data-map]')).toHaveCount(2);
  await expect(rp.locator('#register-table tbody tr')).toHaveCount(1);
  await expect(rp.locator('#disclosure-table tr[data-disc-row="GOV-A"]')).toContainText('ESG위원회');
  await expect(rp.locator('#report-sources')).toContainText('WRI Aqueduct');
  await expect(rp.locator('#report-sources')).toContainText('encore_dependency_ratings.csv');
  await expect(page.locator('#nrp-mode option[value="integrated"]')).toBeDisabled();
  const code = await rp.locator('.report__cover code[data-fp]').textContent();

  // XLSX: six sheets with the metric table and the reproducibility code.
  const x = await dl(page, 'n-xlsx');
  expect(x.name).toBe('테스트화학_자연보고서.xlsx');
  const parts = unzip(x.buf);
  for (const n of ['사업장', '위치확인', '의존·영향', '위험·기회', 'TNFD 핵심지표', '공시 대응']) expect(parts['xl/workbook.xml']).toContain(`name="${n}"`);
  const all = Object.entries(parts).filter(([k]) => k.startsWith('xl/')).map(([, v]) => v).join('\n');
  for (const t of ['C3.0', 'Annex 1 Table 3, p. 102', 'Σ 52000 × 0 + 86000 × 1 = 86000 m³', 'ESG위원회', code!, 'Source: WRI Aqueduct']) expect(all).toContain(t);
  // CSV.
  const c = await dl(page, 'n-csv');
  const text = c.buf.toString('utf8');
  expect(text).toContain('C3.0'); expect(text).toContain('86000'); expect(text).toContain('해당 없음');
  // Verification package with the nature part; checking it reproduces the results.
  const v = await dl(page, 'n-vp-save');
  const pkg = JSON.parse(v.buf.toString('utf8'));
  expect(pkg.calculation.nature.sites).toHaveLength(2);
  expect(pkg.calculation.nature.datasets.map((d: any) => d.id)).toEqual(expect.arrayContaining(['kr-knps', 'aqueduct-bws', 'gb-KOR-ADM1']));
  expect(pkg.results.nature.metrics.find((r: any) => r.id === 'C3.0').value).toBe(86000);
  expect(JSON.stringify(pkg)).not.toContain('양주 공장');
  expect(JSON.stringify(pkg)).not.toContain('ESG위원회');
  expect(pkg.fingerprint.short).toBe(code);
  const file = join(tmpdir(), `nature-vp-${Date.now()}.json`); writeFileSync(file, v.buf);
  await page.locator('#verify-input').setInputFiles(file);
  await expect(page.locator('#verify-result')).toHaveAttribute('data-ok', 'true');
  // Tampered nature input is detected.
  pkg.calculation.nature.sites[0].withdrawalM3 = 1; writeFileSync(file, JSON.stringify(pkg));
  await page.locator('#verify-input').setInputFiles(file);
  await expect(page.locator('#verify-result')).toHaveAttribute('data-ok', 'false');
});

test('nature example company (EN) and the combined climate and nature report', async ({ page }) => {
  // Climate sample first, then the nature example.
  await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', 'en'); sessionStorage.setItem('init', '1'); } });
  await page.goto('/');
  await page.getByRole('button', { name: 'See an example' }).click();
  await page.locator('[data-track="nature"]').click();
  await page.locator('[data-nact="sample"]').click();
  await expect(page.locator('.badge--sample')).toContainText('Example: Example Chemicals Co. (fictional)');
  await page.locator('[data-ngo="6"]').click();
  const ghg = page.locator('#metrics-table tr[data-metric="GHG"]');
  await expect(ghg).toHaveAttribute('data-status', 'calculated');
  await expect(ghg.locator('[data-part="scope1"]')).toBeVisible();
  await expect(page.locator('#metrics-table tr[data-metric="C3.0"] [data-mval]')).toHaveText('86,000');
  await page.locator('[data-ngo="5"]').click();
  await expect(page.locator('fieldset[data-ro]')).toHaveCount(3);
  await page.locator('[data-ngo="8"]').click();
  await expect(page.locator('#nature-report .report__eyebrow')).toContainText('Nature-related report (TNFD LEAP) (example)');
  await page.locator('#nrp-mode').selectOption('integrated');
  const rp = page.locator('#nature-report');
  await expect(rp.locator('.report__eyebrow')).toContainText('Combined climate and nature report');
  await expect(rp.locator('#part-climate')).toBeVisible();
  await expect(rp.locator('#part-nature')).toBeVisible();
  await expect(rp.locator('.climate-part #scope3-section')).toBeAttached();
  await expect(rp.locator('#disclosure-table tr[data-disc-row="STR-D"]')).toContainText('Yangju plant (example): protected area Bukhansan National Park, within 5 km');
  const x = await dl(page, 'n-xlsx');
  const parts = unzip(x.buf);
  for (const n of ['Climate summary', 'Sites', 'TNFD core metrics', 'Disclosures']) expect(parts['xl/workbook.xml']).toContain(`name="${n}"`);
  // The climate workbook gets a TNFD core metrics sheet filled from the nature workspace.
  await page.locator('[data-track="roadmap"]').click();
  await page.locator('[data-go="9"]').click();
  await expect(page.locator('#questionnaires tbody tr', { hasText: 'TNFD core metrics' })).toBeVisible();
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="xlsx"]').click()]);
  const cw = unzip(readFileSync((await d.path())!));
  expect(cw['xl/workbook.xml']).toContain('name="TNFD core metrics"');
  const call = Object.entries(cw).filter(([k]) => k.startsWith('xl/')).map(([, v]) => v).join('\n');
  expect(call).toContain('Withdrawal from water-scarce areas 86000 m³');
  expect(call).toContain('19 February 2027');
});

test('privacy: every new Nature step, exports and the verification package make no request to any other origin', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); });
  await open(page);
  await page.locator('[data-nact="sample"]').click();
  for (const s of [1, 2, 3, 4, 5, 6, 7, 8]) { await page.locator(`[data-ngo="${s}"]`).click(); await expect(page.locator('h1.step-title')).toBeVisible(); }
  await page.locator('#nrp-mode').selectOption('nature');
  await dl(page, 'n-xlsx'); await dl(page, 'n-csv'); await dl(page, 'n-vp-save');
  expect(external).toEqual([]);
});

for (const lang of ['ko', 'en'] as const) {
  test(`axe (${lang}): Evaluate, Assess, metrics, disclosures and report have no WCAG 2 A/AA violations`, async ({ page }) => {
    await open(page, lang);
    await page.locator('[data-nact="sample"]').click();
    for (const step of [4, 5, 6, 7, 8]) {
      await page.locator(`[data-ngo="${step}"]`).click();
      if (step === 5) await page.locator('#ro-defs summary').click();
      if (step === 6) await page.locator('#metrics-table tr[data-metric="C2.2"] summary').first().click();
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), `step ${step}`).toEqual([]);
    }
  });
}

test('nature (ja, zh): report, disclosure drafts, XLSX and CSV are in the interface language', async ({ page }) => {
  await open(page, 'ja');
  await page.locator('[data-nact="sample"]').click();
  for (const lang of ['ja', 'zh'] as const) {
    await page.locator(`[data-lang="${lang}"]`).click();
    await page.locator('[data-ngo="7"]').click();
    await expect(page.locator('#app')).toContainText(lang === 'ja' ? '[要作成：' : '[待撰写：');
    await expect(page.locator('#app')).not.toContainText('[To be written');
    await page.locator('[data-ngo="8"]').click();
    await expect(page.locator('h1.step-title')).toHaveText(lang === 'ja' ? 'レポート' : '报告');
    await expect(page.locator('#nr-disclosures')).toHaveText(lang === 'ja' ? 'TNFD 推奨開示' : 'TNFD 建议披露');
    const x = await dl(page, 'n-xlsx');
    expect(x.name).toContain(lang === 'ja' ? '自然レポート' : '自然报告');
    const files = unzip(x.buf);
    expect(Object.values(files).join('\n')).toContain(lang === 'ja' ? 'リスク・機会' : '风险与机遇');
    const c = await dl(page, 'n-csv');
    expect(c.buf.toString('utf8')).toContain(lang === 'ja' ? '計算済み' : '已计算');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  }
});

test('a table that scrolls horizontally is keyboard-reachable; axe passes on narrow windows (fonts differ by platform)', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 900 });
  await open(page, 'en');
  await page.locator('[data-nact="sample"]').click();
  for (const step of [3, 6, 8]) {
    await page.locator(`[data-ngo="${step}"]`).click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), `step ${step}`).toEqual([]);
  }
  // A wrapper is a named tab stop exactly when it overflows.
  const wraps = () => page.locator('.table-wrap').evaluateAll((els) => els.map((el) => ({ over: el.scrollWidth > el.clientWidth + 1, tab: el.getAttribute('tabindex'), role: el.getAttribute('role'), label: !!el.getAttribute('aria-label') })));
  const mismatches = async () => (await wraps()).filter((w) => (w.over ? w.tab !== '0' || w.role !== 'region' || !w.label : w.tab !== null || w.role !== null)).length;
  const narrow = await wraps();
  expect(narrow.some((w) => w.over)).toBe(true);
  expect(await mismatches()).toBe(0);
  // Widening the window takes wrappers that no longer overflow out of the tab order.
  await page.setViewportSize({ width: 3000, height: 900 });
  await expect.poll(async () => (await wraps()).filter((w) => w.over).length).toBeLessThan(narrow.filter((w) => w.over).length);
  await expect.poll(mismatches).toBe(0);
  // Climate track report at the same narrow width.
  await page.setViewportSize({ width: 480, height: 900 });
  await page.locator('[data-track="roadmap"]').click();
  await page.locator('[data-act="sample"]').first().click();
  await page.locator('[data-go="9"]').click();
  await expect(page.locator('#ledger')).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), 'climate').toEqual([]);
});
