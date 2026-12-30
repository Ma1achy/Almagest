import { able, drawNative } from '../../../helpers/native';
import { expect, it } from 'vitest';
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
      words[WORDS * i + 11] = traced ? TRACED | HISTORY : HISTORY;
    }
    new WgslExec(new WgslParser().parse(resolveCode())).dispatchWorkgroups('resolvePicture', [1, 1, 1], {
      0: { 0: { uniform: resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE) }, 1: floats, 2: new Float32Array(20), 3: history(), 4: out, 5: new Uint32Array(1) },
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
    flags[WORDS * i + 11] = beforeM ? HISTORY : 0;
  }
  const star = SIDE * SIDE - 1;
  if (beforeM) sparse.set([7, 7, 7, 1e15], WORDS * star);
  for (let phase = 0; phase < 16; phase++) {
    for (let i = 0; i < SIDE * SIDE; i++) {
      if ((i % 4) + 4 * (Math.floor(i / SIDE) % 4) !== phase) continue;
      sparse.set([5, 3, 2, 1e20, 0.5, 0.6, 0.7], WORDS * i);
      flags[WORDS * i + 11] = TRACED | HISTORY;
    }
    const out = drawNative(resolveCode(), [uniform, sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(1)], [SIDE, SIDE], 2, 4);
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

it.runIf(able)('counts the traced rays that left cloud out', () => {
  const sparse = new Float32Array(SIDE * SIDE * WORDS), flags = new Uint32Array(sparse.buffer), LEFT = 128;
  for (let i = 0; i < SIDE * SIDE; i++) flags[WORDS * i + 11] = HISTORY | (i % 2 ? TRACED : 0) | (i < 20 ? LEFT : 0);
  const left = drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE, 1), sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(2)], [SIDE, SIDE], 2, 5);
  expect([...new Uint32Array(left.buffer)]).toEqual([0, 10]);
});
