import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { calc } from '../cli/netzero-roadmap.ts';
import { handle, TOOLS, SUPPORTED_PROTOCOLS } from '../cli/mcp-server.ts';

const server = fileURLToPath(new URL('../cli/mcp-server.ts', import.meta.url));
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
let proc: ChildProcessWithoutNullStreams;
const pending = new Map<number | string | null, (m: any) => void>();
const unsolicited: any[] = [];
let nextId = 1;

before(() => {
  proc = spawn(process.execPath, [server], { stdio: ['pipe', 'pipe', 'pipe'] });
  createInterface({ input: proc.stdout }).on('line', (line) => {
    const m = JSON.parse(line);
    const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m); } else unsolicited.push(m);
  });
});
after(() => { proc.stdin.end(); proc.kill(); });

function send(method: string, params?: unknown): Promise<any> {
  const id = nextId++;
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`timeout: ${method}`)), 10_000);
    pending.set(id, (m) => { clearTimeout(t); res(m); });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }) + '\n');
  });
}
const call = async (name: string, args: unknown) => (await send('tools/call', { name, arguments: args })).result;
const json = (r: any) => JSON.parse(r.content[0].text);

test('mcp: initialize negotiates the protocol version and states the message', async () => {
  const m = await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  assert.equal(m.result.protocolVersion, '2025-06-18');
  assert.equal(m.result.serverInfo.name, 'netzero-roadmap-mcp');
  assert.equal(m.result.serverInfo.version, read('../package.json').version);
  assert.deepEqual(m.result.capabilities, { tools: { listChanged: false } });
  assert.match(m.result.instructions, /let the tool supply the numbers/i);
  const unknown = await send('initialize', { protocolVersion: '1999-01-01' });
  assert.equal(unknown.result.protocolVersion, SUPPORTED_PROTOCOLS[0]);
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  assert.deepEqual((await send('ping')).result, {});
  assert.equal(unsolicited.length, 0, 'notifications get no response');
});

test('mcp: tools/list exposes the five tools with input schemas', async () => {
  const m = await send('tools/list');
  assert.deepEqual(m.result.tools.map((t: any) => t.name), ['list_countries', 'get_emission_factor', 'calculate_footprint', 'sbti_sme_precheck', 'nature_locate']);
  for (const t of m.result.tools) { assert.equal(t.inputSchema.type, 'object'); assert.ok(t.description.length > 40); }
});

test('mcp: list_countries reports packs, licences, status counts and nature coverage', async () => {
  const r = await call('list_countries', {});
  assert.equal(r.isError, false);
  const out = json(r);
  assert.deepEqual(out.countries.map((c: any) => c.id), ['KR', 'UK', 'US', 'JP', 'CN']);
  const kr = out.countries.find((c: any) => c.id === 'KR');
  const data = read('../data/factors.kr.json');
  assert.equal(kr.factorPack.dataset, data.dataset);
  assert.equal(kr.factorPack.version, data.version);
  assert.equal(kr.factorPack.licence, data.license);
  const prof = kr.factorPack.profiles.find((p: any) => p.id === 'kr-ets4-sar');
  assert.equal(Object.values(prof.status as Record<string, number>).reduce((a, b) => a + b, 0), prof.factors);
  assert.deepEqual(kr.nature.protectedAreaScreening, ['protected/kr-knps.json']);
  assert.deepEqual(out.countries.find((c: any) => c.id === 'UK').nature.protectedAreaScreening, ['protected/gb-ne.json']);
  assert.deepEqual(out.countries.find((c: any) => c.id === 'US').nature.protectedAreaScreening, ['protected/us-padus.json']);
  assert.match(out.countries.find((c: any) => c.id === 'CN').nature.protectedAreaScreening, /not screened/);
  assert.deepEqual(r.structuredContent, out);
});

test('mcp: get_emission_factor returns value, source, version and status from the data file', async () => {
  const f = read('../data/factors.kr.json').profiles['kr-ets4-sar'].factors.find((x: any) => x.id === 'electricity');
  const out = json(await call('get_emission_factor', { country: 'KR', factorId: 'electricity' }));
  assert.equal(out.factor.value, f.tco2ePerUnit);
  assert.equal(out.factor.valueUnit, 'tCO2e/MWh');
  assert.equal(out.factor.status, f.status);
  assert.deepEqual(out.factor.source, f.source);
  assert.equal(out.gwp, 'SAR');
  const list = json(await call('get_emission_factor', { country: 'uk' }));
  assert.ok(list.scope1and2.length > 3 && list.scope3.length > 3);
  const s3 = json(await call('get_emission_factor', { country: 'UK', factorId: 'uk-freight-hgv-avg' }));
  assert.equal(s3.factor.scope, 3);
  assert.ok(s3.factor.source?.url || s3.factor.source?.title);
  const bad = await call('get_emission_factor', { country: 'KR', factorId: 'no-such-factor' });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /No factor/);
  const badCountry = await call('get_emission_factor', { country: 'FR' });
  assert.equal(badCountry.isError, true);
});

