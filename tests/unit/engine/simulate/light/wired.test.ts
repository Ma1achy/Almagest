import { assert, describe, expect, it, vi } from 'vitest';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';
import { substance } from '../../../../../src/core/physics/matter/substances/index';
import { NONE as NO_SUBSTANCE } from '../../../../../src/core/physics/matter/types';
import { failed, succeeded } from '../../../../../src/core/result';
import { datedLight } from '../../../../../src/engine/simulate/light/face';
import { recipeHeatEmission } from '../../../../../src/engine/simulate/light/matter-spectrum';
import { lightningStrokeEmitter, placedWeatherEmitters } from '../../../../../src/makers/land/weather/lightning';
import type { Weather } from '../../../../../src/makers/land/weather/gives';
import type { WeatherSample } from '../../../../../src/makers/land/weather/sky/column';
import { lavaLakeEmitter } from '../../../../../src/makers/shared/fire';
import * as emit from '../../../../../src/makers/shared/light/adapters/emit';
import {
  emitterCandidate,
  emitterColourOf,
  emitterGives,
  litWindowOrStreetEmitter,
  matterEmissionOf,
} from '../../../../../src/makers/shared/light/adapters/emit';
import { glowWhyRows } from '../../../../../src/makers/shared/light/feeds';
import { sourcesForPlace } from '../../../../../src/makers/shared/light/sources/place';
import { builtLight, workedEmission, type BuiltLight } from '../../../../../src/makers/shared/light/sources/works';
import type { PlaceAsked } from '../../../../../src/universe/address/faces';
import { galaxySeed, starSeed } from '../../../../../src/universe/address';
import type { Answer, FaceName, Faces, Take } from '../../../../../src/universe/address/faces';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { stateAt } from '../../../../../src/universe/ages/face';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';

const VIS = TWELVE_BANDS[5]!;
const MIR = TWELVE_BANDS[7]!;

it('attributes crack optics and temperature separately from the calculated thermal light', () => {
  const captured = vi.spyOn(emit, 'matterEmissionOf');
  try {
    const recipe = { sub: [substance('basalt'), NO_SUBSTANCE, NO_SUBSTANCE, NO_SUBSTANCE], share: [1, 0, 0, 0], thickM: 0 } as const;
    recipeHeatEmission(recipe, 620, 1, 'ground:crack', 0n,
      { crackShare: 0.12, crackTemperatureK: 1380, crackSubstanceId: 'gold' });
    recipeHeatEmission(recipe, 620, 1, 'ground:crack', 0n,
      { crackShare: 0.12, crackSubstanceId: 'grey' });

    const crack = captured.mock.calls[0]?.[0].surfaces?.[1];
    expect(crack).toMatchObject({ temperatureK: 1380, basis: 'extrapolated' });
    expect(crack?.source).toMatch(/Extrapolated gold optics.*Pattern crack temperature input/);
    const inherited = captured.mock.calls[1]?.[0].surfaces?.[1];
    expect(inherited).toMatchObject({ temperatureK: 620, basis: 'extrapolated' });
    expect(inherited?.source).toMatch(/Extrapolated grey optics.*Temperature inherited from the patterned surface/);
  } finally {
    captured.mockRestore();
  }
});

const GALAXY = '10/14/-56/9/0';
const STAR = [8, 12, 3, 0, 17] as const;
const SPEC = {
  seed: starSeed(galaxySeed(42, { level: 10, cell: [14, -56, 9], path: [0] }), STAR),
  mass: 1,
  age: 4.6,
  metals: 0,
};

function makeStormSample(moment: bigint): WeatherSample {
  return {
    moment,
    surfaceTemperatureK: 292,
    surfacePressurePa: 101325,
    altitudeM: 0,
    solarElevationDeg: -22,
    relativeHumidity: 0.92,
    wind: { speed10mMS: 14, dirRad: 0.5, gustMS: 22 },
    sky: {
      precipitation: { groundRateMmH: 28, phase: 'rain', cloudRateMmH: 28 },
      storm: { active: true, baseM: 1200, topM: 11500, capeJKg: 2200, flashRatePerKm2Min: 4 },
      upper: { noctilucentStrength: 0 },
    },
    strokes: [{
      key: 9101,
      moment,
      strokeCount: 2,
      relativePower: 1.4,
      relativeLight: 1.0,
      cloudToGround: true,
      originAltitudeM: 4200,
      offsetEastM: 350,
      offsetNorthM: -200,
    }],
    giant: false,
  } as unknown as WeatherSample;
}

