import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ORIGIN = 'http://localhost:4176';
type Lang = 'ko' | 'en' | 'ja' | 'zh';
const HEAD: Record<Lang, { roadmap: string; nature: string; need: string; get: string; privacy: string; nSample: string; rSample: string }> = {
  ko: { roadmap: '탄소중립 경로', nature: '자연·생물다양성', need: '준비할 자료', get: '결과물', privacy: '데이터 보호', nSample: '예시 사업장 보기', rSample: '예시 기업 보기' },
  en: { roadmap: 'Net-zero pathway', nature: 'Nature and biodiversity', need: 'What you need', get: 'What you get', privacy: 'Privacy', nSample: 'See example sites', rSample: 'See an example' },
  ja: { roadmap: 'カーボンニュートラル経路', nature: '自然・生物多様性', need: '準備する資料', get: '作成される成果物', privacy: 'データの保護', nSample: '例の事業所を表示', rSample: '例の企業を表示' },
  zh: { roadmap: '净零路径', nature: '自然·生物多样性', need: '需准备的资料', get: '输出成果', privacy: '数据保护', nSample: '查看示例场所', rSample: '查看示例企业' },
};

async function open(page: Page, lang: Lang) {
  await page.goto('/');
  await page.evaluate((l) => { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l); }, lang);
  await page.reload();
}

/** Elements wider than the viewport, ignoring content inside horizontally scrollable wrappers and SVG drawings. */
const overflow = (page: Page) => page.evaluate(() => {
  const W = document.documentElement.clientWidth; const out: string[] = [];
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const b = el.getBoundingClientRect();
    if (b.width > 0 && b.right > W + 1 && !el.closest('.table-wrap, .tabs, svg, details:not([open])')) out.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className)}`);
  }
  return { scroll: document.documentElement.scrollWidth, width: W, out: out.slice(0, 5) };
});

for (const lang of ['ko', 'en', 'ja', 'zh'] as Lang[]) {
  test(`start screen (${lang}): two tracks, what you need, what you get, privacy; accessible`, async ({ page }) => {
    await open(page, lang);
    const h = HEAD[lang];
    for (const t of [h.roadmap, h.nature]) await expect(page.locator('.track-card h3', { hasText: t })).toBeVisible();
    for (const t of [h.need, h.get, h.privacy]) await expect(page.getByRole('heading', { name: t, exact: true })).toBeVisible();
    await expect(page.locator('#track-roadmap li')).toHaveCount(3);
    await expect(page.locator('#track-nature li')).toHaveCount(3);
    await expect(page.locator('main')).not.toContainText('undefined');
    await expect(page.getByRole('button', { name: h.rSample })).toHaveCount(1);
    await expect(page.getByRole('button', { name: h.nSample })).toHaveCount(1);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
}

test('start screen: example companies of both tracks are one click away', async ({ page }) => {
  await open(page, 'ko');
  await page.getByRole('button', { name: '예시 사업장 보기' }).click();
  await expect(page.locator('[data-track="nature"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.badge--sample')).toContainText('예시화학');
  await expect(page.locator('#locate-table')).toBeVisible();
  await page.locator('#home').click();
  await expect(page.getByRole('button', { name: '작성 중인 사업장 열기' })).toBeVisible();
  await page.getByRole('button', { name: '예시 기업 보기' }).click();
  await expect(page.locator('[data-track="roadmap"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.steptab.is-active')).toBeVisible();
  await page.locator('#home').click();
  await page.getByRole('button', { name: '작성 중인 사업장 열기' }).click();
  await expect(page.locator('.step-title')).toBeVisible();
});

test('start screen (en): nature example and new nature work', async ({ page }) => {
  await open(page, 'en');
  await page.getByRole('button', { name: 'Begin with sites' }).click();
  await expect(page.locator('[data-track="nature"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-nact="add-site"]')).toBeVisible();
});

test.describe('mobile 360 px', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  test('no horizontal overflow on the start screen and on every step of both tracks', async ({ page }) => {
    await open(page, 'ko');
    expect(await overflow(page)).toEqual({ scroll: 360, width: 360, out: [] });
    await page.getByRole('button', { name: '예시 기업 보기' }).click();
    for (let i = 1; i <= 9; i++) {
      await page.locator(`[data-go="${i}"]`).click();
      const o = await overflow(page);
      expect(o.out, `net-zero step ${i}`).toEqual([]);
      expect(o.scroll, `net-zero step ${i}`).toBeLessThanOrEqual(360);
    }
    await page.locator('#home').click();
    await page.getByRole('button', { name: '예시 사업장 보기' }).click();
    await expect(page.locator('#locate-table')).toBeVisible();
    for (let i = 1; i <= 8; i++) {
      await page.locator(`[data-ngo="${i}"]`).click();
      const o = await overflow(page);
      expect(o.out, `nature step ${i}`).toEqual([]);
      expect(o.scroll, `nature step ${i}`).toBeLessThanOrEqual(360);
    }
  });
  test('start screen in English fits and is accessible', async ({ page }) => {
    await open(page, 'en');
    expect((await overflow(page)).out).toEqual([]);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});

test('health: no console errors, no failed or 404 asset requests, no other origin, across both tracks', async ({ page }) => {
  const errors: string[] = []; const bad: string[] = []; const external: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => bad.push(`failed ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !['data:', 'blob:'].includes(u.protocol)) external.push(r.url()); });
  await open(page, 'ko');
  await page.getByRole('button', { name: '예시 기업 보기' }).click();
  for (let i = 1; i <= 9; i++) await page.locator(`[data-go="${i}"]`).click();
  await page.locator('#home').click();
  await page.getByRole('button', { name: '예시 사업장 보기' }).click();
  await expect(page.locator('#locate-table')).toBeVisible();
  for (let i = 1; i <= 8; i++) await page.locator(`[data-ngo="${i}"]`).click();
  for (const href of ['./manifest.webmanifest', './logo.png', './icon-512.png', './sw.js']) {
    const r = await page.request.get(new URL(href, `${ORIGIN}/`).href);
    expect(r.status(), href).toBe(200);
  }
  expect(errors).toEqual([]);
  expect(bad).toEqual([]);
  expect(external).toEqual([]);
});

