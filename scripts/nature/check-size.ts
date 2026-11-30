/**
 * Size budget for bundled nature data. Fails (exit 1) when a country's lazily loaded files exceed
 * BUDGET_PER_COUNTRY gzipped, or all of data/nature exceeds BUDGET_TOTAL gzipped.
 *
 *   node scripts/nature/check-size.ts
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { OUT, readJson, isMain } from './common.ts';

export const BUDGET_PER_COUNTRY = 3 * 1024 * 1024;
export const BUDGET_TOTAL = 12 * 1024 * 1024;

const gz = (p: string) => gzipSync(readFileSync(p), { level: 9 }).length;
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

export function checkSize(): { ok: boolean; lines: string[] } {
  const m = readJson(join(OUT, 'manifest.json')); const lines: string[] = []; let ok = true;
  for (const [cc, c] of Object.entries<any>(m.countries)) {
    const files = [c.geo, ...c.protected]; const size = files.reduce((a: number, f: string) => a + gz(join(OUT, f)), 0);
    const pass = size <= BUDGET_PER_COUNTRY; ok &&= pass;
    lines.push(`${pass ? 'ok  ' : 'FAIL'} ${cc}: ${(size / 1024).toFixed(0)} KiB gzipped (budget ${BUDGET_PER_COUNTRY / 1024} KiB) ${files.join(', ')}`);
  }
  const total = walk(OUT).reduce((a, p) => a + gz(p), 0); const pass = total <= BUDGET_TOTAL; ok &&= pass;
  lines.push(`${pass ? 'ok  ' : 'FAIL'} data/nature total: ${(total / 1024).toFixed(0)} KiB gzipped (budget ${BUDGET_TOTAL / 1024} KiB), ${walk(OUT).map((p) => relative(OUT, p)).length} files`);
  return { ok, lines };
}

if (isMain(import.meta.url)) { const r = checkSize(); console.log(r.lines.join('\n')); if (!r.ok) process.exit(1); }
