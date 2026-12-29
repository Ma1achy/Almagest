/** The light of giants is that of the old solved columns: points of any place, star and eye, as scene.py `globe_light` of cloud/ringed-giants gives them (tests/giants/old.json, `seen`). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { columnsSoon, flatOf, kindOf } from '../../../src/photometric/body/giants/look';
import { ACROSS, DOWN, PHASES, seen, soft, tile, type Columns } from '../../../src/photometric/body/giants/columns';
import { KINDS } from '../../../src/photometric/body/giants/kinds';
import { heatOf, LIGHT, TILES } from '../../../src/photometric/body/giants/store';
import { LAM } from '../../../src/photometric/body/rings/systems';
import { livingPart } from '../../../src/photometric/body/living/compose';
import { WORLDS } from '../../../src/photometric/body/living/record';
import XYZ from '../../giants/xyz.json';

type Row = [cloud: number, dye: number, star: number, eye: number, between: number, X: number, Y: number, Z: number];
const old = JSON.parse(readFileSync(new URL('../../giants/old.json', import.meta.url), 'utf8')) as { seen: Record<string, Row[]> };
const tilesOf = (c: Columns[string], channels: readonly (readonly number[])[]) => { const kept = new Map<number, Float32Array>(); return (a: number, i: number) => { let t = kept.get(100 * a + i); if (!t) kept.set(100 * a + i, t = tile(c, channels, a, i)); return t; }; };

it.each(Object.keys(old.seen))('of %s stands within .003 of a white face turned to the star, and within .03 at the thin edge of a crescent', async k => {
  const c = (await columnsSoon())[k]!, tiles = tilesOf(c, XYZ); let far = 0, edge = 0, sum = 0, all = 0; expect([c.depths, c.dyes]).toEqual([KINDS[k as 'saturn'].depths.length, KINDS[k as 'saturn'].dyes.length]);
  for (const [cloud, dye, star, eye, between, ...xyz] of old.seen[k]!) seen(tiles, c, cloud, dye, star, eye, between).forEach((v, i) => { const d = Math.abs(v - xyz[i]!); if (between < Math.cos(135 * Math.PI / 180) && eye < .25) edge = Math.max(edge, d); else far = Math.max(far, d); sum += Math.abs(v - xyz[i]!); all += xyz[i]!; });
  // The tiles are half as fine as the old table (80 by 32, as its own plan has it): only grazing light from behind changes faster than that.
  expect(far).toBeLessThan(.003); expect(edge).toBeLessThan(.03); expect(sum / all).toBeLessThan(.01);
});
it('with its last steps of colour has X, Y and Z just as views.py gives them, at every place of every column', async () => {
  const GAIN = { saturn: [1.17, 1.17, .89], neptune: [.96, 1, 1.06], uranus: [1, 1.04, 1.02] } as const, all = await columnsSoon(); let far = 0;
  for (const [k, g] of Object.entries(GAIN)) { const c = all[k]!; expect(KINDS[k as 'saturn'].gain).toEqual(g); for (const a of [0, 3, 8] as const) for (let i = 0; i < c.depths * c.dyes; i++) { const bare = tile(c, XYZ, a, i), own = tile(c, XYZ, a, i, g); bare.forEach((x, n) => { const p = Math.floor(n / 3), u = Math.sin(Math.PI * (p % ACROSS / (ACROSS - 1) - .5)), v = Math.sin(Math.PI / 2 * Math.floor(p / ACROSS) / (DOWN - 1)), in_ = Math.min(1, .988 / Math.max(Math.hypot(u, v), 1e-9)), t = PHASES[a] * Math.PI / 180, star = u * in_ * Math.sin(t) + Math.sqrt(1 - in_ * in_ * (u * u + v * v)) * Math.cos(t); far = Math.max(far, soft(star) * Math.abs(own[n]! - x * g[n % 3]!)); }); } }
  expect(far).toBeLessThan(1e-4);
});
it('is read where it lies: tiles, angles and places of the shader are those of the tables', () => {
  const code = livingPart.module; expect(code).toContain(`vec2f(column * ${ACROSS}.0, row * ${DOWN}.0)`); expect(code).toContain(`vec2f(${LIGHT[0]}.0, ${LIGHT[1]}.0)`); expect(code).toContain(`array<f32, ${PHASES.length}>(${PHASES.map(p => `${p}.0`).join(', ')})`); expect(TILES).toBeGreaterThanOrEqual(KINDS.jupiter.depths.length * KINDS.jupiter.dyes.length + 2); expect(LAM.length).toBe(8);
});
it('goes by the warmth of its tops, and its shape by its turning', () => {
  const p = { ...WORLDS.giant, like: undefined }; expect([58, 100, 125, 300, 1500].map(warmth => kindOf({ ...p, seed: 1, warmth }))).toEqual(['neptune', 'saturn', 'jupiter', 'veiled', 'hot']); expect(flatOf(p, 6.0268e7)).toBeCloseTo(.098, 1); expect(flatOf(WORLDS.giant, 6e7)).toBe(.098);
  for (const w of [60, 125, 300, 1500]) { const [a, b] = heatOf({ ...p, warmth: w }); expect(a).toBeLessThan(.7 * w); expect(b).toBeGreaterThan(w + 7); }
});
