import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

/**
 * Large protected-area files (England, US, Japan; 2.8–7.4 MB each before compression) are not precached on the
 * first visit; the service worker caches them when a site in that country is first screened (runtime cache in sw.js).
 */
const ON_DEMAND = /^assets\/(gb-ne|us-padus|jp-a10)-[\w-]+\.js$/;

/** Writes the list of built files into dist/sw.js so the app works offline after the first visit. */
function precacheList(): Plugin {
  let outDir = '';
  return {
    name: 'kynes-precache',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir.startsWith('/') ? c.build.outDir : join(c.root, c.build.outDir); },
    closeBundle() {
      const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
      const files = walk(outDir).map((f) => relative(outDir, f).split(sep).join('/'))
        .filter((f) => f !== 'sw.js' && !f.startsWith('social-preview') && !ON_DEMAND.test(f)).sort();
      const id = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      const swPath = join(outDir, 'sw.js');
      const sw = readFileSync(swPath, 'utf8')
        .replace("const BUILD = 'dev';", `const BUILD = '${id}';`)
        .replace("const PRECACHE = ['./', './index.html'];", `const PRECACHE = ${JSON.stringify(['./', ...files.map((f) => `./${f}`)])};`);
      if (!sw.includes(id)) throw new Error('sw.js placeholders not found');
      writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({ root: 'app', base: './', plugins: [precacheList()], build: { outDir: '../dist', emptyOutDir: true, target: 'es2022' } });
