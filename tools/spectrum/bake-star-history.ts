// Bake the census galaxies of makers/galaxy/physics/stars/star-history.ts: npx vite-node tools/spectrum/bake-star-history.ts
import { writeFileSync } from 'node:fs';
import { drawPool } from '../../src/makers/galaxy/catalogue/census-history-pool';
import { BAKED_STEP, FIELDS, HEAD } from '../../src/makers/galaxy/physics/stars/star-history';
const pool = drawPool(), out = Int16Array.from(pool, (v, i) => Math.max(-32767, Math.min(32767, Math.round(v / BAKED_STEP[i % FIELDS < HEAD ? 0 : 1]!))));
writeFileSync(new URL('../../src/makers/galaxy/physics/data/star-history.json', import.meta.url), JSON.stringify({
  source: 'census/history-pool.ts, law of origin/cloud/galaxy-census-2 at ed710beb', pool: Buffer.from(out.buffer).toString('base64') }) + '\n');
