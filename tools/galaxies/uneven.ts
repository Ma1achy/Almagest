/**
 * Discs from above at several settings of `uneven`, without a graphics card: the mean gas column of the engine's own processor maps
 * (gas-maps.ts) times the table of makers/galaxy/physics/gas/flow/uneven.ts. No light, no fine noise. A check of shape, not a picture.
 *   npx vite-node tools/galaxies/uneven.ts OUT.pgm PRESET[:SEED] ...      (a row a disc, a column a setting: 0, 1, 2)
 */
import { writeFileSync } from 'node:fs';
import { PRESETS } from '../../src/makers/galaxy/presets/procedural/index';
import { buildGasMaps } from '../../src/makers/galaxy/physics/dust/gas/maps';
import { unevenAt } from '../../src/makers/galaxy/physics/gas/flow/uneven';
import { buildGalaxyStructureContext } from '../../src/makers/galaxy/subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';

const [out, ...discs] = process.argv.slice(2), n = 300, settings = [0, 1, 2], image = Buffer.alloc(n * settings.length * n * discs.length);
discs.forEach((name, row) => settings.forEach((uneven, col) => {
  const [preset, seed] = name.split(':'), p = (PRESETS as unknown as Record<string, ProceduralGalaxyParams>)[preset!]!;
  const ctx = buildGalaxyStructureContext({ ...p, ...(seed && { seed: +seed }), uneven }), gas = ctx.gas!, t0 = performance.now();
  const maps = buildGasMaps(gas, ctx, 256, 256, false) as unknown as { params: Float32Array; map?: Float32Array; data?: Float32Array; aux: Float32Array };
  const map = (maps.map ?? maps.data)!, P = maps.params, k = gas.kpcPerUnit, span = 3.2;
  const read = (x: number, y: number) => {
    const r = Math.hypot(x, y), u = Math.log(Math.max(r, 1e-6) / P[0]!) / P[1]!, i = Math.min(255, Math.max(0, Math.floor(u * 256))), g = Math.min(63, Math.max(0, u * 64 - .5)), q = Math.min(62, Math.floor(g));
    const off = P[16 + 8 * q + 3]! + (g - q) * (P[16 + 8 * (q + 1) + 3]! - P[16 + 8 * q + 3]!), v = (Math.atan2(y, x) - off) / (2 * Math.PI), j = Math.floor((v - Math.floor(v)) * 256) % 256, o = 4 * (i * 256 + j);
    return u > 1 ? 0 : map[o]! + map[o + 1]! + map[o + 2]! + map[o + 3]! + maps.aux[o + 3]!;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + .5) / n * 2 * span - span, y = span - (j + .5) / n * 2 * span, t = ctx.uneven && unevenAt(ctx.uneven, x, y);
    const c = t ? t.gas * read(x - t.shift[0], y - t.shift[1]) : read(x, y);
    image[(row * n + j) * n * settings.length + col * n + i] = Math.min(255, 255 * Math.sqrt(c / 2.2));
  }
  console.log(name, uneven, 'kpc a unit', k.toFixed(2), `${(performance.now() - t0).toFixed(0)} ms`);
}));
writeFileSync(out!, Buffer.concat([Buffer.from(`P5 ${n * settings.length} ${n * discs.length} 255\n`), image]));
