import { expect, it } from 'vitest';
import { nodeAt } from '../../../../../src/core/math/geometry/cube';
import { record } from '../../../../../src/core/tape/record.dev';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { globe } from '../../../../../src/makers/land/planet-sites/living/globe';
import { Causes } from '../../../../../src/makers/land/planet-sites/living/ground/causes';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

it('prepares only the requested plant fields and gives the full tile values across block edges', () => {
  const radiusM = 6.2e6, planet = { ...WORLDS.wet, seed: 11, rivers: false };
  const living = { planet, radiusM, globe: globe(planet, radiusM) };
  let made = 0;
  const causes = new Causes(living, () => { made++; });
  const face = 1;
  const point = (x: number, y: number) => causes.onFace(face, nodeAt(causes.level, x), nodeAt(causes.level, y));
  const [x, y] = point(864745 * 2 + 1.5, 757985 * 2 + 1.5);
  atOnce(causes.ready(face, x, y, x + 1, y + 1));
  expect(made).toBeLessThanOrEqual(81);
  const sample = (field: Causes) => [0, 1, 7, 8, 9, 14, 15, 16].flatMap(a => [0, 5, 8, 15].map(b => {
    const [px, py] = point(864745 * 2 + a + 0.25, 757985 * 2 + b + 0.75);
    return field.at(face, px, py);
  }));
  expect(sample(causes)).toEqual(record(() => sample(new Causes(living, () => {}))).made);
}, 30_000);

it('shares exact habitat between overlapping stand requests and reapplies each recipe', () => {
  const radiusM = 6.2e6, planet = { ...WORLDS.wet, seed: 11, rivers: false };
  const causes = new Causes({ planet, radiusM, globe: globe(planet, radiusM) }, () => {});
  const [x, y] = causes.onFace(1, -0.3, 0.17);
  const first = causes.forWood(1, x, y);
  const otherFace = causes.forWood(3, x, y);
  expect(otherFace).not.toBe(first);
  expect(causes.forWood(1, x, y, () => false)).toBeNull();
  expect(causes.forWood(1, x, y, (warmth, water, years) =>
    warmth === first.warmth && water === first.water && years === first.years)).toBe(first);
  expect(causes.forWood(3, x, y)).toBe(otherFace);
}, 30_000);
