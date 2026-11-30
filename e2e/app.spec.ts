import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function fresh(page: Page, lang: 'ko' | 'en', extra?: Record<string, string>) {
  await page.addInitScript(([l, e]) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l as string); for (const [k, v] of Object.entries((e as Record<string, string>) || {})) localStorage.setItem(k, v); sessionStorage.setItem('init', '1'); }
  }, [lang, extra ?? {}] as const);
  await page.goto('/');
}

test('privacy: the app makes no request to any other origin', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== 'http://localhost:4176' && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); });
  await fresh(page, 'ko');
  await page.getByRole('button', { name: '예시 기업 보기' }).click();
  for (const step of [5, 6, 7, 8, 9]) await page.locator(`[data-go="${step}"]`).click();
  expect(external).toEqual([]);
});

test('ko sample: emissions, target and roadmap', async ({ page }) => {
  await fresh(page, 'ko');
  await page.getByRole('button', { name: '예시 기업 보기' }).click();
  await expect(page.locator('.kpi').first()).toContainText('2,040');
  await page.locator('[data-go="7"]').click();
  await expect(page.locator('.kpi').nth(1)).toContainText('0');
  await page.locator('[data-go="9"]').click();
  await expect(page.locator('.report h1')).toHaveText('예시정밀(주)');
});

test('en: UK company end to end', async ({ page }) => {
  await fresh(page, 'en');
  await page.getByRole('button', { name: 'Start new' }).click();
  await page.locator('[data-bind="country"]').selectOption('UK');
  await page.locator('[data-bind="company.name"]').fill('Acme Components Ltd');
  await page.locator('[data-bind="company.name"]').press('Tab');
  await page.locator('[data-go-rel="1"]').click();
  for (const [k, v] of [['electricity', '850000'], ['natural-gas', '1200000'], ['diesel-mobile', '18000'], ['refrigerant-r-410a', '6']]) {
    const f = page.locator(`[data-act-input="${k}"]`); await f.fill(v); await f.press('Tab');
  }
  await page.locator('[data-go="4"]').click();
  await expect(page.locator('.kpi').first()).toContainText('388');
  await page.locator('[data-go="8"]').click();
  await expect(page.locator('.view')).toContainText('No curated support programmes');
});

test('language toggle switches the interface', async ({ page }) => {
  await fresh(page, 'en');
  await expect(page.locator('h1')).toHaveText('KYNES Net-Zero Roadmap');
  await page.getByRole('button', { name: 'KO' }).click();
  await expect(page.locator('h1')).toHaveText('KYNES 감축 로드맵');
});

test('v1 work data is migrated', async ({ page }) => {
  const v1 = { v: 1, step: 5, isSample: false, profile: 'kr-ets4-sar', ruleId: 'sbti-sme-near-term-v1', company: { name: '구버전', sector: '', sites: 1, baseYear: 2025 }, activity: { electricity: 1000000 }, measures: [{ id: 'a', name: 'LED', startYear: 2026, reductionT: 10, capexMan: 300, savingMan: 100 }], subsidyPct: 0, growthPct: 0 };
  await fresh(page, 'ko', { 'kynes-roadmap-v1': JSON.stringify(v1) });
  await expect(page.locator('.step-title')).toHaveText('감축수단 계획');
  await expect(page.locator('[data-m="0"][data-k="capex"]')).toHaveValue('300');
});

for (const [name, step] of [['start', 0], ['energy', 2], ['roadmap', 7], ['report', 9]] as const) {
  test(`accessibility: no serious violations on ${name}`, async ({ page }) => {
    await fresh(page, 'en');
    await page.getByRole('button', { name: 'See an example' }).click();
    if (step === 0) await page.locator('#home').click(); else await page.locator(`[data-go="${step}"]`).click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}
