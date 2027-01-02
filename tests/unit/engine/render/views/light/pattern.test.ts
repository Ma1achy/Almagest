import { expect, it } from 'vitest';
import { mulberry32 } from '../../../../../../src/core/random/mulberry';
import { findPatterns } from '../../../../../../src/engine/render/views/light/pattern.dev.mjs';

const W = 256, H = 192;
const picture = (of: (x: number, y: number) => number) => ({ widthPx: W, heightPx: H, values: Float32Array.from({ length: W * H }, (_, n) => of(n % W, Math.floor(n / W))) });
const grain = () => { const next = mulberry32(7); return () => (next() + next() + next() - 1.5) * 4; };
const sky = (x: number, y: number) => 190 + 20 * Math.sin(x / 90) - 25 * y / H;
// source: the meadow's sky of 31 Dec 2026, seven of sixteen pixels some thirty levels darker, in rows of the sweep
const LATTICE = ['.111', '1112', '....', '....'];
const lattice = (x: number, y: number) => ({ '.': 0, 1: -30, 2: -12 })[LATTICE[y % 4]![x % 4]!]!;

it('says nothing of a smooth sky, of grain, of hills, of stars or of a hard skyline', () => {
  const noise = grain();
  expect(findPatterns(picture(sky))).toEqual([]);
  expect(findPatterns(picture((x, y) => sky(x, y) + noise()))).toEqual([]);
  expect(findPatterns(picture((x, y) => 90 + 40 * Math.sin(x / 11.3 + y / 23) + 20 * Math.sin(y / 4.7) + noise()))).toEqual([]);
  expect(findPatterns(picture((x, y) => (x * 7919 + y * 104729) % 997 < 4 ? 250 : 3))).toEqual([]);
  expect(findPatterns(picture((x, y) => y > 90 + 12 * Math.sin(x / 17) ? 60 + noise() : sky(x, y)))).toEqual([]);
});

it('names the period, the strength and the place of the lattice of old and new sweeps in a sky', () => {
  const noise = grain(), found = findPatterns(picture((x, y) => sky(x, y) + noise() + (x >= 64 && x < 192 && y < 128 ? lattice(x, y) : 0)));
  expect(found.map(({ x, y }) => x + ' ' + y).sort()).toEqual(['128 0', '128 64', '64 0', '64 64']);
  for (const { periodPx, strength, likeness } of found) {
    expect(periodPx).toBe(4);
    // the spread of the sixteen steps of the lattice
    expect(strength).toBeGreaterThan(11);
    expect(strength).toBeLessThan(15);
    expect(likeness).toBeGreaterThan(.8);
  }
});

it.each([2, 8, 16])('finds a repeat by %d pixels of two levels under grain', periodPx => {
  const noise = grain(), found = findPatterns(picture((x, y) => sky(x, y) + noise() / 2 + (x % periodPx < periodPx / 2 ? 2 : -2)));
  expect(found.length).toBeGreaterThan(1);
  for (const pattern of found) expect(pattern.periodPx).toBe(periodPx);
});

it('tells single dots every eight pixels from the stars among them', () => {
  const noise = grain(), stars = mulberry32(3), field = picture((x, y) => 4 + noise() / 8 + (x % 8 === 4 && y % 8 === 4 ? 9 : 0) + (stars() < .02 ? 200 * stars() : 0)), found = findPatterns(field);
  expect(found.length).toBeGreaterThan(8);
  for (const { periodPx, most } of found) { expect(periodPx).toBe(8); expect(most).toBeGreaterThan(7); }
});

it('says nothing of a crowd of stars', () => {
  const next = mulberry32(5);
  expect(findPatterns(picture(() => next() < .15 ? 250 * next() : 3 * next()))).toEqual([]);
});
