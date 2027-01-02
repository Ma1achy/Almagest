import { expect, it } from 'vitest';
import { dot, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { succeeded } from '../../../../../../src/core/result';
import { arraysOf } from '../../../../../../src/engine/run/memory/buffers';
import { inHalves, packSkyVolumeBound } from '../../../../../../src/engine/render/volume/clouds/pack';
import type { Core } from '../../../../../../src/kinds/land/weather/core';
import { AIR_STRIPS, airStrip, deckAloft, directionOn, GLOBE_WIDE, joinAir, veilAloft, weatherGlobe } from '../../../../../../src/kinds/land/weather/sky/globe';
import { SkyMaker } from '../../../../../../src/kinds/land/weather/sky/maker';
import type { SkyPlan } from '../../../../../../src/kinds/land/weather/sky/plan';
import { atOnce } from '../../../../../../src/makers/cosmos/galaxy/slices';
import type { Waters } from '../../../../../../src/makers/land/waters/gives';
import type { Weather } from '../../../../../../src/makers/land/weather/gives';
import type { Spot } from '../../../../../../src/universe/address/faces';
import { loadWasm } from '../../../../helpers/wasm';
import { valueOf } from '../../../../names/value';

const wasmUrl = new URL('../../../../../../src/kinds/land/weather/weather.wasm', import.meta.url);
const radiusM = 6.371e6, surfacePressurePa = 1e5, LEVELS = 12, STEP_M = 2000;
const stormy: Vector3 = unit([1, 0.2, 0.1]);

function profile(surfaceK: number, humid: number) {
  const each = (f: (heightM: number) => number) => Float64Array.from({ length: LEVELS }, (_, k) => f(k * STEP_M));
  return { heightsM: each(z => z), temperatureK: each(z => Math.max(surfaceK - 0.0065 * z, 200)), pressurePa: each(z => surfacePressurePa * Math.exp(-z / 8000)),
    mixingRatio: each(z => 0.018 * humid * Math.exp(-z / 2500)), relativeHumidity: each(() => humid), windEastMS: each(z => 4 + z / 800), windNorthMS: each(() => 1), verticalWindMS: each(() => 0) };
}

const weather = { at({ direction }: Spot) {
  const wet = dot(direction, stormy) > 0.9, surfaceTemperatureK = 300 - 40 * direction[2] ** 2;
  return succeeded({ radiusM, surfacePressurePa, surfaceTemperatureK, profile: profile(surfaceTemperatureK, wet ? 0.9 : 0.4),
    sky: { sheets: [], storm: { intensity: wet ? 1 : 0 }, precipitation: { groundRateMmH: 0 } } });
} } as unknown as Weather;
const waters = { at: () => succeeded({ surfacePresent: true, surfaceLevelM: 0, stillLevelM: 0, bedHeightM: -4000 }) } as unknown as Waters;
const plan: SkyPlan = { fineWide: 64, fineReachKm: 2000,
  pages: [{ halfKm: 60, size: 96, aheadKm: 0 }, { halfKm: 400, size: 64, aheadKm: 0 }], depths: [{ halfKm: 60, cells: 32, levels: 8, topKm: 17, aheadKm: 0 }],
  heaps: { halfKm: 13, cells: 48, topKm: 4 }, storms: { halfKm: 26, cells: 64, topKm: 17.5, reachKm: 48 } };

function layerOf() {
  const core = loadWasm<Core>(wasmUrl);
  core.lumps();
  return { core, billows: inHalves(new Float32Array(core.memory.buffer, core.at(), core.size())) };
}
const globeOf = (air: Weather, sea: Waters) => atOnce(weatherGlobe(air, sea));

it('joins the strips of a globe to the same weather in whatever order they come', () => {
  const strips = Array.from({ length: AIR_STRIPS }, (_, strip) => valueOf(atOnce(airStrip(weather, waters, strip))));
  expect(joinAir(strips.reverse())).toEqual(valueOf(globeOf(weather, waters)));
});

it('reads the weather of a globe from south to north and west to east, as the simulated states were kept', () => {
  const globe = valueOf(globeOf(weather, waters)), places = GLOBE_WIDE ** 2 / 2;
  expect(globe.history).toHaveLength(1 + 7 * places + 17 * 6 * 9 * places);
  expect(globe.history.every(Number.isFinite)).toBe(true);
  expect(globe.surfacePressurePa).toBeCloseTo(surfacePressurePa, 0);
  const warmth = globe.history.subarray(1 + 6 * places, 1 + 7 * places);
  expect(warmth[0]).toBeLessThan(262);
  expect(warmth[places / 2]).toBeGreaterThan(299);
  expect(directionOn(0, 0)[2]).toBeLessThan(-0.99);
});

it('lays the same sky each time, with its finest page first and storms grown where the weather is stormy', () => {
  const globe = valueOf(globeOf(weather, waters)), seen = { up: stormy, ahead: stormy, set: 0, sharp: 0, sun: stormy };
  const make = () => atOnce(new SkyMaker(layerOf(), { globe, hours: 48, spinRadS: 7.29e-5, gravityMS2: 9.81 }).make(seen, plan));
  const sky = make(), again = make();
  expect(sky.sheets.map(({ halfKm, size, words }) => [halfKm, size, words.length])).toEqual([[60, 96, 96 * 96 * 8], [400, 64, 64 * 64 * 8]]);
  expect(sky.sheets.map(({ words }) => Buffer.from(words.buffer).equals(Buffer.from(again.sheets[sky.sheets.findIndex(s => s.words === words)]!.words.buffer)))).toEqual([true, true]);
  expect(sky.vox!.length).toBeGreaterThan(0);
  expect(sky.vols![0]!.depths).toHaveLength(32 * 32 * 8);
  expect(Math.max(...sky.vols![0]!.depths)).toBeGreaterThan(1);
}, 60000);

it('sends one sky after another away from the maker that made them, each whole', () => {
  const globe = valueOf(globeOf(weather, waters)), seen = { up: stormy, ahead: stormy, set: 0, sharp: 0, sun: stormy };
  const maker = new SkyMaker(layerOf(), { globe, hours: 48, spinRadS: 7.29e-5, gravityMS2: 9.81 });
  const bare: SkyPlan = { ...plan, heaps: undefined, storms: undefined };
  const sent = [0, 1].map(() => {
    const record = packSkyVolumeBound({ sky: atOnce(maker.make(seen, bare)), leastM: [-1, -1, -1], sizeM: [2, 2, 2], up: seen.up, minStepM: 0, maxSteps: 1, maxExtinctionPerM: 1, lamps: [] });
    return structuredClone(record, { transfer: arraysOf(record) });
  });
  expect(sent[1]!.extras!.map(part => part.length)).toEqual(sent[0]!.extras!.map(part => part.length));
}, 60000);

it('moistens the air aloft and lets it condense where the page has a veil of ice, the more the wider the veil', () => {
  const levels = [0.1, 0.3, 0.5, 0.7, 0.9].map(veilAloft);
  for (let i = 1; i < levels.length; i++) {
    expect(levels[i]!.humidity).toBeGreaterThan(levels[i - 1]!.humidity);
    expect(levels[i]!.condensedPerS).toBeGreaterThan(levels[i - 1]!.condensedPerS);
  }
  expect(levels[4]!.humidity).toBeLessThan(1.05);
  const veiled = { at: (spot: Spot) => { const air = valueOf(weather.at(spot, 'sustained')); return succeeded({ ...air, sky: { ...air.sky, sheets: [{ cover: 0.8, baseM: 9000, topM: 10000, iceShare: 1 }] } }); } } as unknown as Weather;
  const places = GLOBE_WIDE ** 2 / 2, first = 1 + 7 * places, dry = valueOf(globeOf(weather, waters)).history, moist = valueOf(globeOf(veiled, waters)).history;
  const at = (history: Float32Array, field: number, layer: number) => history[first + (field * 9 + layer) * places + places / 2]!;
  expect(at(moist, 5, 2)).toBeGreaterThan(10 * at(dry, 5, 2));
  expect(at(moist, 4, 2)).toBeGreaterThan(at(dry, 4, 2));
  expect(at(moist, 4, 7)).toBe(at(dry, 4, 7));
});

it('moistens the middle air where the page has a deck, and takes the rain that this would bring from its storms', () => {
  const levels = [0.1, 0.5, 1].map(deckAloft);
  for (let i = 1; i < levels.length; i++) {
    expect(levels[i]!.humidity).toBeGreaterThan(levels[i - 1]!.humidity);
    expect(levels[i]!.condensedPerS).toBeGreaterThan(levels[i - 1]!.condensedPerS);
  }
  const under = (sheets: object[]) => valueOf(globeOf({ at: (spot: Spot) => { const air = valueOf(weather.at(spot, 'sustained')); return succeeded({ ...air, sky: { ...air.sky, sheets } }); } } as unknown as Weather, waters)).history;
  const clear = under([]), decked = under([{ cover: 0.9, baseM: 4000, iceShare: 0 }]), places = GLOBE_WIDE ** 2 / 2, first = 1 + 7 * places;
  // source: rust/src/weather.rs, the fifth of nine layers holds the middle deck, humidity is the fifth field and condensation the sixth
  const mean = (values: Float32Array, field: number, layer: number) => values.subarray(first + (field * 9 + layer) * places, first + (field * 9 + layer + 1) * places).reduce((sum, x) => sum + x, 0) / places;
  expect(mean(decked, 4, 4)).toBeGreaterThan(mean(clear, 4, 4));
  expect(mean(decked, 5, 4)).toBeGreaterThan(mean(clear, 5, 4));
  expect(mean(decked, 4, 7)).toBe(mean(clear, 4, 7));
  const rain = (values: Float32Array) => values.subarray(1 + places, 1 + 2 * places).reduce((sum, x) => sum + x, 0);
  expect(rain(decked)).toBeLessThan(rain(clear));
});
