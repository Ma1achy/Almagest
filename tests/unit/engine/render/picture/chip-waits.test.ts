import { expect, it } from 'vitest';
import { chipWaits, lightPictureStatus } from '../../../../../src/engine/render/picture/verb';

const clocks = { lightRaysSent: 1, lightRayMs: 1 };
const kind = (numbers: Record<string, number>) => { const answer = chipWaits({ ...clocks, ...numbers }); return answer.ok ? 'fine' : answer.error.kind; };

// source: MEASURED, bone-orbit at f0dee86f8 on 31 December 2026: 1.1 s of rays in the 116.8 s until every pixel had one
it('refuses a standing picture whose chip waits while pixels lack their first ray', () => {
  expect(kind({ lightEveryPixelMs: 116_844, lightEveryPixelRayMs: 1106, lightStoodMs: 150_000, lightStoodRayMs: 3303 })).toBe('chip-idle');
  expect(kind({ lightStoodMs: 40_000, lightStoodRayMs: 400 })).toBe('chip-idle');
  expect(lightPictureStatus({ args: ['waits'], live: { numbers: () => ({ ...clocks, lightStoodMs: 40_000, lightStoodRayMs: 400 }) } }).ok).toBe(false);
});

it('lets a busy chip, a picture long whole and an eye that has just come to stand pass, and judges none without clocks', () => {
  expect(kind({ lightEveryPixelMs: 8000, lightEveryPixelRayMs: 5000, lightStoodMs: 150_000, lightStoodRayMs: 9000 })).toBe('fine');
  expect(kind({ lightEveryPixelMs: 900, lightEveryPixelRayMs: 100 })).toBe('fine');
  expect(kind({ lightStoodMs: 2000, lightStoodRayMs: 10 })).toBe('fine');
  expect(kind({ lightStoodMs: 40_000, lightRayMs: 0 })).toBe('part-not-in-yet');
});

it('names our own part beside the passed time and refuses on the passed time alone', () => {
  const answer = chipWaits({ ...clocks, lightStoodMs: 40_000, lightStoodRayMs: 8000, lightStoodFrames: 500, lightStoodFreeMs: 10_000 });
  expect(answer.ok ? 'fine' : answer.error.kind).toBe('chip-idle');
  expect(!answer.ok && 'say' in answer.error ? answer.error.say : '').toMatch(/Our own part: 8(\.0)? s of rays in 500 frames, which take 10(\.0)? s/);
});
