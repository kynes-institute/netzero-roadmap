/**
 * Runs every nature data step in order and the size check.
 *
 *   node scripts/nature/build-all.ts [--src <dir>] [--fetch]
 */
import { buildGeo } from './build-geo.ts';
import { buildAqueduct } from './build-aqueduct.ts';
import { buildKrParks } from './build-kr-parks.ts';
import { buildIsic } from './build-isic.ts';
import { buildGbProtected, fetchGb } from './build-gb-protected.ts';
import { buildUsPadus, fetchUs } from './build-us-padus.ts';
import { buildJpA10, fetchJp } from './build-jp-a10.ts';
import { buildManifest } from './build-manifest.ts';
import { checkSize } from './check-size.ts';

const F = process.argv.includes('--fetch');
if (F) for (const f of [fetchGb, fetchUs, fetchJp]) console.log((await f(false)).join('\n'));
for (const step of [() => buildGeo(F), buildAqueduct, buildKrParks, buildGbProtected, buildUsPadus, buildJpA10, buildIsic, buildManifest]) console.log((await step()).join('\n'));
const r = checkSize(); console.log(r.lines.join('\n')); if (!r.ok) process.exit(1);
