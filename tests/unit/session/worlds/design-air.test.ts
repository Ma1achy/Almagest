import { expect, it } from 'vitest';
import { sub, unit } from '../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../src/core/result';
import { overDesign } from '../../../../src/makers/shared/light/sources/design';
import { designNamed } from '../../../../src/session/worlds/design';
import { builtDesignNames } from '../../../../src/session/worlds/design/built';
import { designAir } from '../../../../src/session/worlds/design/air';
import { placeKey } from '../../../../src/universe/address/place-key';
import { steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const take = async (face: string) => face === 'light' ? succeeded({ of: async () => succeeded({ overDesign }) }) : failed({ kind: 'not-in-yet', face, asker: 'the test' });
const airOf = (name: string, body: string) => {
  const design = designNamed(name)!;
  return designAir({ address: placeKey({ galaxy: name, star: design.scene.of!, body }), moment: steps(0) }, design, body, take as never);
};

it.each(['kind-spring-air', 'kind-tepui', 'rock-granite'])('puts the air of %s over its ground, with blue sky under its own sun', async name => {
  const field = valueOf(await airOf(name, 'world')), { scene: { spheres } } = designNamed(name)!;
  const world = spheres.find(({ id }) => id === 'world')!, sun = spheres.find(({ albedo, temperatureK }) => albedo === undefined && temperatureK > 0)!;
  const column = valueOf(field.at({ direction: unit(sub(sun.position, world.position)), cellM: 250 }));
  expect(column).toMatchObject({ pressurePa: world.air!.pressurePa, temperatureK: world.air!.temperatureK, radiusM: world.radiusM });
  const { surface: { directWm2Um, skyWm2Um }, bandsUm, lamps } = valueOf(column.open());
  const blue = bandsUm.indexOf(Math.min(...bandsUm)), red = bandsUm.indexOf(Math.max(...bandsUm)), share = (i: number) => skyWm2Um[i]! / directWm2Um[i]!;
  expect(lamps[0]!.eastNorthUp[2]).toBeCloseTo(1, 6);
  expect(share(blue)).toBeGreaterThan(2 * share(red));
  expect(share(blue)).toBeGreaterThan(0.05);
  expect(share(blue)).toBeLessThan(1);
  // source: cloud/land-kinds planet-surfaces/air.ts, haze per metre at the ground times its depth
  expect(world.air!.dust.depth).toBeCloseTo(name === 'kind-tepui' ? .0182 : .0078, 4);
}, 60_000);

it('gives the giant behind Europa an air, and the airless moon none', async () => {
  const design = designNamed('kind-w-europa-ridges')!, giant = design.scene.spheres.find(({ id }) => id === 'behind')!, world = design.scene.spheres.find(({ id }) => id === 'world')!;
  const column = valueOf(valueOf(await airOf('kind-w-europa-ridges', 'behind')).at({ direction: unit(sub(world.position, giant.position)), cellM: 1e6 }));
  expect(column.radiusM).toBe(giant.radiusM);
  expect(column.topM).toBeGreaterThan(1e5);
  expect(await airOf('kind-w-europa-ridges', 'world')).toMatchObject({ ok: false, error: { kind: 'nothing-there', what: 'a world for air' } });
}, 60_000);

it('puts an air round every design whose steam or smoke is marched with it', () => {
  const smoking = builtDesignNames.map(name => ({ name, design: designNamed(name)! })).filter(({ design }) => design.scene.spheres.some(({ smoke }) => smoke));
  expect(smoking.map(({ name }) => name)).toContain('made-launch-dawn');
  for (const { name, design } of smoking) for (const sphere of design.scene.spheres.filter(({ smoke }) => smoke)) expect(sphere.air, name).toBeDefined();
}, 120_000);

it('gives the launch at dawn blue sky over its pad', async () => {
  const design = designNamed('made-launch-dawn')!, world = design.scene.spheres.find(({ id }) => id === design.body)!;
  const column = valueOf(valueOf(await airOf('made-launch-dawn', design.body)).at({ direction: unit(sub(design.scene.look!.eye, world.position)), cellM: 250 })), { surface: { skyWm2Um }, lamps } = valueOf(column.open());
  expect(column.pressurePa).toBe(world.air!.pressurePa);
  expect(lamps[0]!.eastNorthUp[2]).toBeGreaterThan(0);
  expect(Math.min(...skyWm2Um)).toBeGreaterThan(0);
}, 60_000);
