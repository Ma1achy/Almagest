// source: cloud/disc-volume-4 thick-v5, 110 GM/c², 48 degrees across, viewed at 5 degrees and sampled one pixel in 36.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { loadWasmBytes } from '../../../../helpers/wasm';
import { discOf } from '../../../../../../src/kinds/cosmos/black-hole/index';
import { DISCS } from '../../../../../../src/universe/systems/stars/hole';
const known = JSON.parse(readFileSync(new URL('../physics/stellar/thick-disc.json', import.meta.url), 'utf8')) as {
  width: number;
  height: number;
  step: number;
  first: [number, number];
  halves: {
    rows: [number, number];
    study: number[];
    drawn: number[]
  }[]
};
interface WasmRef {
  memory: WebAssembly.Memory;
  room(n: number): number;
  free_room(p: number, n: number): void;
  out_len(d: number): number;
  disc_make(p: number): number;
  disc_free(d: number): void;
  disc_bands(d: number, p: number, n0: number, n1: number, n2: number, scale: number): number;
  disc_look(d: number, p: number, n: number, step: number, dtau: number, frozen: number, pixel: number): number;
}
let upper: number[], lower: number[]; const sum = (v: readonly number[]) => v.reduce((a, x) => a + x, 0);
beforeAll(async () => {
  const b = readFileSync(new URL('../../../../../../src/kinds/cosmos/black-hole/hole-disc.wasm', import.meta.url));
  const x = loadWasmBytes<WasmRef>(b);
  const d = DISCS.thick, r = discOf('thick', d.massSun, d.eddington, 1);
  const spec = [r.massSun, r.eddington, r.spin, r.outerRg, r.depth, r.height, r.stress, r.cells, r.smallest, r.calm, r.torn, r.seed, Object.keys(DISCS).indexOf(r.state)];
  const sp = x.room(13); new Float64Array(x.memory.buffer, sp, 13).set(spec); const handle = x.disc_make(sp); x.free_room(sp, 13);
  const bp = x.room(1); x.disc_bands(handle, bp, 0, 0, 0, 1); x.free_room(bp, 1);
  const { width: w, height: h, step, first } = known, far = 110, i = 5 * Math.PI / 180, rad = far + 1 + .25 / far, p = 2 * Math.tan(24 * Math.PI / 180) / w, time = 1e5 - 1 - .25 / far;
  const half = ([lo, hi]: [number, number]) => {
    const rays: number[] = []; let n = 0;
    for (let y = lo + first[1]; y < hi; y += step) for (let x0 = first[0]; x0 < w; x0 += step, n++) for (let k = 0; k < 4; k++) {
      const q = (x0 + (k % 2 + .5) / 2 - w / 2) * p, u = (h / 2 - y - ((k >> 1) + .5) / 2) * p, m = Math.hypot(1, q, u);
      rays.push(0, Math.cos(i) * rad, Math.sin(i) * rad, -q / m, (-Math.cos(i) - u * Math.sin(i)) / m, (-Math.sin(i) + u * Math.cos(i)) / m, time);
    }
    const rp = x.room(rays.length); new Float64Array(x.memory.buffer, rp, rays.length).set(rays);
    const outPtr = x.disc_look(handle, rp, rays.length / 7, .8, .6, 0, p / 2);
    const o = new Float32Array(x.memory.buffer, outPtr, x.out_len(handle)).slice();
    x.free_room(rp, rays.length);
    return Array.from({ length: n }, (_, j) => {
      let s = 0;
      for (let k = 0; k < 4; k++) s += .2126 * o[16 * j + 4 * k]! + .7152 * o[16 * j + 4 * k + 1]! + .0722 * o[16 * j + 4 * k + 2]!;
      return s / 4;
    });
  };
  upper = half(known.halves[0]!.rows); lower = half(known.halves[1]!.rows); x.disc_free(handle);
});
const over = (mine: number[], k: number) => sum(mine) / sum(known.halves[k]!.study);
it('is the disc that was measured', () => {
  for (const [k, mine] of [upper, lower].entries()) {
    expect(mine).toHaveLength(known.halves[k]!.drawn.length);
    expect(Math.abs(sum(mine) / sum(known.halves[k]!.drawn) - 1)).toBeLessThan(1e-2);
  }
});
it('has the study\'s light in the upper half, and is no brighter in the lower than when the fault was measured (1.07)', () => {
  expect(Math.abs(over(upper, 0) - 1)).toBeLessThan(.03);
  expect(over(lower, 1)).toBeLessThan(1.08);
});
it.fails('has the study\'s light in the lower half, within 3 %: 7 % too bright', () => { expect(Math.abs(over(lower, 1) - 1)).toBeLessThan(.03); });
