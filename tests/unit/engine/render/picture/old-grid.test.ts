import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { HISTORY_PIXEL_BYTES, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';

const SIDE = 17, WORDS = 12, KEPT = HISTORY_PIXEL_BYTES / 4, TRACED = 2, VALID = 4, FILLED = 128, STRIDE = 4;
const PLAIN = resolveCode(), BEFORE = PLAIN.replace(' && !outdated', '');
const onLattice = (i: number, phase = 0) => i % SIDE % STRIDE === phase % STRIDE && Math.floor(i / SIDE) % STRIDE === Math.floor(phase / STRIDE);
const detail = (i: number) => 1 + .05 * Math.sin(2.1 * i);
type Stood = (i: number) => readonly [light: number, flags: number];

// What stood in each pixel, with the first rays of a round laid on it: as renewPicture hands on the light and composeTile a ray
function round(stood: Stood, ray: (i: number) => number, phase = 0, code = PLAIN) {
  const floats = new Float32Array(SIDE * SIDE * WORDS), words = new Uint32Array(floats.buffer);
  for (let i = 0; i < SIDE * SIDE; i++) {
    const [before, flags] = stood(i), met = onLattice(i, phase), light = met ? ray(i) : before, real = (flags & (VALID | FILLED)) === VALID;
    floats.set([light, light, light, 1e38, 1, 1, 1], WORDS * i);
    words[WORDS * i + 7] = 1;
    words[WORDS * i + 11] = met ? TRACED | VALID | (real ? Math.round(Math.log2(light / before) * 2048 + 32768) << 16 : 0) : flags & (VALID | FILLED);
  }
  const kept = new Float32Array(SIDE * SIDE * KEPT), shown = new Float32Array(floats.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('resolvePicture', [3, 3, 1], {
    0: { 0: { uniform: resolveUniformWords(SIDE, SIDE, STRIDE, false, 0, SIDE) }, 1: floats, 2: new Float32Array(20), 3: kept, 4: shown, 5: new Uint32Array(16), 6: new Uint32Array(SIDE * SIDE) },
  });
  const marks = new Uint32Array(kept.buffer);
  return { shown: Array.from({ length: SIDE * SIDE }, (_, i) => shown[WORDS * i]!), next: (i: number) => [kept[KEPT * i]!, marks[KEPT * i + KEPT - 1]! & 0xffff] as const };
}

const farthest = (shown: readonly number[], light: number) => Math.max(...shown.map(x => Math.abs(x / light - 1)));

it('shows no grid of old light when a round begins anew before the pixels between its first rays have had theirs', () => {
  const again = (code: string) => { const first = round(i => [detail(i), VALID], () => 4, 0, code), second = round(first.next, () => 4, 0, code); return [first, second, round(second.next, () => 4, 0, code)].map(({ shown }) => farthest(shown, 4)); };
  for (const off of again(PLAIN)) expect(off).toBeLessThan(.08);
  expect(Math.max(...again(BEFORE)), 'the grid of before').toBeGreaterThan(.5);
}, 60_000);

it('keeps the fine light that stood there while the rays meet the same again', () => {
  let now = round(i => [onLattice(i) ? 1 : detail(i), VALID], () => 1);
  for (let again = 0; again < 3; again++) {
    now.shown.forEach((light, i) => { if (!onLattice(i)) expect(light, `pixel ${i}, round ${again}`).toBeCloseTo(detail(i), 4); });
    now = round(now.next, () => 1);
  }
}, 60_000);

it.each([['the same pixels are asked', false], ['the next ones are asked', true]])('has a lamp that flickers no noisier than before when %s in each picture', (_, moves) => {
  // source: OURS, a ray off by up to a tenth, the same in both runs
  const noise = (i: number, n: number) => 1 + .1 * Math.sin(12.9898 * i + 78.233 * n), flicker = [1, 1.5, .8, 1.9, 1.1];
  const error = (code: string) => {
    let stood: Stood = () => [1, VALID], sum = 0;
    for (const [n, light] of flicker.entries()) {
      const { shown, next } = round(stood, i => light * noise(i, n), moves ? 7 * n % (STRIDE * STRIDE) : 0, code);
      if (n > 1) sum += shown.reduce((all, x) => all + (x / light - 1) ** 2, 0) / shown.length;
      stood = next;
    }
    return Math.sqrt(sum / (flicker.length - 2));
  };
  const now = error(PLAIN), before = error(BEFORE);
  expect(now).toBeLessThanOrEqual(1.02 * before);
}, 120_000);
