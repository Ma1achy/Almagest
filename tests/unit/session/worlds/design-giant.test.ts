import { expect, it } from 'vitest';
import { dot, sub, unit } from '../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../src/core/result';
import { overDesign } from '../../../../src/makers/shared/light/sources/design';
import { designNamed } from '../../../../src/session/worlds/design';
import { giantClouds, giantOf, giantWeather } from '../../../../src/session/worlds/design/giant';
import { equatorM } from '../../../../src/makers/land/planet-sites/land/ground/datum-radius';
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
  expect(Math.asin(equatorM(giant) / farM)).toBeCloseTo(0.10297, 5);
});

it('gives the planet behind Europa the weather of a giant, and no clouds in boxes', async () => {
  expect(giant.planet?.giant).toBe(true);
  const weather = giantWeather(asked, design, 'behind');
  if (!weather.ok) throw new Error(JSON.stringify(weather.error));
  const clouds = await giantClouds(asked, design, 'behind', take as never);
  if (!clouds.ok) throw new Error(JSON.stringify(clouds.error));
  const sun = scene.spheres.find(s => s.temperatureK > 0)!, toSun = unit(sub(sun.position, giant.position)), world = scene.spheres.find(s => s.land)!;
  const column = clouds.value.column({ direction: toSun, cellM: 1e5 });
  if (!column.ok) throw new Error(JSON.stringify(column.error));
  expect(column.value.topM).toBeGreaterThan(0);
  expect(dot(toSun, unit(sub(world.position, giant.position)))).toBeGreaterThan(-1);
  expect(clouds.value.volume).toBeUndefined();
  expect(clouds.value.sky).toBeUndefined();
});
