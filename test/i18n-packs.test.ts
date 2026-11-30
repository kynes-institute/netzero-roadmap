import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeEmissions, buildScope3Factors, fillQuestionnaire, pickLang } from '../src/core/index.ts';
import type { EmissionFactor, Scope3Data, QuestionnaireDef } from '../src/core/index.ts';
import { calc } from '../cli/netzero-roadmap.ts';
import { DICT, LANGS, langFromTag } from '../app/i18n.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const JP = read('../data/factors.jp.json');
const CN = read('../data/factors.cn.json');

test('JP and CN packs: every factor has a source URL, version and licence; every input has a factor in every profile', () => {
  for (const [cc, F] of [['jp', JP], ['cn', CN]] as const) {
    const pack = read(`../data/countries/${cc}.json`);
    assert.equal(pack.factorFile, `factors.${cc}.json`);
    assert.ok(F.profiles[pack.defaultProfile], `${cc} default profile`);
    assert.ok(F.license && F.attribution, `${cc} licence and attribution`);
    for (const [pid, p] of Object.entries<{ gwp: string; factors: EmissionFactor[]; labelJa: string; labelZh: string }>(F.profiles)) {
      assert.ok(p.gwp && p.labelJa && p.labelZh, pid);
      for (const f of p.factors) {
        const s = f.source as EmissionFactor['source'] & { license?: string };
        assert.ok(s.url.startsWith('https://'), `${pid}/${f.id} url`);
        assert.ok(s.version, `${pid}/${f.id} version`);
        assert.ok(s.license, `${pid}/${f.id} licence`);
        assert.ok(['verified', 'partial', 'derived'].includes(f.status), `${pid}/${f.id} status`);
        assert.ok(f.labelEn && f.labelJa && f.labelZh, `${pid}/${f.id} labels`);
        assert.ok(f.tco2ePerUnit > 0);
      }
      for (const i of pack.inputs) assert.ok(p.factors.some((f) => f.id === i.factorId), `${pid}: ${i.factorId}`);
    }
    for (const l of LANGS) assert.ok(pack.packNote[l], `${cc} packNote ${l}`);
  }
  assert.equal(read('../data/countries/jp.json').currency, 'JPY');
  assert.equal(read('../data/countries/cn.json').currency, 'CNY');
  assert.equal(read('../data/countries/jp.json').packStatus, 'complete');
  assert.equal(read('../data/countries/cn.json').packStatus, 'partial');
});

test('JP factors match 環境省 一覧 (別表1 × 別表2 × 44/12), the R8 electricity and gas lists, and scheme GWPs', () => {
  const def: EmissionFactor[] = JP.profiles['jp-santei-r8-default'].factors;
  const nat: EmissionFactor[] = JP.profiles['jp-santei-r8-national'].factors;
  const get = (fs: EmissionFactor[], id: string) => fs.find((f) => f.id === id)!;
  assert.equal(get(def, 'electricity').tco2ePerUnit, 0.416); // 代替値 0.000416 t-CO2/kWh
  assert.equal(get(nat, 'electricity').tco2ePerUnit, 0.423); // 全国平均係数 0.000423 t-CO2/kWh
  assert.equal(get(def, 'city-gas').tco2ePerUnit, 2.05); // ガス 代替値 t-CO2/千m3
  // [factor id, 発熱量, tC/GJ, 参考1 rounded tCO2 per unit]
  const table: [string, number, number, number][] = [['diesel-mobile', 38.0, 0.0188, 2.62], ['diesel-stationary', 38.0, 0.0188, 2.62], ['gasoline-mobile', 33.4, 0.0187, 2.29], ['kerosene-stationary', 36.5, 0.0187, 2.50], ['a-heavy-oil-stationary', 38.9, 0.0193, 2.75], ['lpg-stationary', 50.1, 0.0163, 2.99]];
  for (const [id, hv, cf, rounded] of table) {
    const f = get(def, id) as EmissionFactor & { components: { heatValue: number; carbonPerGJ: number } };
    assert.equal(f.components.heatValue, hv); assert.equal(f.components.carbonPerGJ, cf);
    close(f.tco2ePerUnit, hv * cf * 44 / 12, 1e-8);
    assert.equal(Math.round(f.tco2ePerUnit * 100) / 100, rounded, `${id} vs 参考1`);
    assert.equal(f.status, 'partial'); // CO2 only
    assert.deepEqual(get(nat, id), f);
  }
  assert.equal(get(def, 'refrigerant-hfc-32').tco2ePerUnit, 0.677);
  assert.equal(get(def, 'refrigerant-hfc-134a').tco2ePerUnit, 1.3);
  close(get(def, 'refrigerant-r-410a').tco2ePerUnit, (0.5 * 677 + 0.5 * 3170) / 1000);
  assert.equal(get(def, 'refrigerant-r-410a').status, 'derived');
});

