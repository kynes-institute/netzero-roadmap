/**
 * Runs every nature data step in order and the size check.
 *
 *   node scripts/nature/build-all.ts [--src <dir>] [--fetch]
 */
import { buildGeo } from './build-geo.ts';
import { buildAqueduct } from './build-aqueduct.ts';
import { buildKrParks } from './build-kr-parks.ts';
import { buildIsic } from './build-isic.ts';
import { buildManifest } from './build-manifest.ts';
import { checkSize } from './check-size.ts';

for (const step of [() => buildGeo(process.argv.includes('--fetch')), buildAqueduct, buildKrParks, buildIsic, buildManifest]) console.log((await step()).join('\n'));
const r = checkSize(); console.log(r.lines.join('\n')); if (!r.ok) process.exit(1);
