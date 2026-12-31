import { able, drawNative } from '../../../helpers/native';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { HISTORY_PIXEL_BYTES, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';

const SIDE = 8, WORDS = 12, TRACED = 2, HISTORY = 4;

const history = () => new Float32Array(SIDE * SIDE * HISTORY_PIXEL_BYTES / 4);

it('fills the empty sky of the last picture with matter that has come all round it, and keeps a star among empty sky', () => {
  const run = (now: number, before: number, light: number, was: number, star = light) => {
    const floats = new Float32Array(SIDE * SIDE * WORDS), words = new Uint32Array(floats.buffer), out = new Float32Array(floats.length);
    for (let i = 0; i < SIDE * SIDE; i++) {
      const traced = i % 4 === 0 && Math.floor(i / SIDE) % 4 === 0, value = traced ? i ? light : star : was;
      floats.set([value, value, value, traced ? now : before, 1, 1, 1], WORDS * i);
      words[WORDS * i + 11] = traced ? TRACED | HISTORY : HISTORY | 256;
    }
    new WgslExec(new WgslParser().parse(resolveCode())).dispatchWorkgroups('resolvePicture', [1, 1, 1], {
      0: { 0: { uniform: resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE) }, 1: floats, 2: new Float32Array(20), 3: history(), 4: out, 5: new Uint32Array(3), 6: new Uint32Array(SIDE * SIDE) },
    });
    return out[WORDS * (2 * SIDE + 2)]!;
  };
  expect(run(1e20, 1e38, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e20, 1e25, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e20, 1e19, 5, 0.01)).toBeCloseTo(5, 4);
  expect(run(1e20, 1e19, 5, 7)).toBe(7);
  expect(run(1e25, 1e20, 0, 7)).toBe(7);
  expect(run(1e38, 1e20, 0, 7)).toBe(7);
  expect(run(1e38, 1e38, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e38, 1e38, 0, 7)).toBe(7);
  expect(run(1e38, 1e38, 1e-3, 0, 1e4), 'a star lights its own pixel alone').toBeLessThan(2e-3);
});

it.runIf(able).each([0, 1e25])('fills every skipped pixel throughout a sweep over depth %s m', beforeM => {
  const sparse = new Float32Array(SIDE * SIDE * WORDS), flags = new Uint32Array(sparse.buffer);
  const uniform = resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE);
  for (let i = 0; i < SIDE * SIDE; i++) {
    sparse[WORDS * i + 3] = beforeM || 1e38;
    flags[WORDS * i + 11] = beforeM ? HISTORY | 256 : 0;
  }
  const star = SIDE * SIDE - 1;
  if (beforeM) sparse.set([7, 7, 7, 1e15], WORDS * star);
  for (let phase = 0; phase < 16; phase++) {
    for (let i = 0; i < SIDE * SIDE; i++) {
      if ((i % 4) + 4 * (Math.floor(i / SIDE) % 4) !== phase) continue;
      sparse.set([5, 3, 2, 1e20, 0.5, 0.6, 0.7], WORDS * i);
      flags[WORDS * i + 11] = TRACED | HISTORY;
    }
    const out = drawNative(resolveCode(), [uniform, sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(3), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 4);
    for (let i = 0; i < SIDE * SIDE; i++) {
      if (beforeM && i === star && phase < 15) {
        expect(out[WORDS * i]).toBe(7);
        continue;
      }
      expect(out[WORDS * i], `phase ${phase}, pixel ${i}`).toBeCloseTo(5, 4);
      expect(out[WORDS * i + 4]).toBeCloseTo(0.5, 5);
    }
  }
});

it.runIf(able)('counts the traced rays that left cloud out took all their steps or had no room for a light', () => {
  const sparse = new Float32Array(SIDE * SIDE * WORDS), flags = new Uint32Array(sparse.buffer), LEFT = 128, CUT = 256, FULL = 512;
  for (let i = 0; i < SIDE * SIDE; i++) flags[WORDS * i + 11] = HISTORY | (i % 2 ? TRACED : 0) | (i < 20 ? LEFT : 0) | (i >= 60 ? CUT : 0) | (i === 33 ? FULL : 0);
  const left = drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE, 0), sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(3), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 5);
  expect([...new Uint32Array(left.buffer)]).toEqual([10, 2, 1]);
});