test('CN factors match 公告2025年第47号 and 工业其他行业指南 表2.1 (NCV × CC × 10⁻³ × OF × 44/12)', () => {
  const fs: EmissionFactor[] = CN.profiles['cn-mee-2023'].factors;
  const get = (id: string) => fs.find((f) => f.id === id)! as EmissionFactor & { components: { ncv: number; carbonContent: number; oxidation: number } };
  assert.equal(get('electricity').tco2ePerUnit, 0.5306);
  const table: [string, number, number, number][] = [['natural-gas', 389.31, 15.30, 0.99], ['diesel-mobile', 43.33, 20.20, 0.98], ['diesel-stationary', 43.33, 20.20, 0.98], ['gasoline-mobile', 44.80, 18.90, 0.98], ['lpg-stationary', 47.31, 17.20, 0.99], ['fuel-oil-stationary', 40.19, 21.10, 0.98]];
  for (const [id, ncv, cc, of] of table) {
    const f = get(id);
    assert.deepEqual([f.components.ncv, f.components.carbonContent, f.components.oxidation], [ncv, cc, of]);
    close(f.tco2ePerUnit, ncv * cc * 1e-3 * of * 44 / 12, 1e-8);
    assert.equal(f.status, 'partial');
  }
  assert.equal(fs.some((f) => f.id.startsWith('refrigerant')), false);
});

test('JP and CN emissions: country input units convert to factor units', () => {
  const jp = read('../data/countries/jp.json');
  const cn = read('../data/countries/cn.json');
  const conv = (pack: { inputs: { factorId: string; toFactor: number }[] }, id: string, v: number) => ({ factorId: id, amount: v * pack.inputs.find((i) => i.factorId === id)!.toFactor });
  const j = computeEmissions([conv(jp, 'electricity', 100000), conv(jp, 'city-gas', 10000), conv(jp, 'diesel-mobile', 2000), conv(jp, 'refrigerant-hfc-32', 3)], JP.profiles['jp-santei-r8-default'].factors);
  close(j.total, 41.6 + 20.5 + 2 * 38.0 * 0.0188 * 44 / 12 + 2.031, 0.006);
  const c = computeEmissions([conv(cn, 'electricity', 200000), conv(cn, 'natural-gas', 5000), conv(cn, 'diesel-mobile', 1000)], CN.profiles['cn-mee-2023'].factors);
  close(c.total, 106.12 + 0.5 * 389.31 * 15.30e-3 * 0.99 * 44 / 12 + 43.33 * 20.20e-3 * 0.98 * 44 / 12, 0.006);
});

test('CLI accepts JP and CN', async () => {
  const j = await calc({ country: 'JP', baseYear: 2025, activity: [{ factorId: 'electricity', amount: 10 }] });
  close(j.results.total, 4.16);
  const c = await calc({ country: 'cn', baseYear: 2025, activity: [{ factorId: 'electricity', amount: 10 }] });
  close(c.results.total, 5.306);
});

test('Scope 3: JP and CN get UK proxies (status proxy) and fuel-based factors from their own packs, with ja/zh labels', () => {
  const s3 = read('../data/scope3.json') as Scope3Data;
  for (const [cc, F, prof] of [['JP', JP, 'jp-santei-r8-default'], ['CN', CN, 'cn-mee-2023']] as const) {
    const fs = buildScope3Factors(s3, cc, F.profiles[prof].factors, F.profiles[prof].gwp);
    assert.ok(fs.some((f) => f.status === 'proxy' && f.proxyOf === 'UK' && f.labelJa?.startsWith('[') && f.labelZh?.startsWith('[')), cc);
    const fuel = fs.find((f) => f.id === 'fuel:diesel-mobile')!;
    assert.equal(fuel.tco2ePerUnit, F.profiles[prof].factors.find((f: EmissionFactor) => f.id === 'diesel-mobile').tco2ePerUnit);
    assert.ok(fuel.labelJa && fuel.labelZh);
  }
});

