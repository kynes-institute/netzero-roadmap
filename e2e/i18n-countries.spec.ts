import { test, expect, type Page, type Browser } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const ORIGIN = 'http://localhost:4176';
type Lang = 'ko' | 'en' | 'ja' | 'zh';
const SAMPLE_BTN: Record<Lang, string> = { ko: '예시 기업 보기', en: 'See an example', ja: '例の企業を表示', zh: '查看示例企业' };
const NEW_BTN: Record<Lang, string> = { ko: '새로 시작', en: 'Start new', ja: '新規作成', zh: '新建' };

async function fresh(page: Page, lang?: Lang) {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); if (l) localStorage.setItem('kynes-roadmap-lang', l); sessionStorage.setItem('init', '1'); }
  }, lang ?? '');
  await page.goto('/');
}
async function set(page: Page, sel: string, v: string) { const f = page.locator(sel); await f.fill(v); await f.press('Tab'); }
async function download(page: Page, act: string) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-act="${act}"]`).click()]);
  return { buf: readFileSync((await d.path())!), name: d.suggestedFilename() };
}
function unzipText(buf: Buffer): string {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16); let out = '';
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42); const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size); out += (method === 8 ? inflateRawSync(raw) : raw).toString('utf8') + '\n';
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
async function newCompany(page: Page, lang: Lang, country: string, name: string) {
  await fresh(page, lang);
  await page.getByRole('button', { name: NEW_BTN[lang] }).click();
  await page.locator('[data-bind="country"]').selectOption(country);
  await set(page, '[data-bind="company.name"]', name);
}

test('JP pack in Japanese: inputs, factors, report and exports', async ({ page }) => {
  await newCompany(page, 'ja', 'JP', 'テスト工業株式会社');
  await expect(page.locator('[data-bind="profile"] option')).toHaveText(['算定・報告・公表制度 令和8年提出用（電気：代替値）', '算定・報告・公表制度 令和8年提出用（電気：全国平均係数）']);
  await expect(page.locator('#pack-note')).toHaveAttribute('data-pack', 'complete');
  await page.locator('[data-go-rel="1"]').click();
  await expect(page.locator('.step-title')).toHaveText('エネルギー使用量');
  await expect(page.locator('.view')).toContainText('都市ガス使用量');
  // Test inputs only (not a sample company): 100 MWh, 10 thousand m3 city gas, 2 kL diesel, 3 kg R-32.
  for (const [k, v] of [['electricity', '100000'], ['city-gas', '10000'], ['diesel-mobile', '2000'], ['refrigerant-hfc-32', '3']]) await set(page, `[data-act-input="${k}"]`, v);
  await page.locator('[data-go="4"]').click();
  // 100 × 0.416 + 10 × 2.05 + 2 × 38.0 × 0.0188 × 44/12 + 3 × 0.677 = 69.3699
  await expect(page.locator('.kpi').first()).toContainText('69');
  await page.locator('[data-go="9"]').click();
  await expect(page.locator('.report h1')).toHaveText('テスト工業株式会社');
  const ledger = page.locator('#ledger-section ~ .table-wrap').first();
  await expect(ledger).toContainText('0.416');
  await expect(page.locator('.report')).toContainText('算定・報告・公表制度における算定方法・排出係数一覧');
  const x = await download(page, 'xlsx');
  const xml = unzipText(x.buf);
  for (const s of ['排出状況', '算定根拠', '電気（代替値・ロケーション基準）']) expect(xml).toContain(s);
  const c = await download(page, 'csv');
  expect(c.buf.toString('utf8')).toContain('項目');
});

test('JP national-average profile changes only the electricity factor', async ({ page }) => {
  await newCompany(page, 'en', 'JP', 'Test KK');
  await page.locator('[data-bind="profile"]').selectOption('jp-santei-r8-national');
  await page.locator('[data-go-rel="1"]').click();
  await set(page, '[data-act-input="electricity"]', '1000000');
  await page.locator('[data-go="4"]').click();
  await expect(page.locator('.kpi').first()).toContainText('423');
});

test('CN pack in Chinese: partial status shown on screen and in the report', async ({ page }) => {
  await newCompany(page, 'zh', 'CN', '测试制造有限公司');
  await expect(page.locator('#pack-note')).toHaveAttribute('data-pack', 'partial');
  await expect(page.locator('#pack-note')).toContainText('部分核实');
  await page.locator('[data-go-rel="1"]').click();
  await expect(page.locator('#pack-note')).toContainText('公告2025年第47号');
  // Licence note (owner decision, round 11: keep it visible): reuse terms not confirmed, numeric values with attribution only.
  await expect(page.locator('#pack-note')).toContainText('未能确认上述政府发布资料的再利用条件，因此仅收录数值并注明出处');
  // Test inputs only: 200 MWh, 5,000 m3 natural gas, 1 t diesel.
  for (const [k, v] of [['electricity', '200000'], ['natural-gas', '5000'], ['diesel-mobile', '1000']]) await set(page, `[data-act-input="${k}"]`, v);
  await page.locator('[data-go="4"]').click();
  // 200 × 0.5306 + 0.5 × 389.31 × 15.30e-3 × 0.99 × 44/12 + 1 × 43.33 × 20.20e-3 × 0.98 × 44/12 = 120.076
  await expect(page.locator('.kpi').first()).toContainText('120');
  await page.locator('[data-go="9"]').click();
  await expect(page.locator('#report-pack-note')).toContainText('部分核实');
  await expect(page.locator('#report-pack-note')).toContainText('仅收录数值并注明出处');
  await expect(page.locator('.report')).toContainText('关于发布2023年电力二氧化碳排放因子的公告');
  const x = await download(page, 'xlsx');
  expect(unzipText(x.buf)).toContain('核算依据');
  await page.locator('[data-go="8"]').click();
  await expect(page.locator('.view')).toContainText('GitHub');
});

for (const [locale, lang, h1, country] of [['ja-JP', 'ja', 'KYNES 削減ロードマップ', 'JP'], ['zh-CN', 'zh', 'KYNES 减排路线图', 'CN'], ['zh-TW', 'zh', 'KYNES 减排路线图', 'CN']] as const) {
  test(`first visit with browser language ${locale} opens the ${lang} interface and ${country} pack`, async ({ browser }: { browser: Browser }) => {
    const ctx = await browser.newContext({ locale });
    const page = await ctx.newPage();
    await fresh(page);
    await expect(page.locator('h1')).toHaveText(h1);
    await expect(page.locator('html')).toHaveAttribute('lang', lang === 'zh' ? 'zh-Hans' : lang);
    await page.getByRole('button', { name: NEW_BTN[lang] }).click();
    await expect(page.locator('[data-bind="country"]')).toHaveValue(country);
    await ctx.close();
  });
}

test('language switcher: KO, EN, JA and ZH', async ({ page }) => {
  await fresh(page, 'ko');
  await expect(page.locator('.langs button')).toHaveText(['KO', 'EN', 'JA', 'ZH']);
  await page.getByRole('button', { name: 'JA' }).click();
  await expect(page.locator('h1')).toHaveText('KYNES 削減ロードマップ');
  await expect(page.getByRole('button', { name: 'JA' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'ZH' }).click();
  await expect(page.locator('h1')).toHaveText('KYNES 减排路线图');
  await page.reload();
  await expect(page.locator('h1')).toHaveText('KYNES 减排路线图');
});

for (const lang of ['ja', 'zh'] as const) {
  test(`${lang}: sample report, Scope 3 and questionnaires are localised`, async ({ page }) => {
    await fresh(page, lang);
    await page.getByRole('button', { name: SAMPLE_BTN[lang] }).click();
    await page.locator('[data-go="3"]').click();
    await expect(page.locator('#s3-screening')).toContainText(lang === 'ja' ? '購入した製品・サービス' : '外购商品和服务');
    await page.locator('[data-go="9"]').click();
    const x = await download(page, 'xlsx');
    expect(unzipText(x.buf)).toContain(lang === 'ja' ? '発注元共通様式' : '采购方通用模板');
  });

  for (const [name, step] of [['start', 0], ['company', 1], ['energy', 2], ['scope3', 3], ['roadmap', 7], ['report', 9]] as const) {
    test(`accessibility (${lang}): no serious violations on ${name}`, async ({ page }) => {
      await fresh(page, lang);
      await page.getByRole('button', { name: SAMPLE_BTN[lang] }).click();
      if (step === 0) await page.locator('#home').click(); else await page.locator(`[data-go="${step}"]`).click();
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(bad.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    });
  }
}

for (const [lang, country] of [['ja', 'CN'], ['zh', 'JP']] as const) {
  test(`accessibility (${lang}): no serious violations on the ${country} energy step with the pack note`, async ({ page }) => {
    await newCompany(page, lang, country, 'A');
    await page.locator('[data-go-rel="1"]').click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  });
}

for (const lang of ['ko', 'en', 'ja', 'zh'] as const) {
  test(`privacy (${lang}): no request to any other origin across all steps, JP and CN packs`, async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); });
    await fresh(page, lang);
    await page.getByRole('button', { name: SAMPLE_BTN[lang] }).click();
    for (const step of [1, 2, 3, 4, 5, 6, 7, 8, 9]) await page.locator(`[data-go="${step}"]`).click();
    page.on('dialog', (d) => void d.accept());
    await page.locator('[data-go="1"]').click();
    for (const c of ['JP', 'CN']) {
      await page.locator('[data-bind="country"]').selectOption(c);
      await page.locator('[data-go="2"]').click();
      await page.locator('[data-go="9"]').click();
      await page.locator('[data-go="1"]').click();
    }
    expect(external).toEqual([]);
  });
}
