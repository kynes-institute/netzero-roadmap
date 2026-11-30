import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ORIGIN = 'http://localhost:4176';

async function open(page: Page, lang: 'ko' | 'en' | 'ja' | 'zh' = 'ko') {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('kynes-roadmap-lang', l); sessionStorage.setItem('init', '1'); }
  }, lang);
  await page.goto('/');
  await page.locator('[data-track="nature"]').click();
}
async function fill(page: Page, sel: string, v: string) { const f = page.locator(sel); await f.fill(v); await f.press('Tab'); }
async function addSite(page: Page, i: number, o: { name: string; country?: string; lat?: string; lon?: string; prov?: string; isic?: string; detail?: string; area?: string }) {
  await page.locator('[data-nact="add-site"]').click();
  await fill(page, `#ns-${i}-name`, o.name);
  if (o.country) await page.locator(`#ns-${i}-country`).selectOption(o.country);
  if (o.lat) await fill(page, `#ns-${i}-lat`, o.lat);
  if (o.lon) await fill(page, `#ns-${i}-lon`, o.lon);
  if (o.prov) await page.locator(`#ns-${i}-prov`).selectOption(o.prov);
  if (o.area) await fill(page, `#ns-${i}-area`, o.area);
  if (o.isic) await page.locator(`#ns-${i}-isic`).selectOption(o.isic);
  if (o.detail) await fill(page, `#ns-${i}-isicd`, o.detail);
}
async function koreaSites(page: Page) {
  await addSite(page, 0, { name: '북한산 인근 사업장', lat: '37.6586', lon: '126.9779', isic: '20', area: '1.5' });
  await addSite(page, 1, { name: '전주 공장', lat: '35.8242', lon: '127.1480', isic: '20', detail: '2011' });
}
const row = (page: Page, i: number) => page.locator(`#locate-table tr[data-site-row="${i}"]`);

test('nature: track switch shows the Nature steps and keeps the net-zero track intact', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-track="nature"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#stepper .steptab')).toHaveText(['1사업장', '2위치 확인', '3업종 의존·영향 점검', '4우선 의존·영향', '5위험·기회', '6TNFD 핵심지표', '7공시 대응', '8보고서']);
  await expect(page.locator('h1.step-title')).toHaveText('사업장');
  await page.reload();
  await expect(page.locator('h1.step-title')).toHaveText('사업장');
  await page.locator('[data-track="roadmap"]').click();
  await expect(page.getByRole('button', { name: '예시 기업 보기' })).toBeVisible();
});

test('nature: two Korean sites — one inside Bukhansan National Park, one in a water-scarce province', async ({ page }) => {
  await open(page);
  await koreaSites(page);
  await page.locator('[data-ngo="2"]').click();
  await expect(row(page, 0)).toBeVisible();
  const a = row(page, 0);
  await expect(a.locator('[data-col="pa"] li[data-prox="inside"]')).toContainText('북한산국립공원');
  await expect(a.locator('[data-col="pa"] li[data-prox="inside"]')).toContainText('내부');
  await expect(a.locator('[data-adm1]')).toHaveAttribute('data-adm1', /KR-(11|41)/);
  const b = row(page, 1);
  await expect(b.locator('[data-adm1]')).toHaveAttribute('data-adm1', 'KR-45');
  await expect(b.locator('[data-adm1]')).toContainText('전북특별자치도');
  await expect(b.locator('[data-col="pa"]')).toContainText('5 km 이내 없음');
  await expect(b.locator('[data-water-cat]')).toHaveAttribute('data-water-cat', '3');
  await expect(b.locator('[data-col="water"]')).toContainText('C3.0 물 부족 지역 해당');
  await expect(b.locator('[data-col="water"]')).toContainText('KOR.13_1');
  await expect(b).toContainText('선별: 국립공원 공원경계(국립공원공단)');
  // Maps: one per site, with the park polygon drawn for the first site.
  await expect(page.locator('svg[data-map]')).toHaveCount(2);
  await expect(page.locator('svg[data-map="0"] path.m-pa')).not.toHaveCount(0);
  await expect(page.locator('svg[data-map="0"] title').first()).toContainText('북한산 인근 사업장');
  // Notes: bands, attribution, park disclaimer, external checks.
  await expect(page.locator('.view')).toContainText('TNFD LEAP v2.0 표 6');
  await expect(page.locator('.view')).toContainText('Source: WRI Aqueduct, accessed on 2026-11-30');
  await expect(page.locator('.view')).toContainText('법적 효력이 없음');
  await expect(page.locator('.view')).toContainText('팔공산');
  await expect(page.locator('#external-checks a[href="https://www.protectedplanet.net/en"]')).toHaveAttribute('target', '_blank');
  await expect(page.locator('#external-checks')).toContainText('한국보호지역');
});

