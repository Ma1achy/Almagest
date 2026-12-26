// Dump the baked dust_field tile (log fields and level-0 RGBA density) as raw
// float32 for the offline lab: npx vite-node tools/dust/dump-field-tile.ts OUT_DIR
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bakeDustTile, dustTileLogFields } from '../../src/makers/galaxy/physics/dust/field';

const out = process.argv[2] ?? '.';
let t = performance.now();
const f = dustTileLogFields();
console.log('log fields ms', (performance.now() - t).toFixed(0));
t = performance.now();
const levels = bakeDustTile();
console.log('full bake ms', (performance.now() - t).toFixed(0));
for (const [k, v] of Object.entries(f)) writeFileSync(join(out, `ts_${k}_64.f32`), Buffer.from(new Float32Array(v).buffer));
writeFileSync(join(out, 'ts_tile0_64.f32'), Buffer.from(levels[0]!.data.buffer));
