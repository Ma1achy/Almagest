import { expect, it } from 'vitest';
import { ORIGINS, SEEN_WORDS, watchCode } from '../../../../../../src/engine/render/views/light/watch.gpu';
import { able, drawNative } from '../../../../helpers/native';
import { validateWgsl } from '../../../../helpers/native/validate';

const W = 4, H = 1, TRACED = 2, LAID = 128;
it.runIf(able)('keeps the turn in which each ray last went, and tells whose light a pixel shows', () => {
  validateWgsl('light-watch', watchCode);
  const rays = new Uint32Array(12 * W), light = new Float32Array(rays.buffer), history = new Uint32Array(8 * W), finished = new Float32Array(12 * W), flags = new Uint32Array(finished.buffer);
  let seen: Float32Array = new Float32Array(SEEN_WORDS * W);
  const turn = (n: number) => { seen = drawNative(watchCode, [rays, history, finished, Uint32Array.of(n, W, H, Number(n === 0)), seen], [W, H], 1); return new Uint32Array(seen.buffer); };
  const ray = (p: number, value: number) => { light[12 * p] = value; rays[12 * p + 7] = 1; rays[12 * p + 11] = TRACED; finished[12 * p] = value; };
  ray(0, 1); ray(1, 1);
  turn(0);
  ray(1, 2);
  history[8 * 2 + 7] = LAID; finished[12 * 2] = 1.5;
  flags[12 * 0 + 11] = LAID;
  turn(1);
  const told = turn(2), of = (p: number) => ({ turn: told[SEEN_WORDS * p + 1], origin: ORIGINS[told[SEEN_WORDS * p + 2]!] });
  expect(of(0)).toEqual({ turn: 0, origin: 'its own ray, smoothed with those beside it' });
  expect(of(1)).toEqual({ turn: 1, origin: 'its own ray' });
  expect(of(2)).toEqual({ turn: 0, origin: 'laid between rays' });
  expect(of(3)).toEqual({ turn: 0, origin: 'not reached yet' });
  expect(new Float32Array(told.buffer)[SEEN_WORDS + 3], 'the light that stood before the last ray').toBe(1);
});