test('mcp: calculate_footprint equals the CLI calculation, including the reproducibility code', async () => {
  const input = { country: 'KR', baseYear: 2025, activity: [{ factorId: 'electricity', amount: 3200 }, { factorId: 'city-gas', amount: 210 }] };
  const out = json(await call('calculate_footprint', input));
  const ref = await calc(input);
  assert.deepEqual(out.results, ref.results);
  assert.deepEqual(out.fingerprint, ref.fingerprint);
  assert.equal(out.ledger.length, 2);
  assert.match(out.disclaimer, /Not SBTi validation/);
  const unknown = await call('calculate_footprint', { country: 'KR', baseYear: 2025, activity: [{ factorId: 'unobtainium', amount: 1 }] });
  assert.equal(unknown.isError, true);
  assert.match(unknown.content[0].text, /Unknown factor id/);
  const neg = await call('calculate_footprint', { country: 'KR', baseYear: 2025, activity: [{ factorId: 'electricity', amount: -1 }] });
  assert.equal(neg.isError, true);
  const missing = await call('calculate_footprint', { country: 'KR', activity: [] });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /baseYear/);
});

test('mcp: sbti_sme_precheck reports minimum ambition and leaves unknown facts as "check"', async () => {
  const out = json(await call('sbti_sme_precheck', { scope1: 585, scope2Location: 1454, baseYear: 2025, targetYear: 2030, reductionPct: 21 }));
  assert.equal(out.minimumReductionPct, 21);
  const by = Object.fromEntries(out.items.map((i: any) => [i.id, i]));
  assert.equal(by['elig-emissions'].status, 'met');
  assert.equal(by['ambition'].status, 'met');
  assert.equal(by['elig-fi-og'].status, 'check');
  assert.ok(by['ambition'].ref.length > 0);
  const low = json(await call('sbti_sme_precheck', { scope1: 9000, scope2Location: 2000, baseYear: 2025, targetYear: 2030, reductionPct: 10 }));
  const lb = Object.fromEntries(low.items.map((i: any) => [i.id, i.status]));
  assert.equal(lb['elig-emissions'], 'not-met');
  assert.equal(lb['ambition'], 'not-met');
});

test('mcp: nature_locate screens protected areas and water stress from bundled data', async () => {
  const inPark = json(await call('nature_locate', { lat: 37.66, lon: 126.98 }));
  assert.equal(inPark.country, 'KR');
  assert.equal(inPark.province.iso, 'KR-41');
  assert.equal(inPark.protectedAreas[0].hits[0].proximity, 'inside');
  assert.match(inPark.protectedAreas[0].hits[0].name, /Bukhansan/);
  assert.ok(inPark.datasets.some((d: any) => d.id === 'aqueduct-bws' && d.licence === 'CC BY 4.0'));
  const jeonju = json(await call('nature_locate', { lat: 35.8242, lon: 127.148, country: 'KR' }));
  assert.equal(jeonju.waterStress.waterScarceC30, true);
  const byProvince = json(await call('nature_locate', { adm1Iso: 'KR-41' }));
  assert.equal(byProvince.basis, 'province');
  assert.equal(byProvince.waterStress.level, 'province');
  const london = json(await call('nature_locate', { lat: 51.5, lon: -0.12 }));
  assert.equal(london.country, 'UK');
  assert.equal(london.protectedAreas[0].dataset, 'gb-ne');
  assert.equal(london.protectedAreas[0].coverage, 'full');
  const edinburgh = json(await call('nature_locate', { lat: 55.9533, lon: -3.1883 }));
  assert.equal(edinburgh.protectedAreas[0].coverage, 'gap');
  assert.equal(edinburgh.protectedAreas[0].notCovered, 'Scotland');
  const yellowstone = json(await call('nature_locate', { lat: 44.4605, lon: -110.8281 }));
  assert.equal(yellowstone.country, 'US');
  assert.ok(yellowstone.protectedAreas[0].hits.some((h: any) => h.name === 'Yellowstone National Park' && h.proximity === 'inside'));
  const shanghai = json(await call('nature_locate', { lat: 31.23, lon: 121.47 }));
  assert.equal(shanghai.country, 'CN');
  assert.match(shanghai.protectedAreas, /not screened/);
  const sea = json(await call('nature_locate', { lat: 0, lon: 0 }));
  assert.equal(sea.country, null);
  const none = await call('nature_locate', {});
  assert.equal(none.isError, true);
  const range = await call('nature_locate', { lat: 91, lon: 0 });
  assert.equal(range.isError, true);
});

test('mcp: protocol errors (unknown method, unknown tool, parse error, bad arguments)', async () => {
  assert.equal((await send('resources/list')).error.code, -32601);
  assert.equal((await send('tools/call', { name: 'nope', arguments: {} })).error.code, -32602);
  const extra = await call('list_countries', { foo: 1 });
  assert.equal(extra.isError, true);
  const parse = await new Promise<any>((res) => { pending.set(null, res); proc.stdin.write('{not json\n'); });
  assert.equal(parse.error.code, -32700);
  assert.equal((await handle({ jsonrpc: '1.0', id: 9, method: 'ping' } as any) as any).error.code, -32600);
});

test('mcp: the server makes no network calls (no network modules or fetch in its sources)', () => {
  for (const f of ['../cli/mcp-server.ts', '../cli/netzero-roadmap.ts']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /node:(http|https|net|dgram|tls)|\bfetch\(|XMLHttpRequest|WebSocket/);
  }
  assert.equal(TOOLS.length, 5);
});
