import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const ORIGIN = 'http://localhost:4176';
const fixture = (f: string) => readFileSync(new URL(`../test/fixtures/encore-synthetic/${f}`, import.meta.url));

async function open(page: Page, lang: 'ko' | 'en' = 'ko') {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l); sessionStorage.setItem('init', '1'); }
  }, lang);
  await page.goto('/');
  await page.locator('[data-track="nature"]').click();
}
async function fill(page: Page, sel: string, v: string) { const f = page.locator(sel); await f.fill(v); await f.press('Tab'); }
async function addSite(page: Page, i: number, o: { name: string; country: string; lat?: string; lon?: string; prov?: string; isic?: string }) {
  await page.locator('[data-nact="add-site"]').click();
  await fill(page, `#ns-${i}-name`, o.name);
  await page.locator(`#ns-${i}-country`).selectOption(o.country);
  if (o.lat) await fill(page, `#ns-${i}-lat`, o.lat);
  if (o.lon) await fill(page, `#ns-${i}-lon`, o.lon);
  if (o.prov) await page.locator(`#ns-${i}-prov`).selectOption(o.prov);
  if (o.isic) await page.locator(`#ns-${i}-isic`).selectOption(o.isic);
}
const row = (page: Page, i: number) => page.locator(`#locate-table tr[data-site-row="${i}"]`);
const pa = (page: Page, i: number) => row(page, i).locator('[data-col="pa"]');

test('nature (EN): a Lake District site and a Yellowstone site run through Locate, Evaluate and the report', async ({ page }) => {
  await open(page, 'en');
  await addSite(page, 0, { name: 'Cumbria site', country: 'UK', lat: '54.4542', lon: '-3.2115', isic: '08' });
  await addSite(page, 1, { name: 'Wyoming site', country: 'US', lat: '44.4605', lon: '-110.8281', isic: '08' });
  await page.locator('[data-ngo="2"]').click();
  // UK: England, inside the Lake District National Park and SSSI (Natural England data).
  await expect(row(page, 0).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'GB-ENG');
  await expect(pa(page, 0).locator('li[data-prox="inside"][data-pa="GB-NP-4"]')).toContainText('LAKE DISTRICT · National Park');
  await expect(pa(page, 0).locator('li[data-prox="inside"][data-pa="GB-SSSI-1003928"]')).toContainText('Scafell Pikes · Site of Special Scientific Interest');
  await expect(row(page, 0)).toContainText('Screened with Designated sites in England (Natural England)');
  await expect(row(page, 0)).toContainText('Excluded areas (not screened): Scotland, Wales, Northern Ireland');
  // US: Wyoming, inside Yellowstone National Park (PAD-US GAP 1).
  await expect(row(page, 1).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'US-WY');
  await expect(pa(page, 1).locator('li[data-prox="inside"][data-pa="US-PADUS-75817"]')).toContainText('Yellowstone National Park · National Park (GAP 1)');
  await expect(row(page, 1)).toContainText('PAD-US');
  await expect(page.locator('.view')).toContainText('GAP Status 1 or 2');
  await expect(page.locator('.view')).toContainText('Contains Ordnance Survey data');
  // Maps draw the protected areas around both sites.
  await expect(page.locator('[data-map="0"] .m-pa').first()).toBeAttached();
  await expect(page.locator('[data-map="1"] .m-pa').first()).toBeAttached();
  // Evaluate: the location sensitivity names the protected area.
  await page.locator('[data-ngo="4"]').click();
  await expect(page.locator('.view')).toContainText('protected area');
  await expect(page.locator('.view')).toContainText('Yellowstone National Park');
  // Report: locate table carries both results.
  await page.locator('[data-ngo="8"]').click();
  await expect(page.locator('.view')).toContainText('Scafell Pikes');
  await expect(page.locator('.view')).toContainText('Yellowstone National Park');
});

