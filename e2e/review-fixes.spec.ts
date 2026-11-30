import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Round 10 review: keyboard focus across re-renders, untrusted work files, CSP, site country default. */

const ORIGIN = 'http://localhost:4176';

async function fresh(page: Page, lang: 'ko' | 'en' | 'ja' | 'zh') {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l); sessionStorage.setItem('init', '1'); }
    // Record CSP violations and any script injected through a work file.
    (window as any).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as any).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  }, lang);
  await page.goto('/');
}
const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('data-act-input') || document.activeElement?.tagName);

test('keyboard: Tab after an edit keeps focus on the next field (nature sites); coordinates typed by keyboard are kept', async ({ page }) => {
  await fresh(page, 'en');
  await page.locator('[data-home-nature="open"]').click();
  await page.locator('[data-nact="add-site"]').click();
  await page.locator('#ns-0-name').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Manchester works');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('ns-0-country');
  await page.locator('#ns-0-country').selectOption('UK');
  expect(await focusedId(page)).toBe('ns-0-country');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('ns-0-lat');
  await page.keyboard.type('53.48');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('ns-0-lon');
  await page.keyboard.type('-2.24');
  await page.keyboard.press('Tab');
  expect(await focusedId(page)).toBe('ns-0-prov');
  await expect(page.locator('#ns-0-name')).toHaveValue('Manchester works');
  await expect(page.locator('#ns-0-lat')).toHaveValue('53.48');
  await expect(page.locator('#ns-0-lon')).toHaveValue('-2.24');
  await page.locator('[data-ngo-rel="1"]').click();
  await expect(page.locator('#locate-table')).toContainText('England (GB-ENG)');
  await expect(page.locator('#locate-table')).toContainText('53.48, -2.24');
});

test('keyboard: Tab after an edit keeps focus on the next field (energy step); values are kept', async ({ page }) => {
  await fresh(page, 'en');
  await page.locator('[data-act="new"]').click();
  await page.locator('[data-bind="country"]').selectOption('UK');
  await page.locator('[data-go-rel="1"]').click();
  await page.locator('[data-act-input="electricity"]').click();
  await page.keyboard.type('120000');
  await page.keyboard.press('Tab');
  // The next stop is the factor's source link in the same row, then the next input.
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('A');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-act-input'))).toBe('natural-gas');
  await page.keyboard.type('300000');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-act-input="electricity"]')).toHaveValue('120000');
  await expect(page.locator('[data-act-input="natural-gas"]')).toHaveValue('300000');
  // 120 MWh × 0.13096 + 300 MWh × 0.18231 = 15.7152 + 54.693 = 70.4082 tCO2e
  await page.locator('[data-go="4"]').click();
  await expect(page.locator('.kpi').first()).toContainText('70');
});

test('work file: values of the wrong type are dropped, markup in a file never reaches the page', async ({ page }) => {
  await fresh(page, 'en');
  await page.evaluate(() => { (window as any).__pwned = 0; });
  const payload = '"><img src=x onerror="window.__pwned=1">';
  const file = {
    v: 2, layout: 3, step: 2, isSample: false, country: 'UK', profile: payload, ruleId: payload,
    company: { name: `ACME ${payload}`, sector: 'Metal', sites: payload, baseYear: payload, employees: payload },
    activity: { electricity: payload, 'natural-gas': 5000 },
    measures: [{ id: payload, name: `LED ${payload}`, startYear: payload, reductionT: payload, capex: 100, saving: payload }],
    instruments: [{ id: payload, type: payload, mwh: payload, vintage: payload, ref: payload, qualityConfirmed: 'yes' }],
    scope3: { screening: { 4: { relevance: payload, reason: payload }, [payload]: { relevance: 'relevant' } }, activities: [{ id: payload, category: payload, factorId: payload, amount: payload }], spend: [{ id: payload, category: 3, amount: payload, currency: payload, factor: payload, source: payload, year: payload }] },
    subsidyPct: 250, growthPct: payload, prices: { electricity: payload }, helper: { row: payload, changes: { electricity: payload }, elecAdd: payload },
  };
  await page.locator('[data-act="new"]').click();
  await page.setInputFiles('#file-input', { name: 'from-supplier.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.locator('.step-title')).toHaveText('Energy use');
  await expect(page.locator('[data-act-input="electricity"]')).toHaveValue('');
  await expect(page.locator('[data-act-input="natural-gas"]')).toHaveValue('5000');
  for (const step of [1, 3, 4, 5, 6, 7, 9]) {
    await page.locator(`[data-go="${step}"]`).click();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
  }
  await page.locator('[data-go="6"]').click();
  await expect(page.locator('[data-m="0"][data-k="name"]')).toHaveValue(`LED ${payload}`);
  await expect(page.locator('[data-m="0"][data-k="startYear"]')).toHaveValue('2026');
  await expect(page.locator('[data-bind="subsidyPct"]')).toHaveValue('100');
  expect(await page.evaluate(() => (window as any).__pwned)).toBe(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('kynes-roadmap-v1')!));
  expect(saved.company).toEqual({ name: `ACME ${payload}`, sector: 'Metal', sites: 1, baseYear: 2025 });
  expect(saved.profile).toBe('uk-desnz-2026');
  expect(saved.instruments[0]).toMatchObject({ type: 'rec', mwh: 0, qualityConfirmed: false, ref: payload });
  expect(Object.keys(saved.scope3.screening)).toEqual(['4']);
  expect(saved.scope3.screening['4'].relevance).toBe('unknown');
});

test('CSP: the built page carries a policy that allows only its own origin; no violation across both tracks and exports', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !['data:', 'blob:'].includes(u.protocol)) external.push(r.url()); });
  await fresh(page, 'ko');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  for (const d of ["default-src 'self'", "script-src 'self'", "connect-src 'self'", "object-src 'none'", "form-action 'none'"]) expect(csp).toContain(d);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  await page.locator('[data-act="sample"]').click();
  await page.locator('[data-go="9"]').click();
  for (const act of ['xlsx', 'csv', 'vp-save']) {
    await Promise.all([page.waitForEvent('download'), page.locator(`[data-act="${act}"]`).click()]);
  }
  await page.locator('[data-track="nature"]').click();
  await page.locator('[data-nact="sample"]').first().click().catch(() => {});
  for (let i = 0; i < 7; i++) { const n = page.locator('[data-ngo-rel="1"]'); if (!(await n.count())) break; await n.click(); }
  await Promise.all([page.waitForEvent('download'), page.locator('[data-nact="n-xlsx"], [data-nact="xlsx"]').first().click()]).catch(() => {});
  expect(await page.evaluate(() => (window as any).__csp)).toEqual([]);
  expect(external).toEqual([]);
  // External links do not send a referrer.
  const rels = await page.locator('a[target="_blank"]').evaluateAll((as) => as.map((a) => a.getAttribute('rel')));
  for (const r of rels) expect(r).toContain('noopener');
});