describe('wired light face, weather cloud lamps, MatterEmission and swarm dimming', () => {
  it('routes fire, weather and life through gatherWorldGlow and uses weather.lamps from the storm cloud without double-counting', async () => {
    const dated = stateAt({ spec: SPEC }, 0n);
    assert.isTrue(dated.ok);
    const planet = dated.value.system!.system.bodies.find(b => b.kind === 'planet')!;
    const worldAddr = placeKey({ galaxy: GALAXY, star: STAR, body: planet.id });
    const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 500, heightM: 0 };
    const moment = steps(120);
    const storm = makeStormSample(moment);

    let weatherLampsCalls = 0;
    const makeTake = (attachWeatherLamps: boolean): Take => (async <F extends FaceName>(face: F): Promise<Answer<Faces[F]>> => {
      if (face === 'ages') {
        return succeeded({
          of: async (asked: PlaceAsked) => {
            const parts = placeParts(asked.address);
            if (!parts.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'place' });
            const st = stateAt({ spec: SPEC, body: parts.value.body }, asked.moment);
            return st.ok ? st : failed({ kind: 'nothing-there', address: asked.address, what: st.error.kind });
          },
        } as unknown as Faces[F]);
      }
      if (face === 'ground') {
        return succeeded({
          of: async () => succeeded({
            radiusM: planet.radius,
            at: () => succeeded({ reliefM: 120, figureRiseM: 0, normal: [1, 0, 0], rockId: 'oceanic-basalt' }),
          }),
        } as unknown as Faces[F]);
      }
      if (face === 'crust') {
        return succeeded({
          of: async () => succeeded({
            at: () => succeeded({ nearVent: true, heatWm2: 7.5, edge: 'rift' }),
          }),
        } as unknown as Faces[F]);
      }
      if (face === 'weather') {
        const weatherValue: Weather = {
          windMS: () => succeeded([14, 0, 0]),
          at: () => succeeded(storm),
          ...(attachWeatherLamps && {
            lamps: (where, context) => {
              weatherLampsCalls += 1;
              const placed = placedWeatherEmitters({
                address: worldAddr,
                seed: context?.seed ?? 1,
                direction: where?.direction ?? spot.direction,
                areaM2: (where?.cellM ?? 500) ** 2,
                radiusM: planet.radius,
                heightM: where?.heightM ?? 0,
                sample: storm,
                o2Share: context?.o2Share ?? 0.21,
                co2Share: context?.co2Share ?? 0,
                oval: context?.oval,
              });
              return succeeded(placed.map(p => emitterCandidate(p.record, p.positionAt, undefined, p.radiusM)));
            },
          }),
        };
        return succeeded({ of: async () => succeeded(weatherValue) } as unknown as Faces[F]);
      }
      if (face === 'life') {
        return succeeded({
          of: async () => succeeded({
            web: () => succeeded({
              stage: 'forest',
              place: { landShare: 1, dry: { oxygenShare: 0.21, wetness: 0.55, gravityMS2: 9.8 } },
              cover: { share: 0.6, heightM: 18 },
              energyWm2: { producer: 1.2 },
              species: [],
            }),
            fuels: async () => succeeded({ livingKgCM2: 5.5, deadKgCM2: 2.0 }),
          }),
        } as unknown as Faces[F]);
      }
      return failed({ kind: 'not-in-yet', face, asker: 'light' });
    }) as Take;

    const faceFallback = datedLight(makeTake(false), { seed: 42, how: NONE });
    const openedFallback = await faceFallback.of({ address: worldAddr, moment });
    assert.isTrue(openedFallback.ok);
    const fireGathered = await openedFallback.value.gather!(['fire'], [], spot);
    assert.isTrue(fireGathered.ok);
    expect(fireGathered.value.candidates!.some(c => c.id.includes('volcanic-lava'))).toBe(true);

    const weatherFallback = await openedFallback.value.gather!(['weather'], [], spot);
    assert.isTrue(weatherFallback.ok);
    const lightningFromSample = weatherFallback.value.candidates!.filter(c => c.id.includes('lightning-'));
    expect(lightningFromSample).toHaveLength(1);

    const faceDirect = datedLight(makeTake(true), { seed: 42, how: NONE });
    const openedDirect = await faceDirect.of({ address: worldAddr, moment });
    assert.isTrue(openedDirect.ok);
    const weatherDirect = await openedDirect.value.gather!(['weather'], [], spot);
    assert.isTrue(weatherDirect.ok);
    expect(weatherLampsCalls).toBe(1);
    const lightningFromFace = weatherDirect.value.candidates!.filter(c => c.id.includes('lightning-'));
    expect(lightningFromFace).toHaveLength(1);

    const lifeDirect = await openedDirect.value.gather!(['life'], [], spot);
    assert.isTrue(lifeDirect.ok);
    expect(lifeDirect.value.candidates!.some(c => c.id.includes('fireflies') || c.id.includes('glow-worms'))).toBe(true);

    const matter = await openedDirect.value.matterEmission!(spot);
    assert.isTrue(matter.ok);
    expect(matter.value.length).toBeGreaterThan(0);

    const glow = await openedDirect.value.glowAt!(spot);
    assert.isTrue(glow.ok);
    const rows = glowWhyRows(glow.value.emitters, moment, VIS, worldAddr);
    assert.isTrue(rows.ok);
    const lightningRow = rows.value.find(r => r.address.includes('lightning-'));
    assert.isDefined(lightningRow);
    expect(lightningRow.totalWatts).toBeGreaterThan(1e7);
    expect(lightningRow.colour.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(lightningRow.colour.linearRgb[2]).toBeGreaterThanOrEqual(lightningRow.colour.linearRgb[0] * 0.7);
    expect(lightningRow.lights?.irradianceWm2).toBeGreaterThan(0);
    expect(lightningRow.lights?.surfaceWm2).toBeGreaterThan(0);
  });

  it('hands surface hit radiance and volume extinction/scattering through MatterEmission with exact lamp sum and no double counting', () => {
    const moment = steps(600);
    const lava = lavaLakeEmitter({
      address: '10/14/-56/9/0>8/12/3/0/17>A1>thing lava-lake',
      seed: 19,
      areaM2: 400,
      startMoment: 0n,
      ambientK: 300,
      normal: [0, 0, 1],
    }, moment);
    assert.isTrue(lava.ok);

    const contract = matterEmissionOf(lava.value, moment);
    expect(contract.patternLayers.length).toBeGreaterThanOrEqual(2);
    const first = contract.surfaceAt(0.05);
    const last = contract.surfaceAt(0.95);
    expect(first.temperatureK).not.toBe(last.temperatureK);

    let areaWeightedSurfaceW = 0;
    let cursor = 0;
    for (const layer of contract.patternLayers) {
      const hit = contract.surfaceAt(cursor + 0.5 * layer.areaShare);
      areaWeightedSurfaceW += Math.PI * contract.areaM2 * layer.areaShare * hit.bandRadianceWPerM2Sr(VIS);
      cursor += layer.areaShare;
    }
    const lampSum = contract.lampSumWatts(VIS);
    assert.isTrue(lampSum.ok);
    expect(lampSum.value).toBeGreaterThan(0);
    expect(areaWeightedSurfaceW / lampSum.value).toBeCloseTo(1, 2);

    const basaltIdx = substance('basalt');
    const recipeContract = recipeHeatEmission(
      { sub: [basaltIdx, NO_SUBSTANCE, NO_SUBSTANCE, NO_SUBSTANCE], share: [1, 0, 0, 0], thickM: 0 },
      620,
      25,
      '10/14/-56/9/0>8/12/3/0/17>A1>thing hot-plate',
      moment,
      { crackShare: 0.12, crackTemperatureK: 1380, crackSubstanceId: 'basalt' },
    );
    expect(recipeContract.patternLayers).toHaveLength(2);
    expect(recipeContract.surfaceAt(0.95).temperatureK).toBeCloseTo(1380, 6);
    const recipeSum = recipeContract.lampSumWatts(MIR);
    assert.isTrue(recipeSum.ok);
    expect(recipeSum.value).toBeGreaterThan(0);

    const lamp = emitterCandidate(lava.value, [0, 0, 0]);
    const withLamp = sourcesForPlace({
      observerPositionM: [0, 0, 100],
      observerNormal: [0, 0, -1],
      candidates: [lamp],
      moment,
      band: VIS,
    });
    const withoutLamp = sourcesForPlace({
      observerPositionM: [0, 0, 100],
      observerNormal: [0, 0, -1],
      candidates: [lamp],
      excludeIds: contract.excludeFromLamps,
      moment,
      band: VIS,
    });
    assert.isTrue(withLamp.ok);
    assert.isTrue(withoutLamp.ok);
    expect(withLamp.value.totalIrradianceWm2).toBeGreaterThan(0);
    expect(withoutLamp.value.totalIrradianceWm2).toBe(0);

    const stroke = lightningStrokeEmitter({
      address: '10/14/-56/9/0>8/12/3/0/17>A1>thing cloud-bolt',
      flash: { ...makeStormSample(moment).strokes![0]!, cloudToGround: false },
      stormBaseM: 1200,
      stormTopM: 11000,
    });
    const cloudContract = matterEmissionOf(stroke, moment);
    expect(cloudContract.volumes.length).toBeGreaterThan(0);
    const volSample = cloudContract.volumes[0]!.inBand(VIS);
    expect(volSample.emissionWPerM3Sr).toBeGreaterThan(0);
    expect(volSample.extinctionPerM).toBeCloseTo(volSample.absorptionPerM + volSample.scatteringPerM, 12);
    expect(volSample.scatteringPerM).toBeGreaterThan(0);
  });

  it('keeps star-behind-swarm dimming exclusively in workedEmission and gives physical CIE colours', () => {
    const starRecord = litWindowOrStreetEmitter({ address: 'test:star', powerW: 1e26, areaM2: 6e18, temperatureK: 5772 });
    const base = emitterGives(starRecord, 0n, VIS);
    assert.isTrue(base.ok);
    const built: BuiltLight = {
      nightPowerW: new Map(),
      works: {
        stars: [{
          starId: 'S1',
          naturalLuminosityW: 3.828e26,
          transmittedLuminosityW: 0.35 * 3.828e26,
          temperatureK: 5772,
          thermal: [{ address: 'test:swarm', radiusM: 1.5e11, temperatureK: 320, powerW: 0.65 * 3.828e26, radiatingAreaM2: 1e23 }],
        }],
        worlds: [],
        directShare: () => 0.35,
      } as unknown as BuiltLight['works'],
    };
    const emit = workedEmission(starRecord, 'S1', built);
    assert.isDefined(emit);
    const dimmed = emit(0n, VIS);
    assert.isTrue(dimmed.ok);
    const starParts = dimmed.value.parts.filter(p => p.family !== 'swarms');
    const starSum = starParts.reduce((s, p) => s + p.watts, 0);
    expect(starSum / base.value.totalWatts).toBeCloseTo(0.35, 12);
    expect(dimmed.value.parts.some(p => p.family === 'swarms')).toBe(true);
    expect(typeof builtLight).toBe('function');

    const townColour = emitterColourOf(litWindowOrStreetEmitter({ address: 'test:town', powerW: 50000, areaM2: 4000 }), 0n);
    expect(townColour.linearRgb[0]).toBeGreaterThan(townColour.linearRgb[2]);

    const lava = lavaLakeEmitter({ address: 'test:lava', seed: 7, areaM2: 50, startMoment: 0n }, steps(300));
    assert.isTrue(lava.ok);
    const lavaColour = emitterColourOf(lava.value, steps(300));
    expect(lavaColour.linearRgb[0]).toBeGreaterThan(lavaColour.linearRgb[1]);
    expect(lavaColour.linearRgb[1]).toBeGreaterThan(lavaColour.linearRgb[2]);
  });

  it('wires lit towns through peoples and networks when peoples=1 and reports part-not-in-yet honestly when absent', async () => {
    const dated = stateAt({ spec: SPEC }, 0n);
    assert.isTrue(dated.ok);
    const planet = dated.value.system!.system.bodies.find(b => b.kind === 'planet')!;
    const worldAddr = placeKey({ galaxy: GALAXY, star: STAR, body: planet.id });
    const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 5000, heightM: 0 };
    const moment = steps(120);
    const nightStorm = makeStormSample(moment);

    const makePeoplesTake = (available: boolean): Take => (async <F extends FaceName>(face: F): Promise<Answer<Faces[F]>> => {
      if (face === 'ages') {
        return succeeded({
          of: async (asked: PlaceAsked) => {
            const parts = placeParts(asked.address);
            if (!parts.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'place' });
            const st = stateAt({ spec: SPEC, body: parts.value.body }, asked.moment);
            return st.ok ? st : failed({ kind: 'nothing-there', address: asked.address, what: st.error.kind });
          },
        } as unknown as Faces[F]);
      }
      if (face === 'ground') {
        return succeeded({
          of: async () => succeeded({
            radiusM: planet.radius,
            at: () => succeeded({ reliefM: 80, figureRiseM: 0, normal: [1, 0, 0], rockId: 'continental-granite' }),
          }),
        } as unknown as Faces[F]);
      }
      if (face === 'weather') {
        return succeeded({
          of: async () => succeeded({
            windMS: () => succeeded([4, 0, 0]),
            at: () => succeeded({ ...nightStorm, strokes: [] }),
          }),
        } as unknown as Faces[F]);
      }
      if (face === 'peoples') {
        return succeeded({
          of: async () => available
            ? succeeded({
                sites: () => succeeded([{
                  centre: [0, 0],
                  elevationM: 80,
                  urbanRadiusM: 1200,
                  populationCount: 18000,
                }]),
              })
            : failed({ kind: 'part-not-in-yet', what: 'dated tool-using lineages in the life web' }),
        } as unknown as Faces[F]);
      }
      return failed({ kind: 'not-in-yet', face, asker: 'light' });
    }) as Take;

    const withTowns = datedLight(makePeoplesTake(true), { seed: 42, how: { ...NONE, peoples: 1 } });
    const opened = await withTowns.of({ address: worldAddr, moment });
    assert.isTrue(opened.ok);
    const glow = await opened.value.glowAt!(spot, { feeds: ['networks'] });
    assert.isTrue(glow.ok);
    const rows = glowWhyRows(glow.value.emitters, moment, VIS, worldAddr);
    assert.isTrue(rows.ok);
    const townRow = rows.value.find(r => r.label === 'Window or street lamp');
    assert.isDefined(townRow);
    expect(townRow.totalWatts).toBeGreaterThan(1e4);
    expect(townRow.colour.linearRgb[0]).toBeGreaterThan(townRow.colour.linearRgb[2]);
    expect(townRow.lights?.irradianceWm2).toBeGreaterThan(0);

    const missingTowns = datedLight(makePeoplesTake(false), { seed: 42, how: { ...NONE, peoples: 1 } });
    const openedMissing = await missingTowns.of({ address: worldAddr, moment });
    assert.isTrue(openedMissing.ok);
    const glowMissing = await openedMissing.value.glowAt!(spot, { feeds: ['networks'] });
    assert.isTrue(glowMissing.ok);
    expect(glowMissing.value.emitters).toHaveLength(0);
    expect(glowMissing.value.notes.some(n => n.face === 'peoples' && n.state === 'not-in-yet')).toBe(true);
  });
});
