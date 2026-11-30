import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGIN = 'http://localhost:4176';

async function sample(page: Page, lang: 'ko' | 'en' = 'ko', extra?: Record<string, string>) {
  await page.addInitScript(([l, e]) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l as string); for (const [k, v] of Object.entries((e as Record<string, string>) || {})) localStorage.setItem(k, v); sessionStorage.setItem('init', '1'); }
  }, [lang, extra ?? {}] as const);
  await page.goto('/');
  if (!extra) await page.getByRole('button', { name: lang === 'ko' ? '예시 기업 보기' : 'See an example' }).click();
}
async function set(page: Page, sel: string, v: string) { const f = page.locator(sel); await f.fill(v); await f.press('Tab'); }
async function download(page: Page, act: string) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-act="${act}"]`).click()]);
  return readFileSync((await d.path())!);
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

/** Same Scope 3 data as examples/calc-input.kr.scope3.json: freight (cat 4) and hotel nights (cat 6) with UK proxy factors. */
async function enterScope3(page: Page) {
  await page.locator('[data-go="3"]').click();
  await page.locator('[data-s3scr="4"][data-k="relevance"]').selectOption('relevant');
  await set(page, '[data-s3scr="4"][data-k="reason"]', 'inbound freight paid by the company');
  await page.locator('[data-s3scr="6"][data-k="relevance"]').selectOption('relevant');
  await page.locator('[data-s3scr="15"][data-k="relevance"]').selectOption('not-relevant');
  await page.locator('[data-act="add-s3a"]').click();
  await page.locator('[data-s3a="0"][data-k="category"]').selectOption('4');
  await page.locator('[data-s3a="0"][data-k="factorId"]').selectOption('uk-freight-hgv-avg');
  await set(page, '[data-s3a="0"][data-k="amount"]', '12000');
  await page.locator('[data-act="add-s3a"]').click();
  await page.locator('[data-s3a="1"][data-k="category"]').selectOption('6');
  await page.locator('[data-s3a="1"][data-k="factorId"]').selectOption('uk-hotel-korea');
  await set(page, '[data-s3a="1"][data-k="amount"]', '10');
}

test('Scope 3 step: 15 categories with descriptions and no numeric defaults; activity rows calculate with sourced factors', async ({ page }) => {
  await sample(page);
  await page.locator('[data-go="3"]').click();
  await expect(page.locator('.step-title')).toHaveText('Scope 3 선별과 산정');
  await expect(page.locator('#s3-screening tbody tr')).toHaveCount(15);
  await expect(page.locator('#s3-screening tbody tr[data-rel="unknown"]')).toHaveCount(15);
  await expect(page.locator('[data-s3="total"]')).toContainText('0');
  await expect(page.locator('#s3-screening')).toContainText('업스트림 운송·유통');
  await enterScope3(page);
  await expect(page.locator('[data-s3src="0"]')).toContainText('대용 계수(영국)');
  await expect(page.locator('[data-s3src="0"]')).toContainText('27_304_3140_14_1');
  await expect(page.locator('[data-s3row="0"]')).toContainText('1.243');
  await expect(page.locator('[data-s3row="1"]')).toContainText('0.558');
  await expect(page.locator('[data-s3="total"]')).toContainText('1.801');
  await expect(page.locator('[data-s3="calculated"]')).toHaveText('4, 6');
  await expect(page.locator('[data-s3="screened"]')).toHaveText('3/15');
  await expect(page.locator('tr[data-s3cat="4"] [data-s3t]')).toHaveText('1.243');
  await expect(page.locator('#s3-ledger')).toContainText('12000 tkm × 0.00010356 tCO2e/tkm = 1.243 tCO2e');
  // A factor that does not fit a new category is replaced by one that does
  await page.locator('[data-s3a="0"][data-k="category"]').selectOption('5');
  await expect(page.locator('[data-s3a="0"][data-k="factorId"] option:checked')).toContainText('폐기물');
  await expect(page.locator('tr[data-s3cat="4"]')).toContainText('관련 있음으로 판단했으나 산정값 없음');
  // Near-term target is unchanged by Scope 3
  await page.locator('[data-go="5"]').click();
  await expect(page.locator('.kpi').nth(2)).toContainText('1,611');
});

test('Scope 3 spend-based: rows count only with a user factor and its source, and are marked as user factors', async ({ page }) => {
  await sample(page);
  await page.locator('[data-go="3"]').click();
  await page.locator('[data-act="add-s3s"]').click();
  await expect(page.locator('[data-s3s="0"][data-k="currency"]')).toHaveValue('KRW');
  await set(page, '[data-s3s="0"][data-k="amount"]', '5000000');
  await set(page, '[data-s3s="0"][data-k="factor"]', '0.0004');
  await expect(page.locator('[data-s3="total"]')).toContainText('0');
  await set(page, '[data-s3s="0"][data-k="source"]', 'Supplier EEIO table v1 (2024)');
  await set(page, '[data-s3s="0"][data-k="year"]', '2024');
  await expect(page.locator('[data-s3="total"]')).toContainText('2');
  await expect(page.locator('#s3-ledger')).toContainText('5000000 KRW × 0.0004 kgCO2e/KRW ÷ 1000 = 2 tCO2e');
  await expect(page.locator('#s3-ledger')).toContainText('사용자 계수');
  await expect(page.locator('tr[data-s3cat="1"]')).toContainText('지출 기반(사용자 계수) 포함');
});

test('Scope 3 in the report, ledger CSV, Excel and questionnaires; CDP 20.7 filled, other rows still "미산정"', async ({ page }) => {
  await sample(page);
  await enterScope3(page);
  await page.locator('[data-go="9"]').click();
  await expect(page.locator('#scope3-section [data-s3="total"]')).toContainText('1.801');
  await expect(page.locator('#scope3-section #s3-screening tbody tr')).toHaveCount(15);
  await expect(page.locator('#s3-ledger')).toContainText('10 room-night × 0.0558 tCO2e/room-night = 0.558 tCO2e');
  const csv = (await download(page, 'ledger-csv')).toString('utf8');
  expect(csv).toContain('Scope 3 · 범주 4');
  expect(csv).toContain('12000 tkm × 0.00010356 tCO2e/tkm = 1.243 tCO2e');
  const supplier = (await download(page, 'csv')).toString('utf8');
  expect(supplier).toContain('"Scope 3 배출량 (산정한 범주 합계)","1.8","tCO2e"');
  const xlsx = unzipText(await download(page, 'xlsx'));
  expect(xlsx).toContain('Scope 3 범주별 관련성 선별');
  expect(xlsx).toContain('inbound freight paid by the company');
  expect(xlsx).toContain('범주 4 (1.243 tCO2e); 범주 6 (0.558 tCO2e)');
  expect(xlsx).toContain('미산정');
  await expect(page.locator('#questionnaires')).toBeVisible();
});

test('Scope 3: reproducibility code changes with Scope 3, equals the offline CLI, and the verification package verifies', async ({ page }) => {
  const { execFileSync } = await import('node:child_process');
  const out = JSON.parse(execFileSync(process.execPath, ['cli/netzero-roadmap.ts', 'calc', 'examples/calc-input.kr.scope3.json'], { encoding: 'utf8' }));
  await sample(page);
  await page.locator('[data-go="9"]').click();
  const before = await page.locator('.report__cover code[data-fp]').textContent();
  await enterScope3(page);
  await page.locator('[data-go="9"]').click();
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(out.fingerprint.short);
  expect(out.fingerprint.short).not.toBe(before);
  const buf = await download(page, 'vp-save');
  const pkg = JSON.parse(buf.toString('utf8'));
  expect(pkg.results.scope3.total).toBe(1.801);
  expect(pkg.scope3Factors.map((f: any) => f.status)).toEqual(['proxy', 'proxy']);
  const file = join(tmpdir(), `vp-s3-${Date.now()}.json`);
  writeFileSync(file, buf);
  await page.setInputFiles('#verify-input', file);
  await expect(page.locator('#verify-result')).toHaveAttribute('data-ok', 'true');
  await expect(page.locator('[data-v="current"]')).toContainText('일치');
});

test('Scope 3 in the SBTi pre-check and the long-term all-scope view; near-term target stays Scope 1·2', async ({ page }) => {
  await sample(page);
  await enterScope3(page);
  await page.locator('[data-go="5"]').click();
  const row = page.locator('[data-crit="scope3"]');
  await expect(row).toHaveAttribute('data-status', 'check');
  await expect(row).toContainText('3/15');
  await expect(row).toContainText('1.801 tCO2e');
  await expect(row).toContainText('40% 미만');
  await page.locator('[data-bind="longTerm"]').check();
  await page.locator('[data-bind="longTermScope3"]').check();
  await expect(page.locator('#s3-longline')).toContainText('204 tCO2e');
  await expect(page.locator('#s3-longline')).toContainText('2,041');
  await page.locator('[data-go="7"]').click();
  await expect(page.locator('#s3-pathway')).toBeVisible();
  const planBefore = await page.locator('.kpi').first().textContent();
  // A measure marked Scope 3 leaves the near-term (Scope 1·2) pathway
  await page.locator('[data-go="6"]').click();
  await page.locator('[data-m="0"][data-k="scope"]').selectOption('3');
  await page.locator('[data-go="7"]').click();
  expect(await page.locator('.kpi').first().textContent()).not.toBe(planBefore);
});

test('Scope 3 for the UK and US uses national factors without proxies', async ({ page }) => {
  await sample(page, 'en');
  await page.locator('[data-go="1"]').click();
  page.once('dialog', (d) => d.accept());
  await page.locator('[data-bind="country"]').selectOption('US');
  await page.locator('[data-go="3"]').click();
  await expect(page.locator('#s3-activities .warn')).toHaveCount(0);
  await page.locator('[data-act="add-s3a"]').click();
  await page.locator('[data-s3a="0"][data-k="category"]').selectOption('6');
  await page.locator('[data-s3a="0"][data-k="factorId"]').selectOption('us-air-long');
  await set(page, '[data-s3a="0"][data-k="amount"]', '10000');
  await expect(page.locator('[data-s3src="0"]')).toContainText('Table 10');
  await expect(page.locator('[data-s3src="0"]')).toContainText('derived');
  await expect(page.locator('[data-s3="total"]')).toContainText('1.644');
});

test('old work files (before the Scope 3 step) open on the same screen', async ({ page }) => {
  const v2 = { v: 2, step: 4, isSample: false, country: 'KR', profile: 'kr-ets4-sar', ruleId: 'sbti-sme-near-term-v4.1', company: { name: '이전 파일', sector: '', sites: 1, baseYear: 2025 }, activity: { electricity: 1000000 }, measures: [], subsidyPct: 0, growthPct: 0 };
  await sample(page, 'ko', { 'kynes-roadmap-v1': JSON.stringify(v2) });
  await expect(page.locator('.step-title')).toHaveText('감축목표');
});

test('privacy: Scope 3 step, report and exports make no request to any other origin', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); });
  await sample(page);
  await enterScope3(page);
  await page.locator('[data-go="9"]').click();
  for (const act of ['xlsx', 'csv', 'ledger-csv', 'vp-save']) await download(page, act);
  expect(external).toEqual([]);
});

for (const [name, step, lang] of [['Scope 3 step (ko)', 3, 'ko'], ['Scope 3 step (en)', 3, 'en'], ['report with Scope 3', 9, 'ko'], ['roadmap with all-scope view', 7, 'ko']] as const) {
  test(`accessibility: no serious violations on ${name}`, async ({ page }) => {
    await sample(page, lang);
    await enterScope3(page);
    await page.locator('[data-act="add-s3s"]').click();
    if (step === 7) {
      await page.locator('[data-go="5"]').click();
      await page.locator('[data-bind="longTerm"]').check();
      await page.locator('[data-bind="longTermScope3"]').check();
    }
    await page.locator(`[data-go="${step}"]`).click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

test('print: the A4 report with the Scope 3 section has no horizontal overflow', async ({ page }) => {
  await sample(page);
  await enterScope3(page);
  await page.locator('[data-go="9"]').click();
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 673, height: 1000 });
  const overflow = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth; const out: string[] = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push(`document ${document.documentElement.scrollWidth}`);
    document.querySelectorAll('.report .table-wrap').forEach((el) => { if (el.scrollWidth > el.clientWidth + 1) out.push(el.querySelector('table')?.id || 'table'); });
    return out;
  });
  expect(overflow).toEqual([]);
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
});
