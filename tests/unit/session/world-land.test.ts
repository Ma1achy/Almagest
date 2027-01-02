import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import type { WorldLand } from '../../../src/makers/land/planet-sites/living/gives';
import { landDate } from '../../../src/makers/land/planet-sites/living/land-date';
import { placed, systemFrame } from '../../../src/session/star-systems/scene';
import { DatedLands } from '../../../src/session/star-systems/lands';
import type { Answer, PlaceAsked } from '../../../src/universe/address/faces';
import { makeSystem } from '../../../src/universe/systems/make';
import { steps, YEAR_S } from '../../../src/universe/time/clock';
import { sceneFrame } from '../../../src/universe/time/scene-frames';

const system = makeSystem({ seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1 }), sea = system.bodies.find(body => body.make === 'sea')!;
const star = '10/273/448/247/0>8/12/3/0/17', frame = systemFrame(system, sceneFrame(1), [0, 0, 0], star);
const recipe = { land: { seed: 7, gravity: 9, oldestGyr: 1 }, radiusM: sea.radius } as unknown as NonNullable<WorldLand['recipe']>;

it('asks for the land of a chosen body once, shows none until it comes, and keeps it while the clock runs', async () => {
  let give: (answer: Answer<WorldLand>) => void = () => {};
  const read = vi.fn((_: PlaceAsked) => new Promise<Answer<WorldLand>>(done => { give = done; })), settled = vi.fn();
  const lands = new DatedLands(read, settled);
  const scene = (seconds: number) => placed(system, frame, steps(seconds), null, undefined, undefined,
    { focalPx: 1e-9, before: [], all: true, dated: true, lands: lands.in(star, steps(seconds)), wanted: sea.id }).spheres.find(({ id }) => id === sea.id)!;
  expect(scene(0).land).toBeUndefined();
  expect(scene(0).planet).toBeUndefined();
  give(succeeded({ recipe, meanRadiusM: sea.radius }));
  await vi.waitFor(() => { expect(settled).toHaveBeenCalledOnce(); });
  expect(scene(0).land).toBe(recipe.land);
  expect(scene(3 * YEAR_S).land).toBe(recipe.land);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith({ address: `${star}>${sea.id}`, moment: 0n });
  expect(landDate(steps(1500 * YEAR_S))).toBe(steps(1000 * YEAR_S));
});

it('leaves a body without land when its land cannot be made', async () => {
  const lands = new DatedLands(async () => failed({ kind: 'part-not-in-yet', what: 'a past' }), () => {});
  const at = lands.in(star, 0n)!;
  at(sea.id);
  await Promise.resolve();
  await vi.waitFor(() => { expect(at(sea.id)).toBeUndefined(); });
});