// the light of the rays, how much of it is their pixels' own, what was shown before, whether new matter stands there, and what an untraced pixel shows
it.runIf(able).each([
  [5, 0, undefined, true, 5], [5, .4, undefined, true, 3], [5, .4, 0, true, 3], [5, 0, 0, false, 5], [.01, 0, 5, true, .01], [.01, 0, 5, false, 5], [5, 1, .01, true, .01],
])('shows the light of the rays round an untraced pixel or what stood there, never a hole: %d of which %d their own, after %d, new %s', (now, own, before, fresh, shown) => {
  const sparse = new Float32Array(SIDE * SIDE * WORDS), words = new Uint32Array(sparse.buffer), AGE = 256, traced = (i: number) => !(i % SIDE % 4) && !(Math.floor(i / SIDE) % 4);
  for (let i = 0; i < SIDE * SIDE; i++) {
    const light = traced(i) ? now : before ?? 0;
    sparse.set([light, light, light, 1e25, 1, 1, 1], WORDS * i);
    words[WORDS * i + 7] = 9 | Math.round(255 * own) << 24;
    words[WORDS * i + 11] = (before === undefined ? 0 : HISTORY) | (traced(i) ? TRACED : fresh ? 0 : AGE);
  }
  const out = drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE), sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(2), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 4);
  for (let i = 0; i < SIDE * SIDE; i++) {
    expect(out[WORDS * i]! / (traced(i) ? now : shown)).toBeCloseTo(1, 1.7);
    expect(new Uint32Array(out.buffer)[WORDS * i + 7]).toBe(9);
  }
});

const WIDE = 192, HIGH = 128;
const shapes: Readonly<Record<string, (x: number, y: number) => number>> = {
  'a ramp': (x, y) => 1 + .02 * x + .01 * y,
  'a soft disc': (x, y) => .02 + 3 * Math.exp(-((x - 90) ** 2 + (y - 60) ** 2) / (2 * 22 ** 2)),
  'a soft disc on black': (x, y) => 3 * Math.exp(-((x - 90) ** 2 + (y - 60) ** 2) / (2 * 26 ** 2)),
};
const steepest = (light: (x: number, y: number) => number) => {
  let most = 0;
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) for (const [u, v] of [[x + 1, y], [x, y + 1]] as const) if (u < WIDE && v < HIGH) most = Math.max(most, Math.abs(light(u, v) - light(x, y)));
  return most;
};
describe.runIf(able).each(Object.entries(shapes))('between its rays the picture of %s', (_, light) => {
  const shown = (traced: (x: number, y: number) => boolean) => {
    const sparse = new Float32Array(WIDE * HIGH * WORDS), words = new Uint32Array(sparse.buffer);
    for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) {
      const at = WORDS * (y * WIDE + x), l = traced(x, y) ? light(x, y) : 0;
      sparse.set([l, l, l, traced(x, y) && l > .1 ? 1e20 : 1e38, 1, 1, 1], at);
      words[at + 11] = traced(x, y) ? TRACED | HISTORY : 0;
    }
    const out = drawNative(resolveCode(), [resolveUniformWords(WIDE, HIGH, 16, false, 0, HIGH), sparse, new Float32Array(20), new Float32Array(WIDE * HIGH * HISTORY_PIXEL_BYTES / 4), new Float32Array(sparse.length), new Uint32Array(3), new Uint32Array(WIDE * HIGH)], [WIDE, HIGH], 2, 4);
    return (x: number, y: number) => out[WORDS * (y * WIDE + x)]!;
  };
  const on = (step: number) => (x: number, y: number) => x % step === (step > 4 ? 4 : 0) && y % step === (step > 4 ? 4 : 0);

  it.each([16, 8, 4, 2])('has no block at step %d', step => {
    const picture = shown(on(step));
    expect(steepest(picture)).toBeLessThanOrEqual(2 * steepest(light));
    let away = 0;
    for (let y = 8; y < HIGH - 8; y++) for (let x = 8; x < WIDE - 8; x++) away = Math.max(away, Math.abs(picture(x, y) - light(x, y)));
    expect(away).toBeLessThan(.13 * light(90, 60));
  });

  it('has no seam where one part has come further than another', () => {
    for (const [coarse, fine] of [[16, 8], [8, 4], [4, 2], [4, 1]] as const)
      expect(steepest(shown((x, y) => on(coarse)(x, y) || x < 96 && (fine === 1 || on(fine)(x, y)))), `${coarse} beside ${fine}`).toBeLessThanOrEqual(3.1 * steepest(light));
  });
});
