import { expect, it } from 'vitest';
import { unit, type Vector3 } from '../../../../src/core/math/vec';
import { designNamed } from '../../../../src/session/worlds/design/index';
import { openSeaOf, seaWeather } from '../../../../src/session/worlds/design/sea-sky';
import shots from '../../../../src/session/flight/shots.json';

function skyOver(name: 'sea-breeze' | 'sea-gale' | 'sea-hurricane') {
  const { address, eye } = shots[name], design = designNamed(address.split('>')[0]!)!;
  const weather = seaWeather({ address: design.address, moment: 0n }, design, design.body);
  if (!weather.ok) throw new Error(JSON.stringify(weather.error));
  const here = weather.value.at({ direction: unit(eye.worldM as Vector3), cellM: 500 });
  if (!here.ok) throw new Error(JSON.stringify(here.error));
  return here.value.sky;
}

it('gives the open seas of the original the sky their records name', () => {
  const [breeze, gale, hurricane] = [skyOver('sea-breeze'), skyOver('sea-gale'), skyOver('sea-hurricane')];
  expect(breeze.heaps.baseM).toBeGreaterThan(400);
  expect(breeze.heaps.baseM).toBeLessThan(1500);
  expect(breeze.cloudCoverTotal).toBeGreaterThan(0.1);
  expect(breeze.cloudCoverTotal).toBeLessThan(0.65);
  expect(gale.cloudCoverTotal).toBeGreaterThanOrEqual(breeze.cloudCoverTotal);
  expect(hurricane.cloudCoverTotal).toBeGreaterThan(gale.cloudCoverTotal);
});

it('leaves a pool without a sky of its own', () => {
  const pool = designNamed('kind-spring-pool')!;
  expect(openSeaOf(pool, pool.body)).toBeUndefined();
});
