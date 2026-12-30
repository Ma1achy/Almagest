import { expect, it } from 'vitest';
import { dot, scale, sub, unit } from '../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../src/core/result';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { overDesign } from '../../../../src/makers/shared/light/sources/design';
import { designNamed } from '../../../../src/session/worlds/design';
import { giantClouds, giantOf, giantWeather } from '../../../../src/session/worlds/design/giant';
import { giantRecordOf } from '../../../../src/kinds/land/planet/giants/profile';
import { placeKey } from '../../../../src/universe/address/place-key';
import { steps } from '../../../../src/universe/time/clock';

const design = designNamed('kind-w-europa-ridges')!, { scene } = design, giant = giantOf(design, 'behind')!;
const asked = { address: placeKey({ galaxy: 'kind-w-europa-ridges', star: scene.of!, body: 'behind' }), moment: steps(0) };
const take = async (face: string) => face === 'light' ? succeeded({ of: async () => succeeded({ overDesign }) }) : failed({ kind: 'not-in-yet', face, asker: 'the test' });

it('shows Jupiter behind Europa as large and as far as it stands there', () => {
  const record = giantRecordOf(giant.planet!), eastMS = record.jetLats.map((lat, i) => [lat, record.jetWinds[i]!] as const);
  expect(record.name).toBe('jupiter');
  expect(record.vortices.some(v => v.anticyclonic && v.radiusM > 5e6 && v.latDeg < -15 && v.latDeg > -30)).toBe(true);
  expect(Math.max(...eastMS.map(([, wind]) => wind))).toBeLessThan(200);
  const world = scene.spheres.find(s => s.land)!, farM = Math.hypot(...sub(giant.position, world.position));
  expect(farM).toBeGreaterThan(6.4e8);
  expect(farM).toBeLessThan(7.1e8);
  expect(Math.asin(giant.radiusM / farM)).toBeCloseTo(0.10297, 5);
});

it('gives the planet behind Europa the weather and lit clouds of a giant', async () => {
  expect(giant.planet?.giant).toBe(true);
  const weather = giantWeather(asked, design, 'behind');
  if (!weather.ok) throw new Error(JSON.stringify(weather.error));
  const clouds = await giantClouds(asked, design, 'behind', take as never);
  if (!clouds.ok) throw new Error(JSON.stringify(clouds.error));
  const sun = scene.spheres.find(s => s.temperatureK > 0)!, toSun = unit(sub(sun.position, giant.position)), world = scene.spheres.find(s => s.land)!;
  const toEye = unit(sub(world.position, giant.position));
  const read = (direction: typeof toSun) => {
    const edgeM = 4e6, middleM = scale(direction, giant.radiusM + 46_000), eyeM = scale(toEye, 3e8);
    const leastM = middleM.map(v => v - edgeM / 2) as typeof toSun, mostM = middleM.map(v => v + edgeM / 2) as typeof toSun;
    const made = clouds.value.volume!({ leastM, mostM, radiusM: giant.radiusM, giant: true }, eyeM, visibleBands, edgeM / 16);
    if (!made.ok) throw new Error(JSON.stringify(made.error));
    return { clouds: made.value?.maxExtinctionPerM ?? 0, suns: made.value?.lamps.length ?? 0 };
  };
  const day = read(toSun), night = read(scale(toSun, -1) as typeof toSun);
  console.log({ day, night, litShare: (1 + dot(toSun, toEye)) / 2 });
  expect(day.clouds).toBeGreaterThan(0);
  expect(day.suns).toBe(1);
  expect(night.clouds).toBeGreaterThan(0);
  expect(night.suns).toBe(0);
});
