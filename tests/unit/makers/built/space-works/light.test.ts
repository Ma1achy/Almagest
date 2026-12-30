import { expect, it } from 'vitest';
import { parsecM } from '../../../../../src/core/physics/constants';
import { blackBodySurfaceWatts, TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';
import { temperatureKFromFlux } from '../../../../../src/core/physics/light/stellar';
import { evaluateSystemSpaceWorks, momentAfterYears } from '../../../../../src/makers/built/space-works';
import { worksLight, observeSwarm } from '../../../../../src/makers/built/space-works/light';
import { luminosity } from '../../../../../src/universe/systems/record';
import { systemLight } from '../../../../../src/makers/shared/light/sources/system';
import { failed } from '../../../../../src/core/result';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { peopleOf, sunlikeSystem } from './home';

const address = '10/273/448/247/0>8/12/3/0/17';
const { system, home } = sunlikeSystem(309);
const star = system.bodies.find(body => body.kind === 'star')!;
const companion = { ...star, id: 'companion', radius: star.radius / 2 };
const binary = { ...system, bodies: [...system.bodies, companion] };
const hotHome = { ...home, warmth: 330 };
const people = peopleOf(system, home);
const mature = momentAfterYears(people.originMoment, people.plan.steps.stars.firstReachedYears! + 300);
const observations = (at: bigint) => {
  const built = evaluateSystemSpaceWorks(binary, address, at, [{ body: hotHome, record: people }], false);
  return { built, light: worksLight(binary, built) };
};

it('dims only the enclosed star and returns the same watts as heat from its collector shells', () => {
  const { built, light } = observations(mature);
  const dimmed = light.stars.find(row => row.starId === star.id)!;
  const clear = light.stars.find(row => row.starId === companion.id)!;
  expect(clear.transmittedLuminosityW).toBe(luminosity(companion));
  expect(clear.thermal).toEqual([]);
  expect(dimmed.transmittedLuminosityW).toBeLessThan(dimmed.naturalLuminosityW);
  expect(dimmed.thermal.reduce((sum, shell) => sum + shell.powerW, 0) / (dimmed.naturalLuminosityW - dimmed.transmittedLuminosityW))
    .toBeCloseTo(1, 10);
  expect(built.greatWorks.find(work => work.record.kind === 'stellar-swarm')!.record.fullDimmedStarlightW).toBeLessThanOrEqual(luminosity(star));
  const before = observations(people.originMoment).light.stars[0]!;
  expect(before.thermal).toEqual([]);
  expect(before.transmittedLuminosityW).toBe(before.naturalLuminosityW);
  const infrared = TWELVE_BANDS.find(band => band.id === 'mid-ir')!;
  const nearby = observeSwarm(dimmed, parsecM, infrared);
  const distant = observeSwarm(dimmed, 2 * parsecM, infrared);
  if (!nearby.ok || !distant.ok) throw new Error('Expected light at positive distances');
  const near = nearby.value, far = distant.value;
  expect(near.interceptedStarlightWm2).toBeGreaterThan(0);
  expect(near.thermalWm2).toBeGreaterThan(0);
  expect(near.thermalWm2 / far.thermalWm2).toBeCloseTo(4);
  const unaltered = blackBodySurfaceWatts(infrared, star.temperature, 4 * Math.PI * star.radius ** 2).watts;
  expect(near.naturalStarlightWm2).toBeCloseTo(unaltered / (4 * Math.PI * parsecM ** 2), 20);
});

it('returns a dated shade only for its world and reduces its radiative equilibrium temperature', () => {
  const { light } = observations(mature);
  const shade = light.worlds.find(row => row.bodyId === home.id)!;
  expect(shade.directSunlightFactor).toBeLessThan(1);
  expect(shade.directSunlightFactor).toBeGreaterThan(0);
  expect(temperatureKFromFlux(500 * shade.directSunlightFactor)).toBeLessThan(temperatureKFromFlux(500));
  expect(light.worlds.some(row => row.bodyId === 'red-neighbour')).toBe(false);
  expect(observations(people.originMoment).light.worlds).toEqual([]);
});

it('reports the actual direct irradiance change without latitude scaling', async () => {
  const { buildSpaceWorksPeopleMaps } = await import('../../../../../src/engine/simulate/space-works/people-maps');
  const { irradianceWm2 } = await import('../../../../../src/core/physics/light/stellar');
  const { places } = await import('../../../../../src/universe/systems/orbits/orbit');
  const { built, light } = observations(mature);
  const map = buildSpaceWorksPeopleMaps(binary, built, home.id).find(field => field.id === 'people-insolation-works')!;
  const positions = places(binary, mature), world = positions.get(home.id)!, sun = positions.get(star.id)!;
  const distanceM = Math.hypot(world[0] - sun[0], world[1] - sun[1], world[2] - sun[2]);
  const lit = light.stars.find(row => row.starId === star.id)!;
  const shaded = light.worlds.find(row => row.bodyId === home.id)!;
  const wanted = irradianceWm2(lit.transmittedLuminosityW * shaded.directSunlightFactor - lit.naturalLuminosityW, distanceM);
  expect(map.read([1, 0, 0])).toBeCloseTo(wanted);
  expect(map.read([0, 0, 1])).toBeCloseTo(wanted);
});

it('carries town lamps and the transformed stellar spectrum through the existing source transport', async () => {
  const { light } = observations(mature);
  const location = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const };
  const age = { system, moment: mature, ageGyr: 4.6, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() };
  const take: import('../../../../../src/universe/address/faces').Take = async face => failed({ kind: 'not-in-yet', face, asker: 'light test' });
  const nightLightPowerW = 1e12;
  const built = { works: light, nightPowerW: new Map([[home.id, nightLightPowerW]]) };
  const parts = { ...location, body: 'red-neighbour' };
  const asked = { address: placeKey(parts), moment: mature };
  const natural = await systemLight(asked, parts, age, take);
  const modified = await systemLight(asked, parts, age, take, built);
  const band = TWELVE_BANDS.find(band => band.id === 'visible')!;
  if (!natural.ok || !modified.ok) throw new Error('Expected system light');
  const plain = natural.value.sources(band), screened = modified.value.sources(band);
  if (!plain.ok || !screened.ok) throw new Error('Expected arrived light');
  const flux = (reading: typeof plain.value) => reading.strong.find(source => source.id === star.id)!.irradianceWm2;
  expect(flux(screened.value)).toBeLessThan(flux(plain.value));
  const homeParts = { ...location, body: home.id };
  const lit = await systemLight({ ...asked, address: placeKey(homeParts) }, homeParts, age, take, built);
  if (!lit.ok) throw new Error('Expected town light');
  const emission = lit.value.gives(band);
  expect(emission.ok && emission.value.parts.some(part => part.name === 'Nightside settlement lights' && part.watts > 0)).toBe(true);
});