test('dictionaries: ja and zh have exactly the keys, array lengths and function arities of ko and en', () => {
  const shape = (v: unknown, path: string, out: string[]) => {
    if (typeof v === 'function') out.push(`${path}()${v.length}`);
    else if (Array.isArray(v)) { out.push(`${path}[${v.length}]`); v.forEach((x, i) => shape(x, `${path}.${i}`, out)); }
    else if (v && typeof v === 'object') for (const k of Object.keys(v).sort()) shape((v as Record<string, unknown>)[k], `${path}.${k}`, out);
    else out.push(`${path}:${typeof v}`);
    return out;
  };
  const ko = shape(DICT.ko, '', []);
  for (const l of ['en', 'ja', 'zh'] as const) assert.deepEqual(shape(DICT[l], '', []), ko, l);
});

test('dictionaries: no imperatives or empty strings in ja and zh; HTML tags and placeholders preserved', () => {
  const strings = (v: unknown, out: [string, string][] = [], path = ''): [string, string][] => {
    if (typeof v === 'string') out.push([path, v]);
    else if (typeof v === 'function') { const args = Array.from({ length: v.length }, (_, i) => `#${i}`); try { const r = v(...args); if (typeof r === 'string') out.push([path, r]); } catch { /* numeric helpers */ } }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, out, `${path}.${k}`);
    return out;
  };
  const tags = (s: string) => (s.match(/<\/?[a-z]+/g) ?? []).sort().join(',');
  const ko = new Map(strings(DICT.ko));
  for (const l of ['ja', 'zh'] as const) {
    for (const [p, s] of strings(DICT[l])) {
      if (p.startsWith('.stepTitle.0') || p.startsWith('.stepDesc.0')) continue;
      assert.ok(s.trim().length > 0 || ko.get(p) === '', `${l}${p} empty`);
      assert.doesNotMatch(s, l === 'ja' ? /ください|しましょう|！/ : /(?<!申)请|让我们|！/, `${l}${p}: ${s}`);
      if (ko.has(p)) assert.equal(tags(s), tags(ko.get(p)!), `${l}${p} tags`);
      if (ko.has(p)) for (const ph of ko.get(p)!.match(/#\d/g) ?? []) assert.ok(s.includes(ph), `${l}${p} lost ${ph}`);
    }
  }
});

test('language detection from browser tags (local, no network)', () => {
  assert.equal(langFromTag('ja-JP'), 'ja');
  assert.equal(langFromTag('zh-CN'), 'zh');
  assert.equal(langFromTag('zh-Hant-TW'), 'zh');
  assert.equal(langFromTag('ko'), 'ko');
  assert.equal(langFromTag('en-GB'), 'en');
  assert.equal(langFromTag('fr-FR'), null);
});

test('pickLang: ja/zh fields, falling back to English, then Korean; questionnaires fill in every language', () => {
  const o = { name: '이름', nameEn: 'Name', nameJa: '名前' };
  assert.equal(pickLang(o, 'name', 'ko'), '이름');
  assert.equal(pickLang(o, 'name', 'ja'), '名前');
  assert.equal(pickLang(o, 'name', 'zh'), 'Name');
  assert.equal(pickLang({ name: '이름' }, 'name', 'en'), '이름');
  const q = read('../data/questionnaires/generic-supplier.json') as QuestionnaireDef & { sheetJa: string; sheetZh: string };
  assert.ok(q.sheetJa.length <= 31 && q.sheetZh.length <= 31);
  for (const l of LANGS) {
    const rows = fillQuestionnaire(q, {}, l);
    assert.equal(rows.length, q.fields.length);
    for (const r of rows) assert.ok(r.name, `${l} ${r.id}`);
  }
});

test('Excel sheet names in every language: ≤31 characters, no forbidden characters', () => {
  const bad = /[:\\/?*[\]]/;
  for (const l of LANGS) {
    const T = DICT[l];
    for (const n of [...T.csv.sheets, T.sb.sheet, T.s3.sheet]) { assert.ok(n.length <= 31, `${l} ${n}`); assert.doesNotMatch(n, bad, `${l} ${n}`); }
  }
  for (const f of ['cdp-sme', 'generic-supplier', 'kssb-s2', 'vsme-b3']) {
    const q = read(`../data/questionnaires/${f}.json`);
    for (const k of ['sheet', 'sheetEn', 'sheetJa', 'sheetZh']) { assert.ok(q[k].length <= 31, `${f} ${k}`); assert.doesNotMatch(q[k], bad); }
  }
});
