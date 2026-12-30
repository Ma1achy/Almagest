import { able, drawNative } from '../../../helpers/native';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { HISTORY_PIXEL_BYTES, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';

const SIDE = 8, WORDS = 12, TRACED = 2, HISTORY = 4;

const history = () => new Float32Array(SIDE * SIDE * HISTORY_PIXEL_BYTES / 4);

it('fills the empty sky of the last picture with matter that has come all round it, and keeps a star among empty sky', () => {
  const run = (now: number, before: number, light: number, was: number) => {
    const floats = new Float32Array(SIDE * SIDE * WORDS), words = new Uint32Array(floats.buffer), out = new Float32Array(floats.length);
    for (let i = 0; i < SIDE * SIDE; i++) {
      const traced = i % 4 === 0 && Math.floor(i / SIDE) % 4 === 0, value = traced ? light : was;
      floats.set([value, value, value, traced ? now : before, 1, 1, 1], WORDS * i);
      words[WORDS * i + 11] = traced ? TRACED | HISTORY : HISTORY;
    }
    new WgslExec(new WgslParser().parse(resolveCode())).dispatchWorkgroups('resolvePicture', [1, 1, 1], {
      0: { 0: { uniform: resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE) }, 1: floats, 2: new Float32Array(20), 3: history(), 4: out },
    });
    return out[WORDS * (2 * SIDE + 2)]!;
  };
  expect(run(1e20, 1e38, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e20, 1e25, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e25, 1e20, 0, 7)).toBe(7);
  expect(run(1e38, 1e20, 0, 7)).toBe(7);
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
    const out = drawNative(resolveCode(), [uniform, sparse, new Float32Array(20), history(), new Float32Array(sparse.length)], [SIDE, SIDE], 2);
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
