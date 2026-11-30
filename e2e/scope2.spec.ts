import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGIN = 'http://localhost:4176';

async function sample(page: Page, lang: 'ko' | 'en' = 'ko') {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l); sessionStorage.setItem('init', '1'); }
  }, lang);
  await page.goto('/');
  await page.getByRole('button', { name: lang === 'ko' ? '예시 기업 보기' : 'See an example' }).click();
}
async function set(page: Page, sel: string, v: string) { const f = page.locator(sel); await f.fill(v); await f.press('Tab'); }
/** Add one REC row of 1000 MWh (vintage = base year by default) and optionally confirm the quality criteria. */
async function addRec(page: Page, confirm = true) {
  await page.locator('[data-go="2"]').click();
  await page.locator('[data-act="add-ins"]').click();
  await set(page, '[data-ins="0"][data-k="mwh"]', '1000');
  await set(page, '[data-ins="0"][data-k="ref"]', 'REC-2025-000123');
  if (confirm) await page.locator('[data-ins="0"][data-k="qualityConfirmed"]').check();
}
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

test('target: default is SBTi Checklist v4.1 Table 1 (21% for 2025→2030); target year and legacy option are selectable', async ({ page }) => {
  await sample(page);
  await page.locator('[data-go="4"]').click();
  await expect(page.locator('[data-bind="ruleId"]')).toHaveValue('sbti-sme-near-term-v4.1');
  await expect(page.locator('.kpi').nth(1)).toContainText('21%');
  await expect(page.locator('.kpi').nth(2)).toContainText('1,611');
  await expect(page.locator('#sbti-version')).toContainText('2027년 2월 1일');
  await page.locator('[data-bind="targetYear"]').selectOption('2035');
  await expect(page.locator('.kpi').nth(1)).toContainText('42%');
  await expect(page.locator('[data-crit="ambition"]')).toHaveAttribute('data-status', 'met');
  await expect(page.locator('[data-crit="target-year"]')).toHaveAttribute('data-status', 'check');
  await page.locator('[data-bind="ruleId"]').selectOption('sbti-sme-near-term-v1');
  await expect(page.locator('.kpi').nth(1)).toContainText('42%');
  await expect(page.locator('[data-bind="targetYear"]')).toHaveCount(0);
});

test('market-based Scope 2: a confirmed REC lowers market-based Scope 2 everywhere; location-based is unchanged', async ({ page }) => {
  await sample(page);
  await page.locator('[data-go="8"]').click();
  const before = await page.locator('.report__cover code[data-fp]').textContent();
  await addRec(page);
  const panel = page.locator('#instrument-register');
  await expect(panel.locator('[data-s2="location"]')).toContainText('1,454.1');
  await expect(panel.locator('[data-s2="market"]')).toContainText('999.7');
  await expect(panel.locator('[data-ins-status="applied"]')).toHaveCount(1);
  await expect(panel).toContainText('residual mix');
  await expect(page.locator('.side')).toContainText('1,000'); // summary row: market-based 999.68 → "1,000"
  await page.locator('[data-go="3"]').click();
  await expect(page.locator('.kpi').nth(2)).toContainText('1,454');
  await expect(page.locator('.kpi').nth(2)).toContainText('시장 기반 1,000 t');
  await expect(page.locator('#energy-table')).toContainText('2,638.056');
  await expect(page.locator('#energy-table tbody tr').first()).toContainText('1,000.000');
  await page.locator('[data-go="8"]').click();
  await expect(page.locator('#scope2-section')).toContainText('999.7');
  await expect(page.locator('#market-ledger')).toContainText('(3200 − 1000) MWh × 0.4544 tCO2e/MWh + 1000 MWh × 0 tCO2e/MWh = 999.68 tCO2e');
  await expect(page.locator('#energy-ledger')).toContainText('210 천Nm3 × 1000 Nm3/천Nm3 × 38.5 MJ/Nm3 (NCV) = 2245.833 MWh');
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(/^[0-9a-f]{12}$/);
  await expect(page.locator('.report__cover code[data-fp]')).not.toHaveText(before!);

  const xlsx = unzipText(await download(page, 'xlsx'));
  for (const name of ['Scope 2 계약수단', '에너지(MWh)']) expect(xlsx).toContain(`name="${name}"`);
  expect(xlsx).toContain('REC-2025-000123');
  expect(xlsx).toContain('B31 시장기반');
  expect(xlsx).toContain('20.5 · market-based');
  expect(xlsx).toContain('2245.833');
  const csv = (await download(page, 'csv')).toString('utf8');
  expect(csv).toContain('"Scope 2 배출량(시장 기반)","999.7"');

  const pkgBuf = await download(page, 'vp-save');
  const pkg = JSON.parse(pkgBuf.toString('utf8'));
  expect(pkg.results.scope2Market).toBe(999.68);
  expect(pkg.calculation.instruments[0]).toMatchObject({ type: 'rec', mwh: 1000, vintage: 2025, ref: 'REC-2025-000123', qualityConfirmed: true });
  const file = join(tmpdir(), `vp-s2-${Date.now()}.json`); writeFileSync(file, pkgBuf);
  await page.setInputFiles('#verify-input', file);
  await expect(page.locator('#verify-result')).toHaveAttribute('data-ok', 'true');
});

