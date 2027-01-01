import { expect, it } from 'vitest';
import type { PixelRect } from '../../../../../src/engine/render/picture/pack';
import { raySweeps } from '../../../../../src/engine/render/picture/work-bounds';
import { able } from '../../../helpers/native';
import { empty, green, height, opened, renew, TILE, width } from './sweeps';

type Light = [number, number, number];
const SKY: Light = [.1, .15, .2], FRAMES = 10, STRIDE = 4, NEAR_PX = 6;
const MATTER: Readonly<Record<string, { readonly glow: Light; readonly dustPerM: Light }>> = {
  'a flame': { glow: [24, 10, 3], dustPerM: [.001, .001, .001] },
  'a cloud': { glow: [1, 1, 1], dustPerM: [1, 1, 1] },
  'dark smoke': { glow: [0, 0, 0], dustPerM: [2, 2, 2] },
};
// source: OURS, a film whose grey is a little over the light of the sky
const film = (light: number) => light / (light + .5), WHITE = 1;

/** What stands out from the median of the nine round a pixel, by the place of the pixel in the block of a ray, near the edge of what is drawn whole; and how many pixels along it lie far from the whole picture. */
function told(shown: Float32Array, whole: Float32Array) {
  const a = Float64Array.from(shown, film), b = Float64Array.from(whole, film), round = (of: Float64Array, x: number, y: number, far: number) => {
    const out: number[] = [];
    for (let v = Math.max(0, y - far); v <= Math.min(height - 1, y + far); v++) for (let u = Math.max(0, x - far); u <= Math.min(width - 1, x + far); u++) out.push(of[v * width + u]!);
    return out.sort((p, q) => p - q);
  };
  const sums = new Float64Array(STRIDE ** 2), counts = new Float64Array(STRIDE ** 2);
  let off = 0, near = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const wide = round(b, x, y, NEAR_PX);
    if (wide.at(-1)! - wide[0]! < .1) continue;
    const phase = y % STRIDE * STRIDE + x % STRIDE, nine = round(a, x, y, 1);
    sums[phase]! += Math.abs(a[y * width + x]! - nine[nine.length >> 1]!);
    counts[phase]!++;
    near++;
    off += Number(Math.abs(a[y * width + x]! - b[y * width + x]!) > .1);
  }
  const phases = sums.map((sum, i) => sum / counts[i]!), mean = phases.reduce((p, q) => p + q, 0) / phases.length;
  return { grid: Math.max(...phases) - mean, off: off * (2 * NEAR_PX + 1) / near };
}

const sum = (light: Float32Array) => light.reduce((a, b) => a + b, 0);
const at = (x: number, matter: keyof typeof MATTER) => opened({ ...MATTER[matter]!, skyLight: SKY, white: WHITE, radiusM: 6, atM: [x, -1, 40] });
const rect = (from: number, to: number): PixelRect => [Math.max(0, Math.floor(width / 2 + (from - 7) * 90 / 34)), 8, Math.min(width, Math.ceil(width / 2 + (to + 7) * 90 / 34)), height - 6];

it.runIf(able).each(Object.keys(MATTER).flatMap(matter => [[matter, 'stands', 0], [matter, 'moves', .55]] as const))('draws the edge of %s that %s without a grid, from its first rays on', (matter, _, stepM) => {
  let sparse = empty(), before: Float32Array | undefined;
  let bare = 0;
  const stages: ReturnType<typeof at>[] = [], wholes: Float32Array[] = [];
  const kept: number[] = [];
  const all: ReturnType<typeof told>[] = [];
  for (let frame = 0; frame < FRAMES; frame++) {
    const x = -3 + stepM * (9 - Math.abs(9 - frame % 18)), one = stages[frame % 18] ??= at(x, matter), whole = wholes[frame % 18] ??= green(one.exact());
    bare = Math.max(bare, told(whole, whole).grid);
    if (before) sparse = renew(sparse, [rect(x - stepM, x + stepM)], before);
    for (const [phase, { stride, rays }] of raySweeps(one.tileCount, TILE, 4, () => 64).entries()) if (rays !== 'next') {
      sparse = one.walk(sparse, 0, one.tileCount, stride, rays, phase);
      if (stride === STRIDE && phase % 3 === 2) all.push(told(green(one.filled(sparse, STRIDE)), whole));
    }
    kept.push(sum(green(one.filled(sparse, STRIDE))) / sum(whole));
    before = one.kept(sparse, STRIDE);
  }
  for (const { grid } of all) expect(grid - bare).toBeLessThan(.01);
  // source: the glow is the sum of this light, and an edge that lies between two rays two pixels apart can't be told closer
  for (const share of kept) expect(Math.abs(share - 1)).toBeLessThan(.06);
});
