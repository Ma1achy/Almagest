import { expect, it } from 'vitest';
import { mulberry32 } from '../../../../../../../src/core/random/mulberry';
import { findHoles } from '../../../../../../../src/engine/render/views/light/saved/holes.dev.mjs';
import { findBands, findSteps } from '../../../../../../../src/engine/render/views/light/saved/steps.dev.mjs';

const W = 320, H = 240;
const picture = (of: (x: number, y: number) => number) => ({ widthPx: W, heightPx: H, values: Float32Array.from({ length: W * H }, (_, n) => Math.round(of(n % W, Math.floor(n / W)))) });
const ball = (x: number, y: number) => Math.hypot(x - 160, y - 120) < 105 ? 190 - .5 * x : 0;
const grain = () => { const next = mulberry32(7); return () => (next() + next() + next() - 1.5) * 2; };

it('names a three-cornered hole in a ball and a large one of any form, and no round crater, long shadow or night side', () => {
  const corner = (x: number, y: number) => x > 120 && y < 110 && y > 70 && x - 120 < (y - 70) * 1.2;
  expect(findHoles(picture((x, y) => corner(x, y) ? 0 : ball(x, y)))).toMatchObject([{ x: 121, sides: expect.any(Number) }]);
  expect(findHoles(picture((x, y) => Math.hypot(x - 150, y - 130) < 24 + 4 * Math.sin(5 * Math.atan2(y - 130, x - 150)) ? 0 : ball(x, y)))).toHaveLength(1);
  expect(findHoles(picture((x, y) => Math.hypot(x - 150, y - 100) < 9 ? 0 : ball(x, y)))).toEqual([]);
  expect(findHoles(picture((x, y) => x > 110 && x < 180 && Math.abs(y - 100 - (x - 110) / 5) < 4 ? 0 : ball(x, y)))).toEqual([]);
  expect(findHoles(picture((x, y) => x > 170 ? 0 : ball(x, y)))).toEqual([]);
});

it('asks with a lower bound about black beside a hole that it found, and not about the same black alone', () => {
  // the lower half of the ball lies in the night, and a large piece stands on its edge
  const night = (x: number, y: number) => y > 150 ? Math.min(6, ball(x, y)) : ball(x, y), onEdge = (x: number, y: number) => x > 140 && x < 200 && y > 125 && y < 175, alone = picture((x, y) => onEdge(x, y) ? 0 : night(x, y));
  expect(findHoles(alone)).toEqual([]);
  expect(findHoles(picture((x, y) => onEdge(x, y) || x > 120 && y < 90 && y > 55 && x - 120 < y - 55 ? 0 : night(x, y)))).toHaveLength(2);
});

it('names flat bands of more than one level, and no smooth slope of eight bits and no grain', () => {
  const noise = grain(), slope = (x: number, y: number) => 60 + x / 4 + y / 9;
  expect(findBands(picture((x, y) => 4 * Math.floor(slope(x, y) / 4))).length).toBeGreaterThan(8);
  expect(findBands(picture(slope))).toEqual([]);
  expect(findBands(picture((x, y) => slope(x, y) + noise()))).toEqual([]);
});

it('names a straight step between two smooth lands with its length, and no curved shore, skyline or rough ground', () => {
  const land = (x: number, y: number) => 120 + x / 20 - y / 30, rough = mulberry32(3);
  const [step] = findSteps(picture((x, y) => land(x, y) + (y > 100 + x / 10 && x > 60 && x < 260 ? 9 : 0)));
  expect(step!.longPx).toBeGreaterThan(150);
  expect(step!.levels).toBeCloseTo(9, 0);
  expect(findSteps(picture((x, y) => land(x, y) + (Math.hypot(x - 160, y - 120) < 45 ? 20 : 0)))).toEqual([]);
  expect(findSteps(picture((x, y) => y < 90 ? 230 : land(x, y)))).toEqual([]);
  expect(findSteps(picture((x, y) => land(x, y) + 30 * rough()))).toEqual([]);
});