test('market-based Scope 2: an unconfirmed instrument is excluded and the reason is shown', async ({ page }) => {
  await sample(page, 'en');
  await addRec(page, false);
  const panel = page.locator('#instrument-register');
  await expect(panel.locator('[data-ins-status="excluded"]')).toContainText('quality criteria not confirmed');
  await expect(panel.locator('[data-s2="market"]')).toContainText('1,454.1');
  await set(page, '[data-ins="0"][data-k="vintage"]', '2023');
  await page.locator('[data-ins="0"][data-k="qualityConfirmed"]').check();
  await expect(panel.locator('[data-ins-status="applied"]')).toContainText('vintage differs from the reporting year');
});

test('quick links in the summary panel open the ledger, pre-check, questionnaires and verification sections', async ({ page }) => {
  await sample(page);
  await page.locator('[data-go="3"]').click();
  for (const [name, id] of [['검증 패키지', 'verification'], ['원청 질의서 양식', 'questionnaires'], ['산정 근거표', 'ledger-section']] as const) {
    await page.locator('[data-go="3"]').click();
    await page.locator('.jump').getByRole('button', { name }).click();
    await expect(page.locator(`#${id}`)).toBeInViewport();
  }
  await page.locator('[data-go="1"]').click();
  await page.locator('.jump').getByRole('button', { name: 'SBTi 사전점검' }).click();
  await expect(page.locator('#sbti-precheck')).toBeInViewport();
  await page.locator('[data-go="8"]').click();
  await expect(page.locator('.report-nav a')).toHaveCount(4);
  await expect(page.locator('#questionnaires tbody tr')).toHaveCount(5);
});

test('print: the A4 report has no horizontal overflow and renders to PDF', async ({ page }) => {
  await sample(page);
  await addRec(page);
  await page.locator('[data-go="8"]').click();
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(/^[0-9a-f]{12}$/);
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 673, height: 1000 }); // A4 width 210 mm − 2 × 16 mm margins ≈ 673 CSS px
  const overflow = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth; const out: string[] = [];
    if (document.documentElement.scrollWidth > vw + 1) out.push(`document ${document.documentElement.scrollWidth}`);
    document.querySelectorAll('.report .table-wrap').forEach((el) => { if (el.scrollWidth > el.clientWidth + 1) out.push(el.querySelector('table')?.id || 'table'); });
    return out;
  });
  expect(overflow).toEqual([]);
  await expect(page.locator('.report-nav')).toBeHidden();
  await expect(page.locator('#questionnaires')).toBeHidden();
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
});

test('privacy: register, energy table and quick links make no request to any other origin', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); });
  await sample(page, 'en');
  await addRec(page);
  await page.locator('[data-go="3"]').click();
  await page.locator('.jump').getByRole('button', { name: 'Verification package' }).click();
  await download(page, 'xlsx');
  expect(external).toEqual([]);
});

for (const [name, step] of [['energy with instrument register', 2], ['emissions with energy table', 3], ['report with Scope 2 section', 8]] as const) {
  test(`accessibility: no serious violations on ${name}`, async ({ page }) => {
    await sample(page);
    await addRec(page);
    await page.locator(`[data-go="${step}"]`).click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}