test('nature: province-only site, coordinates outside the country and a province mismatch', async ({ page }) => {
  await open(page);
  await addSite(page, 0, { name: '부산 창고', prov: 'KR-26' });
  await addSite(page, 1, { name: '좌표 오류', lat: '35.69', lon: '139.69' });
  await addSite(page, 2, { name: '불일치', lat: '37.5663', lon: '126.9779', prov: 'KR-26' });
  await addSite(page, 3, { name: '범위 밖', lat: '95', lon: '127' });
  await expect(page.locator('[data-site="3"] .warn')).toContainText('좌표 범위');
  await page.locator('[data-ngo="2"]').click();
  await expect(row(page, 0)).toContainText('행정구역 선택');
  await expect(row(page, 0).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'KR-26');
  await expect(row(page, 0).locator('[data-col="pa"]')).toContainText('좌표가 없어');
  await expect(row(page, 1)).toContainText('국가의 경계 밖');
  await expect(row(page, 2)).toContainText('다릅니다');
  await expect(row(page, 2).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'KR-11');
  await expect(row(page, 3)).toContainText('위치 없음');
  await expect(row(page, 3).locator('[data-col="water"]')).toContainText('국가 평균');
});

test('nature (EN): UK and US sites are located and screened; US territories listed as not matched', async ({ page }) => {
  await open(page, 'en');
  await expect(page.locator('#stepper .steptab')).toHaveText(['1Sites', '2Locate', '3Dependencies and impacts', '4Evaluate: priorities', '5Risks and opportunities', '6TNFD core metrics', '7Disclosures', '8Report']);
  await addSite(page, 0, { name: 'London office', country: 'UK', lat: '51.5074', lon: '-0.1278', isic: '62' });
  await addSite(page, 1, { name: 'LA plant', country: 'US', lat: '34.0522', lon: '-118.2437' });
  await page.locator('[data-ngo="2"]').click();
  await expect(row(page, 0).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'GB-ENG');
  await expect(row(page, 0)).toContainText('Screened with Designated sites in England (Natural England)');
  await expect(row(page, 0).locator('[data-col="pa"]')).not.toContainText('No bundled data');
  await expect(row(page, 1).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'US-CA');
  await expect(row(page, 1).locator('[data-col="water"]')).toContainText('USA.5_1');
  await expect(page.locator('#unmatched-list')).toContainText('Puerto Rico');
  await expect(page.locator('#external-checks a[href="https://magic.defra.gov.uk/"]')).toBeVisible();
});

test('nature: Japan site uses the selected prefecture (no ADM1 outlines bundled) and lists the excluded ODbL boundary set', async ({ page }) => {
  await open(page);
  await addSite(page, 0, { name: '도쿄 사무소', country: 'JP', lat: '35.6895', lon: '139.6917', prov: 'JP-13' });
  await page.locator('[data-ngo="2"]').click();
  await expect(row(page, 0).locator('[data-adm1]')).toHaveAttribute('data-adm1', 'JP-13');
  await expect(row(page, 0)).toContainText('사용자 선택');
  await expect(row(page, 0)).toContainText('경계를 번들하지 않아');
  await expect(page.locator('.view')).toContainText('Open Data Commons Open Database License');
});

