// The brightest a galaxy can be, by halo mass and redshift: makes src/universe/address/bounds.json.
// Two tables: central galaxies by the mass their halo has today; others by the mass they fell in with.
//   npx esbuild tools/objects/universe/bounds.ts --bundle --platform=node --format=esm --outfile=/tmp/b.mjs && node /tmp/b.mjs PART PARTS OUT
import { writeFileSync } from 'node:fs';
import { child, uniform, normal } from '../../../src/universe/census/chance';
import { galaxy, haloPath, LAW } from '../../../src/universe/census/galaxy';
import { pathOf } from '../../../src/universe/census/population';
import { ageAt, redshiftAt } from '../../../src/universe/census/cosmos';
import { BAND_NAMES } from '../../../src/universe/census/starlight';
import { MASSES, MASS_FROM, MASS_STEP, SHIFTS } from '../../../src/universe/address/bounds';

const part = Number(process.argv[2]), parts = Number(process.argv[3]), N = 160, out: number[][] = [];
for (let q = 0; q < 2; q++) for (let i = 0; i < MASSES; i++) for (let j = 0; j < SHIFTS.length; j++) {
  if ((i + j) % parts !== part) continue;
  const z = SHIFTS[j]!, t = ageAt(z), best = new Array(8).fill(0);
  for (let s = 0; s < N; s++) {
    const n = child({ hi: 991 + q, lo: i * 100 + j }, s), M = 10 ** (MASS_FROM + (i + uniform(n, 90)) * MASS_STEP);
    let g;
    if (!q) g = galaxy({ name: n, path: haloPath(M, 0, Math.exp(LAW.growthSpread * Math.max(-2.6, Math.min(2.6, normal(n, 91))) - LAW.growthSpread ** 2 / 2)), t });
    else { const ta = 0.8 + uniform(n, 92) * (ageAt(0) - 0.8); g = galaxy({ name: n, path: pathOf(n, M, redshiftAt(ta)), t, infall: ta, host: 1e13 }); }
    BAND_NAMES.forEach((b, k) => { best[k] = Math.max(best[k], g.seen[b]); });
  }
  out.push([q, i, j, ...best.map((v: number) => Math.round(100 * Math.log10(Math.max(1e-3, v))))]);
}
writeFileSync(process.argv[4]!, JSON.stringify(out));