test('PWA: after the first load the app works offline, including lazily loaded nature data', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // Wait until the precache list (written into sw.js at build time) is stored.
  await page.waitForFunction(async () => {
    const keys = await caches.keys(); const k = keys.find((x) => x.startsWith('kynes-roadmap-')); if (!k) return false;
    const c = await caches.open(k); return (await c.keys()).some((r) => /\/assets\/kr-knps-.*\.js$/.test(r.url));
  }, undefined, { timeout: 15_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: /예시 기업 보기|See an example|例の企業を表示|查看示例企业/ })).toBeVisible();
  await page.locator('[data-home-nature="sample"]').click();
  await expect(page.locator('#locate-table')).toBeVisible();
  await expect(page.locator('#locate-table')).toContainText(/북한산|Bukhansan/);
  await page.locator('#home').click();
  await page.locator('[data-act="sample"]').click();
  await page.locator(`[data-go="9"]`).click();
  await expect(page.locator('[data-fp]').first()).not.toHaveText(/계산 중|computing/);
  await context.setOffline(false);
});

test('copy: no trailing periods in headings or buttons and no imperatives, on every screen in four languages', async ({ page }) => {
  test.setTimeout(90_000);
  const grab = () => page.evaluate(() => Array.from(document.querySelectorAll('h1,h2,h3,h4,button,summary,legend')).map((e) => [e.tagName, (e.textContent || '').trim()] as const));
  const bad: string[] = [];
  const check = (items: (readonly [string, string])[], where: string) => {
    for (const [tag, text] of items) {
      if (/[.。]$/.test(text) && !text.endsWith('...')) bad.push(`${where} ${tag} trailing period: ${text}`);
      if (/(세요|십시오|해 주세요|ください|(^|[，。\s])请)/.test(text)) bad.push(`${where} ${tag} imperative: ${text}`);
    }
  };
  for (const lang of ['ko', 'en', 'ja', 'zh'] as Lang[]) {
    await open(page, lang);
    check(await grab(), `${lang} start`);
    await page.locator('[data-act="sample"]').click();
    for (let i = 1; i <= 9; i++) { await page.locator(`[data-go="${i}"]`).click(); check(await grab(), `${lang} net-zero ${i}`); }
    await page.locator('#home').click();
    await page.locator('[data-home-nature="sample"]').click();
    await expect(page.locator('#locate-table')).toBeVisible();
    for (let i = 1; i <= 8; i++) { await page.locator(`[data-ngo="${i}"]`).click(); check(await grab(), `${lang} nature ${i}`); }
  }
  expect(bad).toEqual([]);
});