test('nature: dependency check — sector guidance, checklist and a local ENCORE CSV import', async ({ page }) => {
  await open(page);
  await koreaSites(page);
  await page.locator('[data-ngo="3"]').click();
  await expect(page.locator('[data-check-site="0"] a[href*="Sector-Guidance-Chemicals"]')).toBeVisible();
  // Checklist: mark one service and one pressure; summary updates and persists.
  await page.locator('[data-check-site="0"] details.nchk summary').click();
  await page.locator('[data-check-site="0"] select[data-key="svc:water-supply"]').selectOption('yes');
  await expect(page.locator('[data-check-site="0"] details.nchk')).toHaveAttribute('open', '');
  await page.locator('[data-check-site="0"] select[data-key="prs:water-use"]').selectOption('no');
  await expect(page.locator('[data-check-site="0"] details.nchk summary')).toContainText('관련 있음 1 · 관련 없음 1 · 미판단 35');
  // ENCORE import (file stays on the device).
  const csv = 'ISIC Unique code,ISIC Class,Water supply,Pollination\nC_20_201_2011,Manufacture of basic chemicals,H,VL\nA_01_011_0111,Growing of cereals,VH,VH\n';
  await page.locator('#encore-input').setInputFiles({ name: 'encore_dependency_ratings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#encore-files')).toContainText('encore_dependency_ratings.csv: 의존, 등급 4건');
  const res = page.locator('[data-check-site="1"] .encore-res');
  await expect(res.locator('tbody tr')).toHaveCount(2);
  await expect(res.locator('tbody tr').first()).toContainText('Water supply');
  await expect(res.locator('tbody tr').first()).toContainText('H');
  await expect(res).toContainText('CC BY-SA 4.0');
  await expect(res).toContainText('변경 사항');
  // Site 0 has division 20 only: every group/class in 20 matches.
  await expect(page.locator('[data-check-site="0"] .encore-res tbody tr')).toHaveCount(2);
  // A file without an ISIC column is rejected with a message.
  await page.locator('#encore-input').setInputFiles({ name: 'other.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  await expect(page.locator('#encore-import [role="alert"]')).toContainText('ISIC 코드 열');
  await page.locator('[data-nact="encore-clear"]').click();
  await expect(page.locator('.encore-res')).toHaveCount(0);
});

test('nature: footer lists every bundled nature dataset with its terms', async ({ page }) => {
  await open(page);
  await page.locator('#foot summary').click();
  const foot = page.locator('#foot');
  for (const t of ['WRI Aqueduct', 'geoBoundaries', '국립공원공단', 'NACE Rev. 2', 'ENCORE', 'TNFD']) await expect(foot).toContainText(t);
  await expect(foot).toContainText('CC BY-SA 4.0');
  await expect(foot).toContainText('Public Domain');
});

test('privacy: Nature screens, lazy boundary files and ENCORE import make no request to any other origin', async ({ page }) => {
  const external: string[] = []; const local: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== ORIGIN && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url()); else local.push(u.pathname); });
  await open(page);
  await koreaSites(page);
  await addSite(page, 2, { name: 'UK', country: 'UK', lat: '51.5', lon: '-0.12' });
  await addSite(page, 3, { name: 'US', country: 'US', lat: '40.7', lon: '-74' });
  await addSite(page, 4, { name: 'JP', country: 'JP', lat: '35.69', lon: '139.69' });
  await addSite(page, 5, { name: 'CN', country: 'CN', lat: '39.9', lon: '116.4' });
  await page.locator('[data-ngo="2"]').click();
  await expect(row(page, 5)).toContainText('Beijing');
  await page.locator('[data-ngo="3"]').click();
  await page.locator('#encore-input').setInputFiles({ name: 'e.csv', mimeType: 'text/csv', buffer: Buffer.from('ISIC code,Water supply\n2011,H\n') });
  await expect(page.locator('#encore-files')).toBeVisible();
  await page.locator('#foot summary').click();
  expect(local.some((p) => /\/assets\/kr-knps-.*\.js$/.test(p)), 'park file is lazy-loaded from the same origin').toBe(true);
  expect(external).toEqual([]);
});

