/**
 * Where the carried gas of a scene lies, without a graphics card: the mean columns of its discs laid down by engine/volume/carried.ts,
 * summed along x, y and z. A check of shape, not a picture: no light, no arms, no noise.
 *   npx vite-node tools/galaxies/shapes.ts PRESET OUT.pgm [NAME=VALUE ...]     (SIZE pixels a view, SPAN units across)
 */
import { writeFileSync } from 'node:fs';
import { PRESETS } from '../../src/makers/galaxy/presets/procedural/index';
import { buildGalaxyScene } from '../../src/makers/galaxy/scene/galaxy-spec';
import { buildGalaxyStructureContext } from '../../src/makers/galaxy/subsystems/galaxy-field';
import { CARRY_CELLS, CARRY_MOST, CARRY_STORED, carriedGas, type CarriedField } from '../../src/engine/volume/carried';
import { vtPlace, type VtPlace } from '../../src/makers/galaxy/scene/placement';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';

const [preset, out, ...set] = process.argv.slice(2), n = +(process.env.SIZE ?? 256), span = +(process.env.SPAN ?? 16);
const f16 = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * m / 1024; };
const params = { ...(PRESETS as unknown as Record<string, ProceduralGalaxyParams>)[preset!]!, ...Object.fromEntries(set.map(s => { const [k, v] = s.split('='); return [k, Number(v)]; })) };
const views = [0, 1, 2].map(() => new Float64Array(n * n));
const lay = (f: CarriedField, place: VtPlace, column: (r: number) => number) => {
  const N = CARRY_CELLS, S = CARRY_STORED, h = f.edge / N, block = 4 * S ** 3, R = place.rotation;
  for (let b = 0; b < f.cells.length / 3; b++) for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const at = 2 * block * b + 4 * (x + 1 + S * (y + 1 + S * (z + 1))), one = f16(f.texels[at + 3]!), thin = f16(f.texels[at + block]!), loose = f16(f.texels[at + block + 1]!);
    let k = loose;
    if (one > 0) { const X = f16(f.texels[at]!) / one, Y = f16(f.texels[at + 1]!) / one, Z = f16(f.texels[at + 2]!) / one, tall = Math.max(.6 * h, .03); k += column(Math.hypot(X, Y)) * thin / (tall * 2.5066) * Math.exp(-.5 * (Z / tall) ** 2); }
    if (!(k > 0)) continue;
    const l = [(f.cells[3 * b]! + (x + .5) / N) * f.edge, (f.cells[3 * b + 1]! + (y + .5) / N) * f.edge, (f.cells[3 * b + 2]! + (z + .5) / N) * f.edge];
    const w = [0, 1, 2].map(j => place.centre[j]! + place.scale * (R[j]! * l[0]! + R[3 + j]! * l[1]! + R[6 + j]! * l[2]!));
    const m = k * (h * place.scale) ** 3 / (span / n) ** 2, spread = Math.max(1, Math.ceil(h * place.scale * n / span));
    [[0, 1], [0, 2], [1, 2]].forEach(([a, c], v) => {
      for (let q = 0; q < spread; q++) for (let p = 0; p < spread; p++) {
        const i = Math.floor((w[a!]! / span + .5) * n + p - spread / 2 + .5), j = Math.floor((.5 - w[c!]! / span) * n + q - spread / 2 + .5);
        if (i >= 0 && j >= 0 && i < n && j < n) views[v]![j * n + i]! += m / spread ** 2;
      }
    });
  }
};
const all = buildGalaxyScene(params).galaxies, share = Math.floor(CARRY_MOST / all.filter(g => g.map?.kind === 'tidal').length);
all.forEach(({ spec, map }, i) => {
  const ctx = buildGalaxyStructureContext(spec.params, true), place = vtPlace(map), t0 = performance.now(), f = carriedGas(ctx, map, place, share);
  if (!f) { console.log(i, map?.kind ?? 'at rest', 'gas', !!ctx.gas); return; }
  const g = ctx.gas!, k = g.kpcPerUnit;
  console.log(i, `level ${f.level} bricks ${f.cells.length / 3} kept ${f.kept.toFixed(3)} one sheet ${f.single.toFixed(3)} from ${f.lo.map(x => x.toFixed(1))} to ${f.hi.map(x => x.toFixed(1))} ${(performance.now() - t0).toFixed(0)} ms`);
  lay(f, place, r => .02 * (g.tables.profiles.sigmaHI(r * k) + g.tables.profiles.sigmaH2(r * k)));
});
const image = Buffer.alloc(3 * n * n);
views.forEach((v, q) => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) image[j * 3 * n + q * n + i] = Math.min(255, 255 * Math.asinh(40 * v[j * n + i]!) / Math.asinh(40)); });
writeFileSync(out!, Buffer.concat([Buffer.from(`P5 ${3 * n} ${n} 255\n`), image]));
