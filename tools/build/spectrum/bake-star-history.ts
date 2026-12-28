import { writeFileSync } from 'node:fs';
import { drawPool } from '../../../src/makers/cosmos/galaxy/catalogue/census-history-pool';
import { BAKED_STEP, FIELDS, HEAD } from '../../../src/makers/cosmos/galaxy/physics/stars/star-history';
const pool = drawPool(), out = Int16Array.from(pool, (v, i) => Math.max(-32767, Math.min(32767, Math.round(v / BAKED_STEP[i % FIELDS < HEAD ? 0 : 1]!))));
writeFileSync(new URL('../../../src/makers/cosmos/galaxy/physics/data/star-history.json', import.meta.url), JSON.stringify({
  source: 'tools/build/spectrum/bake-star-history.ts from catalogue/census-history-pool.ts', pool: Buffer.from(out.buffer).toString('base64') }) + '\n');
