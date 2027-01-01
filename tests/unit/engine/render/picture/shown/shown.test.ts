import { expect, it } from 'vitest';
import { blockOf, changedIn, sampleOf, shownNumbers } from '../../../../../../src/engine/render/picture/shown/record.dev';
import { shownCode } from '../../../../../../src/engine/render/picture/shader-code';
import { able, drawNative } from '../../../../helpers/native';

const WIDTH = 16, HEIGHT = 16, PIXELS = WIDTH * HEIGHT, FOCAL = 16, FAR = 1e38;
interface Scene { readonly screen: (x: number, y: number) => number; readonly depthM?: (x: number, y: number) => number; readonly was?: (x: number, y: number) => number; readonly wasM?: (x: number, y: number) => number; readonly movedM?: number; readonly stands?: boolean; readonly passed?: number; readonly before?: number }
const grey = (value: number) => (value * 0x10101 | 0xff000000) >>> 0;

function drawn({ screen, depthM = () => 10, was = screen, wasM = depthM, movedM = 0, stands = !movedM, passed = 1, before = 0 }: Scene, output: 6 | 7) {
  const cfg = new ArrayBuffer(112), floats = new Float32Array(cfg), words = new Uint32Array(cfg);
  floats.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, movedM, 0, 0, 0, WIDTH / 2, HEIGHT / 2, FOCAL, FOCAL]);
  words.set([WIDTH, HEIGHT, 1, 1], 20);
  floats[24] = passed;
  words.set([1, Number(stands), 0], 25);
  const each = <T>(make: (x: number, y: number) => T) => Array.from({ length: PIXELS }, (_, n) => make(n % WIDTH, Math.floor(n / WIDTH)));
  const light = new Float32Array(12 * PIXELS), last = new Uint32Array(2 * PIXELS), lastM = new Float32Array(last.buffer);
  each(depthM).forEach((m, n) => { light[12 * n + 3] = m; if (m >= FAR) light.fill(1, 12 * n + 4, 12 * n + 7); });
  each(was).forEach((value, n) => { last[2 * n] = grey(value); });
  each(wasM).forEach((m, n) => { lastM[2 * n + 1] = m; });
  const out = drawNative(shownCode(shownNumbers), [words, Uint32Array.of(WIDTH, ...each(screen).map(grey)), Uint32Array.of(WIDTH, ...each(() => grey(before))), new Uint32Array(light.buffer), last, new Uint32Array(2 * PIXELS), new Uint32Array(8), new Uint32Array(2 * 3 * 4)], [WIDTH, HEIGHT], 1, output);
  return new Uint32Array(out.buffer);
}
const change = (scene: Scene) => changedIn({ changes: drawn(scene, 6), widthPx: WIDTH }, 1);

it.runIf(able)('finds nothing where nothing changed, and the pixel that jumped where the eye stands', () => {
  expect(change({ screen: () => 100 })).toMatchObject({ change: 0, jumped: 0, compared: PIXELS });
  const found = change({ screen: (x, y) => x === 5 && y === 3 ? 202 : 100, was: () => 100 });
  expect(found).toMatchObject({ at: [5, 3], jumped: 1 });
  expect(found.change).toBeCloseTo(.4, 2);
});
it.runIf(able)('takes an edge that moves with the eye for motion, and one that moves by itself for a jump', () => {
  // one metre to the side at ten metres and a focal length of 16 px moves the ground by 1.6 px
  const edge = (at: number) => (x: number) => x < at ? 50 : 200;
  expect(change({ screen: edge(8), was: edge(9.6), movedM: 1 }).change).toBe(0);
  expect(change({ screen: edge(8), was: edge(13), movedM: 1 }).change).toBeGreaterThan(.5);
});
it.runIf(able)('does not call what a nearer thing uncovers a jump, but one that came out of nothing', () => {
  const near = (from: number, to: number, there: number, else_: number) => (x: number) => x >= from && x < to ? there : else_;
  const uncovered = change({ screen: () => 200, depthM: () => 100, was: near(4, 8, 20, 200), wasM: near(4, 8, 2, 100), movedM: .2 });
  expect(uncovered.change).toBe(0);
  expect(uncovered.uncovered).toBeGreaterThan(0);
  expect(change({ screen: near(4, 8, 20, 200), depthM: near(4, 8, 2, 100), was: () => 200, wasM: () => 100, movedM: .2 }).change).toBeGreaterThan(.6);
});
it.runIf(able)('sums a block of the passing picture with its solids and their distance', () => {
  const out = drawn({ screen: () => 200, before: 100, passed: .5, depthM: x => x < 4 ? 8 : FAR }, 7), one = { widthPx: WIDTH, heightPx: HEIGHT };
  const block = blockOf(one, sampleOf({ ...one, samples: out }, 1), 0);
  expect(block.light[0]).toBeCloseTo(150 / 255, 2);
  expect(block.solid).toBe(.5);
  expect(block.depthLog2).toBeCloseTo(3, 2);
});
