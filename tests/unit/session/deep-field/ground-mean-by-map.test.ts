import { beforeAll, expect, it } from 'vitest';
import { atOnce } from '../../../../src/makers/cosmos/galaxy/slices';
import { datumRadiusM } from '../../../../src/makers/land/planet-sites/land/ground/datum-radius';
import { groundRelief, world } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { airSteps, charterSteps } from '../../../../src/makers/land/planet-sites/living/globe';
import { surfaceOf } from '../../../../src/session/deep-field/dated-surface';
import { meanOf } from '../../../../src/session/deep-field/ground-mean';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { NONE } from '../../../../src/universe/common';
import type { SystemAgeState } from '../../../../src/universe/ages/system';
import type { Vector3 } from '../../../../src/core/math/vec';
import { bandAroundUm } from '../../../../src/core/physics/light/spectrum/bands';
import { bodyLight } from '../../../../src/makers/shared/light/adapters/system';
import { recordLight } from '../../../../src/makers/shared/light/sources/answer';
import { places } from '../../../../src/universe/systems/orbits/orbit';
import { valueOf } from '../../names/value';

const STAR = '10/273/448/247/0>11/0/0/0/39', PLACES = 4000;
// source: Gonzalez 2010, places that stand evenly on a ball
const even = Array.from({ length: PLACES }, (_, n): Vector3 => { const z = 1 - (2 * n + 1) / PLACES, r = Math.sqrt(1 - z * z), at = n * Math.PI * (3 - Math.sqrt(5)); return [r * Math.cos(at), r * Math.sin(at), z]; });
const meanAt = (f: (way: Vector3) => number) => even.reduce((sum, way) => sum + f(way), 0) / PLACES;

let state: SystemAgeState;
beforeAll(async () => {
  const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'surface')!);
  state = valueOf(await valueOf(await take('ages')).of({ address: STAR, moment: 0n })).system!;
}, 600_000);

// source: session/deep-field/land-jobs.ts meanFrom, a hand weighs a living world by its map, for the whole globe is not solved yet
function asked(id: string) {
  const body = state.system.bodies.find(b => b.id === id)!, land = surfaceOf(state.system, body, 0n).land!, { planet } = land;
  const told = planet && atOnce(charterSteps(planet, body.radius)), map = told && { ...told, air: atOnce(airSteps(planet, body.radius, told)) };
  return { land, radiusM: body.radius, map, mean: valueOf(meanOf(land, body.radius, map)) };
}

it('weighs an ocean world by its map as by its whole globe, with its sea at the height of the water', () => {
  const { land, radiusM, map, mean } = asked('A1');
  expect(map).toBeDefined();
  const whole = valueOf(meanOf(land, radiusM)), high = groundRelief(world(land, radiusM), 0);
  const ownSea = meanAt(way => Number(high(way) < 0)), ownM = meanAt(way => Math.max(0, high(way)));
  expect(Math.abs(mean.seaShare - whole.seaShare)).toBeLessThan(.005);
  expect(Math.abs(mean.heightM - whole.heightM)).toBeLessThan(5);
  expect(Math.abs(mean.seaShare - ownSea)).toBeLessThan(.04);
  expect(Math.abs(mean.heightM - ownM)).toBeLessThan(50);
  expect(mean.substances.map(({ id }) => id).sort()).toEqual(whole.substances.map(({ id }) => id).sort());
}, 600_000);

it.each(['A2', 'A3', 'A4-a'])('weighs the dry world %s without a sea, and counts the rise of its figure once', id => {
  const { land, radiusM, map, mean } = asked(id), high = groundRelief(world(land, radiusM), 0);
  const figureM = meanAt(way => land.datum ? datumRadiusM(land.datum, way) - radiusM : 0), ownM = figureM + meanAt(high);
  expect(map).toBeUndefined();
  expect(mean.seaShare).toBe(0);
  // source: measured, A2 is flattened by 1.3 and A3 by 26 per cent, and the locked moon A4-a stays nearly a ball
  expect(land.datum!.figure.flattening).toBeCloseTo({ A2: .0125, A3: .2567, 'A4-a': 0 }[id]!, 3);
  // source: measured, 975 m of the 109 km by which the strongly flattened A3 lies lower on the mean, 14 m on the others
  expect(Math.abs(mean.heightM - ownM)).toBeLessThan(50 + .01 * Math.abs(figureM));
}, 600_000);

it.each(['A2', 'A2-a', 'A3', 'A4', 'A4-a', 'A5', 'Ad1', 'Ac1'])('guesses the light of %s before its ground is weighed so near that the change is hardly seen', id => {
  const { mean } = asked(id), { system, ageGyr } = state, body = system.bodies.find(b => b.id === id)!;
  for (const um of [.45, .55, .65]) {
    const [guessed, weighed] = [undefined, mean].map(ground => valueOf(recordLight(valueOf(bodyLight(`${STAR}>${id}`, body, system, ageGyr, places(system, 0n), undefined, ground)), { address: `${STAR}>${id}`, moment: 0n }).takes(valueOf(bandAroundUm(um)))).reflected);
    expect(Math.abs(guessed! / weighed! - 1)).toBeLessThan(.2);
  }
}, 600_000);