for (const lang of ['ko', 'en'] as const) {
  test(`axe (${lang}): Nature screens have no WCAG 2 A/AA violations`, async ({ page }) => {
    await open(page, lang);
    await addSite(page, 0, { name: 'A', lat: '37.6586', lon: '126.9779', isic: '20' });
    await addSite(page, 1, { name: 'B', lat: '35.8242', lon: '127.1480', detail: '2011' });
    for (const step of [1, 2, 3]) {
      await page.locator(`[data-ngo="${step}"]`).click();
      if (step === 2) await expect(row(page, 1)).toBeVisible();
      if (step === 3) { await page.locator('#encore-input').setInputFiles({ name: 'e.csv', mimeType: 'text/csv', buffer: Buffer.from('ISIC code,Water supply\n2011,H\n') }); await page.locator('[data-check-site="0"] details.nchk summary').click(); }
      await page.locator('#foot summary').click();
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), `step ${step}`).toEqual([]);
    }
  });
}

test('nature (ja, zh): the track is translated (no lang="en" fallback); headings, buttons, labels and table heads on every step contain no English phrase outside elements marked lang="en"; axe passes', async ({ page }) => {
  test.setTimeout(60_000);
  const expected = { ja: { track: '自然・生物多様性', sites: '拠点', report: 'レポート' }, zh: { track: '自然与生物多样性', sites: '场所', report: '报告' } };
  await open(page, 'ja');
  for (const lang of ['ja', 'zh'] as const) {
    await page.locator(`[data-lang="${lang}"]`).click();
    await page.locator('[data-ngo="1"]').click();
    await expect(page.locator('[data-track="nature"]')).toHaveText(expected[lang].track);
    await expect(page.locator('[data-track="nature"]')).not.toHaveAttribute('lang', /.*/);
    await expect(page.locator('#app .main')).not.toHaveAttribute('lang', /.*/);
    await expect(page.locator('h1.step-title')).toHaveText(expected[lang].sites);
    await page.locator('[data-nact="sample"]').click();
    await page.locator('[data-ngo="1"]').click();
    // User inputs (the example company's site and company names are English in ja/zh) are not interface text.
    const own = await page.locator('#app input[type="text"], #app input:not([type])').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).filter((v) => v.length > 3));
    const english: string[] = [];
    for (let step = 1; step <= 8; step++) {
      await page.locator(`[data-ngo="${step}"]`).click();
      if (step === 8) await expect(page.locator('h1.step-title')).toHaveText(expected[lang].report);
      // A phrase of two or more lower-case English words in UI text, ignoring data labels marked lang="en" and links.
      english.push(...await page.evaluate(([st, own]) => Array.from(document.querySelectorAll('#app h1, #app h2, #app h3, #app h4, #app button, #app summary, #app legend, #app label, #app th, #stepper button'))
        .filter((e) => !e.closest('[lang="en"]'))
        .map((e) => { const c = e.cloneNode(true) as HTMLElement; c.querySelectorAll('[lang="en"], select, option, a, textarea, input').forEach((x) => x.remove()); return own.reduce((t, o) => t.split(o).join(''), (c.textContent || '').trim()); })
        .filter((t) => /\b[A-Za-z][a-z]{2,} [a-z]{3,}\b/.test(t)).map((t) => `${st}: ${t}`), [step, own] as const));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(r.violations.map((v) => v.id), `${lang} step ${step}`).toEqual([]);
    }
    expect(english, lang).toEqual([]);
  }
});
