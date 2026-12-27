/**
 * The thick disc from 5 degrees above against the study's picture (cloud/disc-volume-4, thick-v5: 110 GM/c^2, 48 degrees across), one pixel in 36, through the core the page has.
 * A named fault: the half of the picture below the middle of the disc is 7 to 8 % too bright, single bands up to 19 %. From 30 degrees the thick disc agrees (.999), as thin and opaque do from 5 (.99, 1.00). Cause unknown.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { discOf, makeTables, useCore } from '../../../../../src/kinds/black-hole/index';
import { DISCS } from '../../../../../src/universe/systems/stars/hole';
const known = JSON.parse(readFileSync(new URL('../physics/stellar/thick-disc.json', import.meta.url), 'utf8')) as { width: number; height: number; step: number; first: [number, number]; halves: { rows: [number, number]; study: number[]; drawn: number[] }[] };
let upper: number[], lower: number[]; const sum = (v: readonly number[]) => v.reduce((a, x) => a + x, 0);
beforeAll(async () => {
  const b = readFileSync(new URL('../../../../../src/kinds/black-hole/hole-disc.wasm', import.meta.url)); useCore(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  const d = DISCS.thick, disc = await makeTables(discOf('thick', d.massSun, d.eddington, 1)); disc.bands(null);
  // The study's camera (kinds/black-hole/core/examples/picture.rs): its distances are isotropic ones, also in its time; two rays a side for each pixel.
  const { width: w, height: h, step, first } = known, far = 110, i = 5 * Math.PI / 180, r = far + 1 + .25 / far, p = 2 * Math.tan(24 * Math.PI / 180) / w, time = 1e5 - 1 - .25 / far;
  const half = ([lo, hi]: [number, number]) => {
    const rays: number[] = []; let n = 0;
    for (let y = lo + first[1]; y < hi; y += step) for (let x = first[0]; x < w; x += step, n++) for (let k = 0; k < 4; k++) {
      const q = (x + (k % 2 + .5) / 2 - w / 2) * p, u = (h / 2 - y - ((k >> 1) + .5) / 2) * p, m = Math.hypot(1, q, u);
      rays.push(0, Math.cos(i) * r, Math.sin(i) * r, -q / m, (-Math.cos(i) - u * Math.sin(i)) / m, (-Math.sin(i) + u * Math.cos(i)) / m, time);
    }
    const o = disc.look(rays, .8, .6, false, p / 2); return Array.from({ length: n }, (_, j) => { let s = 0; for (let k = 0; k < 4; k++) s += .2126 * o[16 * j + 4 * k]! + .7152 * o[16 * j + 4 * k + 1]! + .0722 * o[16 * j + 4 * k + 2]!; return s / 4; });
  };
  upper = half(known.halves[0]!.rows); lower = half(known.halves[1]!.rows); disc.free();
}, 240000);
const over = (mine: number[], k: number) => sum(mine) / sum(known.halves[k]!.study);
// The march meets the gas at chance places drawn from the last digits of a ray: a nudge of 1e-15 moves a pixel by some 2 % and the sum by .1 to .7 %.
it('is the disc that was measured', () => { for (const [k, mine] of [upper, lower].entries()) { expect(mine).toHaveLength(known.halves[k]!.drawn.length); expect(Math.abs(sum(mine) / sum(known.halves[k]!.drawn) - 1)).toBeLessThan(1e-2); } });
it('has the study\'s light in the upper half, and is no brighter in the lower than when the fault was measured (1.07)', () => { expect(Math.abs(over(upper, 0) - 1)).toBeLessThan(.03); expect(over(lower, 1)).toBeLessThan(1.08); });
it.fails('has the study\'s light in the lower half, within 3 %: 7 % too bright', () => { expect(Math.abs(over(lower, 1) - 1)).toBeLessThan(.03); });