test('nature: sites in Scotland and Okayama are reported as not screened; a Hakone site without a prefecture carries the Okayama caveat', async ({ page }) => {
  await open(page);
  await addSite(page, 0, { name: '에든버러 사무소', country: 'UK', lat: '55.9533', lon: '-3.1883' });
  await addSite(page, 1, { name: '오카야마 공장', country: 'JP', lat: '34.6551', lon: '133.9195', prov: 'JP-33' });
  await addSite(page, 2, { name: '하코네 사업장', country: 'JP', lat: '35.205', lon: '139.005' });
  await page.locator('[data-ngo="2"]').click();
  await expect(row(page, 0).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'GB-SCT');
  await expect(pa(page, 0).locator('[data-cov="gap"]')).toHaveText('선별 안 함(스코틀랜드: 번들 자료 없음)');
  await expect(pa(page, 1).locator('[data-cov="gap"]')).toContainText('오카야마현(岡山県)');
  await expect(pa(page, 2).locator('li[data-prox="inside"][data-pa="JP-A10-14-11"]')).toBeVisible();
  await expect(pa(page, 2).locator('[data-cov="unknown"]')).toContainText('오카야마현');
  await expect(row(page, 2)).toContainText('2015년도판');
  await expect(page.locator('.view')).toContainText('2016년 작성');
  // Evaluate: the Scottish site counts as not screened.
  await page.locator('[data-ngo="4"]').click();
  await expect(page.locator('.view')).toContainText('보호지역 선별 안 함');
});

test('nature: ENCORE import reads the synthetic fixture in both layouts and explains unrecognised files', async ({ page }) => {
  await open(page);
  await addSite(page, 0, { name: '화학 공장', country: 'KR', lat: '35.8242', lon: '127.1480', isic: '20' });
  await page.locator('[data-ngo="3"]').click();
  await page.locator('#encore-input').setInputFiles({ name: 'dependencies-wide.csv', mimeType: 'text/csv', buffer: fixture('dependencies-wide.csv') });
  await expect(page.locator('#encore-files')).toContainText('dependencies-wide.csv: 의존, 등급 100건');
  await page.locator('#encore-input').setInputFiles({ name: 'pressures-long.csv', mimeType: 'text/csv', buffer: fixture('pressures-long.csv') });
  await expect(page.locator('#encore-files')).toContainText('pressures-long.csv: 압력(영향), 등급 12건');
  // Division 20 matches class 2011 and group 202: 2 × 25 services and 2 × 3 pressure items.
  await expect(page.locator('[data-check-site="0"] .encore-res tbody tr')).toHaveCount(56);
  const alert = page.locator('#encore-import [role="alert"]');
  await page.locator('#encore-input').setInputFiles({ name: 'ratings.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(alert).toContainText('ratings.pdf: CSV 또는 XLSX 파일만 읽습니다.');
  await page.locator('#encore-input').setInputFiles({ name: 'broken.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('not a zip') });
  await expect(alert).toContainText('broken.xlsx: XLSX 파일로 열 수 없습니다');
  await page.locator('#encore-input').setInputFiles({ name: 'no-isic.csv', mimeType: 'text/csv', buffer: Buffer.from('Activity,Water supply\nFarming,H\n') });
  await expect(alert).toContainText('ISIC 코드 열');
  await expect(alert).toContainText('읽은 열 이름: Activity, Water supply');
  await page.locator('#encore-input').setInputFiles({ name: 'no-ratings.csv', mimeType: 'text/csv', buffer: Buffer.from('ISIC code,Comment\n2011,text\n') });
  await expect(alert).toContainText('ISIC 코드 열(ISIC code)은 찾았으나 등급 열');
  await expect(page.locator('#encore-files')).toContainText('dependencies-wide.csv', { useInnerText: true });
});

test('privacy: UK, US and Japan protected-area files load from the same origin only; axe passes on the Locate screen', async ({ page }) => {
  const external: string[] = []; const local: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); else local.push(u.pathname); });
  await open(page, 'en');
  await addSite(page, 0, { name: 'Peak District site', country: 'UK', lat: '53.385', lon: '-1.873' });
  await addSite(page, 1, { name: 'Everglades site', country: 'US', lat: '25.1415', lon: '-80.9241' });
  await addSite(page, 2, { name: 'Fuji site', country: 'JP', lat: '35.3606', lon: '138.7274', prov: 'JP-22' });
  await page.locator('[data-ngo="2"]').click();
  await expect(pa(page, 0).locator('li[data-prox="inside"][data-pa="GB-NP-8"]')).toBeVisible();
  await expect(pa(page, 1).locator('li[data-prox="inside"][data-pa="US-PADUS-217553"]')).toBeVisible();
  await expect(pa(page, 2).locator('li[data-prox="inside"][data-pa="JP-A10-22-13"]')).toBeVisible();
  for (const id of ['gb-ne', 'us-padus', 'jp-a10']) expect(local.some((p) => new RegExp(`/assets/${id}-.*\\.js$`).test(p)), id).toBe(true);
  expect(external).toEqual([]);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations).toEqual([]);
  await page.locator('#foot summary').click();
  for (const t of ['Natural England', 'PAD-US', '国土数値情報', 'Open Government Licence v3.0']) await expect(page.locator('#foot')).toContainText(t);
});