test('nature: a new site starts in the country of the net-zero workspace (Japanese browser → Japan); home lists the bundled protected-area sets', async ({ page }) => {
  await fresh(page, 'ja');
  await expect(page.locator('#app')).toContainText('日本の自然公園地域');
  await page.locator('[data-home-nature="open"]').click();
  await page.locator('[data-nact="add-site"]').click();
  await expect(page.locator('#ns-0-country')).toHaveValue('JP');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('nature: with a US net-zero workspace, a new site starts in the US', async ({ page }) => {
  await fresh(page, 'en');
  await page.locator('[data-act="new"]').click();
  await page.locator('[data-bind="country"]').selectOption('US');
  await page.locator('[data-track="nature"]').click();
  await page.locator('[data-nact="add-site"]').click();
  await expect(page.locator('#ns-0-country')).toHaveValue('US');
});

test('measures: start year is base year + 1 or later; older work files, earlier typed years and a later base year move it there with a notice', async ({ page }) => {
  await fresh(page, 'en');
  const file = {
    v: 2, layout: 3, step: 6, isSample: false, country: 'UK', profile: '', ruleId: '',
    company: { name: 'Old file Ltd', sector: 'Metal', sites: 1, baseYear: 2024 },
    activity: { 'natural-gas': 5000 },
    measures: [{ name: 'Boiler swap', startYear: 2023, reductionT: 10, capex: 100, saving: 5 }, { name: 'LED', startYear: 2024, reductionT: 3, capex: 10, saving: 1 }, { name: 'Heat pump', startYear: 2028, reductionT: 20, capex: 300, saving: 8 }],
  };
  await page.locator('[data-act="new"]').click();
  await page.setInputFiles('#file-input', { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.locator('.step-title')).toHaveText('Reduction measures');
  const years = () => page.locator('[data-k="startYear"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  await expect.poll(years).toEqual(['2025', '2025', '2028']);
  await expect(page.locator('#ms-start-note')).toHaveText('Start year set to 2025 for measures that started earlier: Boiler swap, LED');
  await expect(page.locator('#ms-start-rule')).toHaveText('Start years are 2025 or later (after the base year 2024).');
  await expect(page.locator('[data-m="2"][data-k="startYear"]')).toHaveAttribute('min', '2025');
  // Typing an earlier year.
  await page.locator('[data-m="2"][data-k="startYear"]').fill('2020');
  await page.locator('[data-m="2"][data-k="startYear"]').press('Tab');
  await expect.poll(years).toEqual(['2025', '2025', '2025']);
  await expect(page.locator('#ms-start-note')).toHaveText('Start year set to 2025 for measures that started earlier: Heat pump');
  await page.locator('[data-m="2"][data-k="startYear"]').fill('2029');
  await page.locator('[data-m="2"][data-k="startYear"]').press('Tab');
  await expect(page.locator('#ms-start-note')).toHaveCount(0);
  // A later base year moves earlier starts again.
  await page.locator('[data-go="1"]').click();
  await page.locator('[data-bind="company.baseYear"]').selectOption('2025');
  await page.locator('[data-go="6"]').click();
  await expect.poll(years).toEqual(['2026', '2026', '2029']);
  await expect(page.locator('#ms-start-note')).toHaveText('Start year set to 2026 for measures that started earlier: Boiler swap, LED');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('kynes-roadmap-v1')!));
  expect(saved.measures.map((m: { startYear: number }) => m.startYear)).toEqual([2026, 2026, 2029]);
});

test('keyboard: a re-render while a number field holds a partial entry ("-") waits, so a negative coordinate typed by keyboard is kept', async ({ page }) => {
  await fresh(page, 'en');
  await page.locator('[data-home-nature="open"]').click();
  await page.locator('[data-nact="add-site"]').click();
  await page.locator('#ns-0-lon').click();
  await page.keyboard.type('-');
  // Another field changes (as after Tab from the previous field, or when boundary data finish loading).
  await page.evaluate(() => { const lat = document.getElementById('ns-0-lat') as HTMLInputElement; lat.value = '53.48'; lat.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(50);
  await page.keyboard.type('2.24');
  await page.keyboard.press('Tab');
  await expect(page.locator('#ns-0-lon')).toHaveValue('-2.24');
  await expect(page.locator('#ns-0-lat')).toHaveValue('53.48');
});
