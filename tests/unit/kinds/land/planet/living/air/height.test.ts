import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../../src/core/math/vec';
import { airLevels } from '../../../../../../../src/core/physics/matter/weather/air-column';
import { gasScaleM, pressureAtPa } from '../../../../../../../src/core/physics/matter/gas-scale';
import { succeeded } from '../../../../../../../src/core/result';
import { skyBandsUm } from '../../../../../../../src/engine/render/light/sky/bands';
import { airMaterial } from '../../../../../../../src/engine/render/volume/air/profile';
import { airOver, airUnder } from '../../../../../../../src/kinds/land/planet/living/air/face';
import { fallOf } from '../../../../../../../src/makers/land/planet-sites/living/column';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import type { Weather } from '../../../../../../../src/makers/land/weather/gives';
import { valueOf } from '../../../../../names/value';

// Without oxygen there is no ozone and no layer of acid, which lie far over any ground and do not thin out with it
const world = { ...WORLDS.wet, haze: 0, gases: { co2: .0004 } }, material = airMaterial(world)!, meanM = 6.2e6, temperatureK = 270, stormPa = -900, scaleM = gasScaleM({ ...material, temperatureK }, world.gravity);
const spot = { direction: [1, 0, 0] as Vector3, cellM: 500 };
// The weather over a place whose ground lies so high: as sky/column.ts tells it, the storm's share on top of the law
const weatherAt = (groundM: number) => ({ at: () => succeeded({ surfacePressurePa: pressureAtPa(world.pressure, groundM, scaleM) + stormPa, pressureAnomalyPa: stormPa, surfaceTemperatureK: temperatureK, inlandShare: 1, radiusM: meanM,
  reasons: [], sky: { dust: { opticalDepth: 0 } }, wind: { mixedDepthM: 800 } }) }) as unknown as Weather;

it.each([4000, 1500, 0, -2500, -4000])('has the weather\'s pressure at a ground %i m over the mean radius, read from the level where the air begins', groundM => {
  const { air, radiusM, ground } = valueOf(airUnder(weatherAt(groundM), material, world)(spot)), toldPa = pressureAtPa(world.pressure, groundM, scaleM) + stormPa;
  // The air grows colder with height as the march has it, and is led up by that law to what the weather says at the ground
  const law = fallOf({ ...world, pressure: air.pressurePa, warmth: air.temperatureK }), { pressure, warmth } = airLevels(air.pressurePa, gasScaleM(air, world.gravity), law)(meanM + groundM - radiusM);
  expect(pressure * air.pressurePa / toldPa).toBeCloseTo(1, 6);
  expect(warmth * air.temperatureK / temperatureK).toBeCloseTo(1, 6);
  expect(ground!.pressurePa).toBe(toldPa);
  expect(radiusM + ground!.overM).toBeCloseTo(meanM + groundM, 6);
  expect(ground!.overM).toBeGreaterThanOrEqual(0);
});

it('leaves a giant, which has no ground, at its own level', () => {
  expect(valueOf(airUnder(weatherAt(4000), material, { ...world, giant: true })(spot))).toMatchObject({ radiusM: meanM, ground: { overM: 0 } });
});

it('lets through over a plateau what that much air lets through, and not the air of twice the height', async () => {
  const up = Float32Array.of(0, 0, 1), lit = () => succeeded({ lamps: [{ id: 'sun', eastNorthUp: [0, .6, .8] as Vector3, radiusRad: .0046, reflected: false, fluxWm2Um: [900, 880, 750, 680] }], albedo: [.1, .1, .1, .1], oxygenCdM2: 0, nightWm2SrUm: [0, 0, 0, 0] });
  const cells = function* () { return succeeded({ data: new Float32Array(36), width: 2, layers: 2, cellM: 500, layerM: 500, sea: false, ice: false, rain: false }); };
  const depth = async (groundM: number) => {
    const field = valueOf(await airOver({ recipe: world, seed: 1, lighting: lit, cells, state: airUnder(weatherAt(groundM), material, world) }));
    const through = valueOf(valueOf(valueOf(field.at(spot)).open()).rays(up, .002)).transmission!;
    return skyBandsUm.map((_, band) => -Math.log(through[band]!));
  };
  const low = await depth(0), high = await depth(4000), share = (pressureAtPa(world.pressure, 4000, scaleM) + stormPa) / (world.pressure + stormPa);
  high.forEach((x, band) => { expect(x / low[band]!, `band ${band}`).toBeCloseTo(share, 2); });
}, 120_000);
