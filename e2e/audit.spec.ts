import { test, expect, type Page, type Download } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGIN = 'http://localhost:4176';

async function fresh(page: Page, lang: 'ko' | 'en') {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l); sessionStorage.setItem('init', '1'); }
  }, lang);
  await page.goto('/');
}
async function sampleReport(page: Page, lang: 'ko' | 'en' = 'ko') {
  await fresh(page, lang);
  await page.getByRole('button', { name: lang === 'ko' ? '예시 기업 보기' : 'See an example' }).click();
  await page.locator('[data-go="8"]').click();
}
async function download(page: Page, act: string): Promise<{ d: Download; buf: Buffer }> {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-act="${act}"]`).click()]);
  const path = await d.path();
  return { d, buf: readFileSync(path!) };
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

test('report: calculation ledger with formula and source, and a 12-character reproducibility code', async ({ page }) => {
  await sampleReport(page);
  const ledger = page.locator('#ledger');
  await expect(ledger).toBeVisible();
  await expect(ledger.locator('tbody tr')).toHaveCount(4);
  await expect(ledger).toContainText('3200 MWh × 0.4544 tCO2e/MWh = 1454.08 tCO2e');
  await expect(ledger).toContainText('제4차 계획기간 국가 배출권 할당계획');
  const code = page.locator('.report__cover code[data-fp]');
  await expect(code).toHaveText(/^[0-9a-f]{12}$/);
  const first = await code.textContent();
  // Same input after a reload (fresh page, new crypto context) gives the same code.
  await page.reload();
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(first!);
  // Changing an input changes the code.
  await page.locator('[data-go="2"]').click();
  const f = page.locator('[data-act-input="electricity"]'); await f.fill('3200001'); await f.press('Tab');
  await page.locator('[data-go="8"]').click();
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(/^[0-9a-f]{12}$/);
  await expect(page.locator('.report__cover code[data-fp]')).not.toHaveText(first!);
});

test('verification package: save, re-open, recompute and match; a changed factor is listed', async ({ page }) => {
  await sampleReport(page);
  const code = await page.locator('.report__cover code[data-fp]').textContent();
  const { buf } = await download(page, 'vp-save');
  const pkg = JSON.parse(buf.toString('utf8'));
  expect(pkg.schema).toBe('kynes-netzero-verification/1');
  expect(pkg.fingerprint.short).toBe(code);
  expect(pkg.factors.length).toBe(4);
  expect(pkg.factors.every((f: any) => f.source.url.startsWith('https://'))).toBe(true);
  const file = join(tmpdir(), `vp-${Date.now()}.json`);
  writeFileSync(file, buf);
  await page.setInputFiles('#verify-input', file);
  const panel = page.locator('#verify-result');
  await expect(panel).toHaveAttribute('data-ok', 'true');
  await expect(panel.locator('[data-v="reproduced"]')).toContainText('일치');
  await expect(panel.locator('[data-v="current-code"]')).toContainText('일치');
  await expect(panel.locator('#factor-diffs')).toHaveCount(0);

  // Edit a factor inside the package without updating its results: the package no longer reproduces itself,
  // the stored code is broken, today's dataset still reproduces the stated results, and the factor difference is listed.
  const old = JSON.parse(buf.toString('utf8'));
  old.factors.find((f: any) => f.id === 'electricity').tco2ePerUnit = 0.4567;
  const file2 = join(tmpdir(), `vp-old-${Date.now()}.json`);
  writeFileSync(file2, JSON.stringify(old));
  await page.setInputFiles('#verify-input', file2);
  await expect(panel).toHaveAttribute('data-ok', 'false');
  await expect(panel.locator('[data-v="reproduced"]')).toContainText('불일치');
  await expect(panel.locator('[data-v="intact"]')).toContainText('불일치');
  await expect(panel.locator('[data-v="current"]')).toContainText('일치');
  await expect(panel.locator('[data-v="current"]')).not.toContainText('불일치');
  await expect(panel.locator('#factor-diffs')).toContainText('0.4567');
  await expect(panel.locator('#factor-diffs')).toContainText('0.4544');
});

test('Excel export contains the calculation basis and questionnaire sheets; uncomputed fields say 미산정', async ({ page }) => {
  await sampleReport(page);
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(/^[0-9a-f]{12}$/);
  const { buf } = await download(page, 'xlsx');
  const parts = unzip(buf);
  const wb = parts['xl/workbook.xml'];
  for (const name of ['배출 현황', '산정근거', '원청 공통 양식', 'VSME B3', 'KSSB 2호 지표', 'CDP SME', 'SBTi 사전점검']) expect(wb).toContain(`name="${name}"`);
  const all = Object.entries(parts).filter(([k]) => k.startsWith('xl/')).map(([, v]) => v).join('\n');
  expect(all).toContain('미산정');
  expect(all).toContain('B3-30(b)');
  expect(all).toContain('29⑴㈎①');
  expect(all).toContain('3200 MWh × 0.4544 tCO2e/MWh = 1454.08 tCO2e');
  const code = await page.locator('.report__cover code[data-fp]').textContent();
  expect(all).toContain(code!);
});

test('calculation basis CSV', async ({ page }) => {
  await sampleReport(page, 'en');
  const { buf, d } = await download(page, 'ledger-csv');
  expect(d.suggestedFilename()).toMatch(/calculation-basis\.csv$/);
  const text = buf.toString('utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  expect(text).toContain('Reproducibility code');
  expect(text).toContain('"3200 MWh × 0.4544 tCO2e/MWh = 1454.08 tCO2e"');
});

test('SBTi SME pre-check renders with clause references and reacts to inputs', async ({ page }) => {
  await fresh(page, 'ko');
  await page.getByRole('button', { name: '예시 기업 보기' }).click();
  await page.locator('[data-go="4"]').click();
  const pc = page.locator('#sbti-precheck');
  await expect(pc).toBeVisible();
  await expect(pc.locator('[data-crit="elig-emissions"]')).toHaveAttribute('data-status', 'met');
  await expect(pc.locator('[data-crit="elig-emissions"]')).toContainText('FAQ Q6');
  await expect(pc.locator('[data-crit="base-year"]')).toHaveAttribute('data-status', 'met');
  await expect(pc.locator('[data-crit="ambition"]')).toHaveAttribute('data-status', 'met');
  await expect(pc.locator('[data-crit="elig-size"]')).toHaveAttribute('data-status', 'check');
  await expect(pc.locator('[data-crit="elig-fi-og"]')).toHaveAttribute('data-status', 'check');
  await pc.locator('[data-bind="sbti.fiOg"]').selectOption('no');
  await expect(page.locator('[data-crit="elig-fi-og"]')).toHaveAttribute('data-status', 'met');
  await page.locator('[data-bind="sbti.flag"]').selectOption('no');
  // employees (85) and FLAG are met; turnover and assets need an EUR rate → still "check"
  await expect(page.locator('[data-crit="elig-size"]')).toHaveAttribute('data-status', 'check');
  await page.locator('[data-go="1"]').click();
  const rate = page.locator('[data-bind="company.eurRate"]'); await rate.fill('1500'); await rate.press('Tab');
  await page.locator('[data-go="4"]').click();
  await expect(page.locator('[data-crit="elig-size"]')).toHaveAttribute('data-status', 'met');
  await expect(page.locator('#sbti-precheck')).toContainText('SBTi 검증을 대체하지 않습니다');
});

test('privacy: exports, verification and pre-check make no request to any other origin', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); });
  await fresh(page, 'en');
  await page.getByRole('button', { name: 'See an example' }).click();
  for (const step of [1, 4, 8]) await page.locator(`[data-go="${step}"]`).click();
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(/^[0-9a-f]{12}$/);
  for (const act of ['xlsx', 'csv', 'ledger-csv']) await download(page, act);
  const { buf } = await download(page, 'vp-save');
  const file = join(tmpdir(), `vp-priv-${Date.now()}.json`);
  writeFileSync(file, buf);
  await page.setInputFiles('#verify-input', file);
  await expect(page.locator('#verify-result')).toHaveAttribute('data-ok', 'true');
  expect(external).toEqual([]);
});

for (const [name, step] of [['company', 1], ['target with pre-check', 4], ['report with verification result', 8]] as const) {
  test(`accessibility: no serious violations on ${name}`, async ({ page }) => {
    await fresh(page, 'ko');
    await page.getByRole('button', { name: '예시 기업 보기' }).click();
    await page.locator(`[data-go="${step}"]`).click();
    if (step === 8) {
      const { buf } = await download(page, 'vp-save');
      const file = join(tmpdir(), `vp-a11y-${Date.now()}.json`);
      writeFileSync(file, buf);
      await page.setInputFiles('#verify-input', file);
      await expect(page.locator('#verify-result')).toBeVisible();
    }
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

test('third-party reproduction: the offline CLI gives the same reproducibility code as the browser', async ({ page }) => {
  const { execFileSync } = await import('node:child_process');
  const out = JSON.parse(execFileSync(process.execPath, ['cli/netzero-roadmap.ts', 'calc', 'examples/calc-input.kr.json'], { encoding: 'utf8' }));
  await sampleReport(page);
  await expect(page.locator('.report__cover code[data-fp]')).toHaveText(out.fingerprint.short);
});
