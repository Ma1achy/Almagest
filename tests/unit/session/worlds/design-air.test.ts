import { expect, it } from 'vitest';
import { sub, unit } from '../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../src/core/result';
import { overDesign } from '../../../../src/makers/shared/light/sources/design';
import { designNamed } from '../../../../src/session/worlds/design';
import { designAir } from '../../../../src/session/worlds/design/air';
import { placeKey } from '../../../../src/universe/address/place-key';
import { steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const take = async (face: string) => face === 'light' ? succeeded({ of: async () => succeeded({ overDesign }) }) : failed({ kind: 'not-in-yet', face, asker: 'the test' });
const airOf = (name: string, body: string) => {
  const design = designNamed(name)!;
  return designAir({ address: placeKey({ galaxy: name, star: design.scene.of!, body }), moment: steps(0) }, design, body, take as never);
};

it('puts the air of a named scene over its ground, with blue sky under its own sun', async () => {
  const field = valueOf(await airOf('kind-spring-air', 'world')), { scene: { spheres } } = designNamed('kind-spring-air')!;
  const world = spheres.find(({ id }) => id === 'world')!, sun = spheres.find(({ albedo, temperatureK }) => albedo === undefined && temperatureK > 0)!;
  const column = valueOf(field.at({ direction: unit(sub(sun.position, world.position)), cellM: 250 }));
  expect(column).toMatchObject({ pressurePa: world.air!.pressurePa, temperatureK: world.air!.temperatureK, radiusM: world.radiusM });
  const { surface: { directWm2Um, skyWm2Um }, bandsUm, lamps } = valueOf(column.open());
  const blue = bandsUm.indexOf(Math.min(...bandsUm)), red = bandsUm.indexOf(Math.max(...bandsUm)), share = (i: number) => skyWm2Um[i]! / directWm2Um[i]!;
  expect(lamps[0]!.eastNorthUp[2]).toBeCloseTo(1, 6);
  expect(share(blue)).toBeGreaterThan(2 * share(red));
  expect(share(blue)).toBeGreaterThan(0.05);
  expect(share(blue)).toBeLessThan(1);
}, 60_000);

it('gives the giant behind Europa an air, and the airless moon none', async () => {
  const design = designNamed('kind-w-europa-ridges')!, giant = design.scene.spheres.find(({ id }) => id === 'behind')!, world = design.scene.spheres.find(({ id }) => id === 'world')!;
  const column = valueOf(valueOf(await airOf('kind-w-europa-ridges', 'behind')).at({ direction: unit(sub(world.position, giant.position)), cellM: 1e6 }));
  expect(column.radiusM).toBe(giant.radiusM);
  expect(column.topM).toBeGreaterThan(1e5);
  expect(await airOf('kind-w-europa-ridges', 'world')).toMatchObject({ ok: false, error: { kind: 'nothing-there', what: 'a world for air' } });
}, 60_000);

it.each(['mars-globe', 'kind-w-titan-ground'])('gives %s, a dry world, the air its scene names', async name => {
  const world = designNamed(name)!.scene.spheres.find(({ id }) => id === 'world')!;
  const column = valueOf(valueOf(await airOf(name, 'world')).at({ direction: [0, 0, 1], cellM: 1e4 }));
  expect(column).toMatchObject({ pressurePa: world.air!.pressurePa, radiusM: world.radiusM });
  expect(column.hazeOpticalDepth).toBeGreaterThan(0);
  expect(valueOf(column.open()).lamps.length).toBeGreaterThan(0);
}, 60_000);
