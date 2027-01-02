import { expect, it } from 'vitest';
import { fromHalf } from '../../../../../../src/core/memory/f16';
import { sameState } from '../../../../../../src/core/loading/wasm';
import { dot, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../../../src/core/result';
import { arraysOf } from '../../../../../../src/engine/run/memory/buffers';
import { inHalves, packSkyVolumeBound } from '../../../../../../src/engine/render/volume/clouds/pack';
import { pageBlocks } from '../../../../../../src/engine/render/volume/clouds/page-blocks';
import type { Core } from '../../../../../../src/kinds/land/weather/core';
import { AIR_STRIPS, airStrip, deckAloft, directionOn, GLOBE_WIDE, joinAir, SKETCH_WIDE, veilAloft, weatherGlobe } from '../../../../../../src/kinds/land/weather/sky/globe';
import { skyOf } from '../../../../../../src/kinds/land/weather/sky/face';
import { joinBands, layRange, ranges } from '../../../../../../src/kinds/land/weather/sky/bands';
import { footprint, trace, untraced, useTraces, type Traces } from '../../../../../../src/kinds/land/weather/sky/traces';
import { broadly, openGlobe, SkyMaker } from '../../../../../../src/kinds/land/weather/sky/maker';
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

it('reads only coarse columns for the first sketch and keeps full air for later levels', () => {
  let places = 0;
  const coast = { ...waters, at(spot: Spot) { places++; return waters.at(spot); } };
  const make = () => skyOf({ weather, waters: coast, light: { sunAt: () => succeeded(stormy), incident: () => failed({ kind: 'part-not-in-yet', what: 'spectral light in this fixture' }) },
    moment: 0n, dayS: 86400, gravityMS2: 9.81 });
  const clouds = make(), here = { up: stormy, ahead: stormy, set: 3, texelKm: 512 };
  const sketch = valueOf(atOnce(clouds.sky({ ...here, sharp: 0 })));
  expect(sketch?.extras?.[1]!.length).toBeGreaterThan(0);
  expect(places).toBe(SKETCH_WIDE ** 2 / 2);
  const strips = Array.from({ length: AIR_STRIPS }, (_, strip) => valueOf(atOnce(clouds.skyAir(strip))));
  expect(places).toBe((GLOBE_WIDE ** 2 + SKETCH_WIDE ** 2) / 2);
  const seen = { ...here, sharp: 2 };
  const saved = valueOf(atOnce(clouds.sky(seen, strips))), fresh = valueOf(atOnce(make().sky(seen, strips)));
  expect(saved?.extras?.map(part => Buffer.from((part as Float32Array<ArrayBuffer>).buffer))).toEqual(fresh?.extras?.map(part => Buffer.from((part as Float32Array<ArrayBuffer>).buffer)));
  const redrawn = valueOf(atOnce(clouds.sky({ ...here, sharp: 0 })));
  expect(redrawn?.extras?.map(part => Buffer.from((part as Float32Array<ArrayBuffer>).buffer))).toEqual(sketch?.extras?.map(part => Buffer.from((part as Float32Array<ArrayBuffer>).buffer)));
});

// source: Mars from space was white (2 January 2027): a cold air of a hundredth of the pressure was given sheets of depth 9, for the page took its humidity at the pressure of mountains on Earth and its depth from no water at all
it('lays over a cold dry world no more cloud than its thin air has water for', () => {
  const gravityMS2 = 3.72, thinPa = 640, mixing = 1e-4;
  const thin = { at() {
    const column = profile(215, 0.95);
    return succeeded({ radiusM: 3.39e6, surfacePressurePa: thinPa, surfaceTemperatureK: 215, profile: { ...column, pressurePa: column.heightsM.map(z => thinPa * Math.exp(-z / 11000)), mixingRatio: column.heightsM.map(() => mixing) },
      sky: { sheets: [], storm: { intensity: 0 }, precipitation: { groundRateMmH: 0 } } });
  } } as unknown as Weather;
  const dry = { at: () => succeeded({ surfacePresent: false, surfaceLevelM: 0, stillLevelM: 0, bedHeightM: 0 }) } as unknown as Waters;
  const globe = valueOf(globeOf(thin, dry)), bare: SkyPlan = { ...plan, heaps: undefined, storms: undefined };
  const sky = atOnce(new SkyMaker(layerOf(), { globe, hours: 48, spinRadS: 7.09e-5, gravityMS2 }).make({ up: stormy, ahead: stormy, set: 0, sharp: 0, sun: stormy }, bare));
  const words = sky.sheets[1]!.words as Uint32Array, read = new DataView(words.buffer, words.byteOffset), depths: number[] = [];
  for (let at = 0; at < words.byteLength; at += 32) {
    const edge = (k: number) => fromHalf(read.getUint16(at + 2 * k, true)), dense = (k: number) => (read.getUint8(at + 12 + k) / 255 * 4.47) ** 4;
    const thick = [edge(1) - edge(0), edge(3) - edge(2), read.getUint8(at + 9) / 100, read.getUint8(at + 11) / 255 * 6.4];
    depths.push(thick.reduce((sum, km, k) => sum + dense(k) * km, 0));
  }
  // source: a fifth of the vapour as ice of 40 um, 3 W / (2 rho r), and a tenth for the rounding of the page's bytes
  const most = 1.1 * 1.5 * 0.2 * mixing * thinPa / gravityMS2 / (1000 * 40e-6);
  expect(Math.max(...depths)).toBeLessThan(most);
  expect(Math.max(...depths)).toBeGreaterThan(0);
}, 60000);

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

it('lays with a twin of a maker the sky that the maker itself lays, and leaves the maker as small as it was', () => {
  const globe = valueOf(globeOf(weather, waters)), seen = { up: stormy, ahead: stormy, set: 0, sharp: 0, sun: stormy };
  const { core, billows } = layerOf(), bytes = core.memory.buffer.byteLength, started = performance.now(), twin = sameState(loadWasm<Core>(wasmUrl), core), tookMs = performance.now() - started;
  const laid = (by: typeof core) => atOnce(new SkyMaker({ core: by, billows }, { globe, hours: 48, spinRadS: 7.29e-5, gravityMS2: 9.81 }).make(seen, plan));
  const sky = laid(twin);
  console.log('maker with its noise', bytes, 'bytes, a twin of it in ms', tookMs, 'after a sky', twin.memory.buffer.byteLength);
  expect(core.memory.buffer.byteLength).toBe(bytes);
  expect(twin.memory.buffer.byteLength).toBeGreaterThan(bytes);
  expect(sky).toEqual(laid(core));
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

it('traces only weather needed by a single page, with the same drift, spans and words across the meridian', () => {
  const globe = valueOf(globeOf(weather, waters));
  const world = { globe, hours: 51, spinRadS: 7.29e-5, gravityMS2: 9.81 };
  const up = unit([-1, 0.01, 0.1]), seen = { up, ahead: up, set: 3, sharp: 0, sun: stormy };
  const whole = { fineWide: 64, fineReachKm: Math.PI * radiusM / 1000, pages: [{ halfKm: 5000, size: 64, aheadKm: 0 }], depths: [] };
  const core = loadWasm<Core>(wasmUrl);
  const make = (by: Core) => atOnce(new SkyMaker({ core: by, billows: new Float32Array(4) }, world).make(seen, whole));
  let traced = 0;
  const page = make({ ...core, fine_page(...args) { traced = core.fine_page(...args); return traced; } });
  expect(traced).toBeGreaterThan(0);
  expect(traced).toBeLessThan(whole.fineWide ** 2 / 2);
  const full = make({ ...core, fine_page: () => core.fine_about(...up, whole.fineReachKm) });
  expect(page.flowKmH).toEqual(full.flowKmH);
  const bytes = (a: Uint32Array | Float32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  for (const field of ['words', 'spans'] as const) {
    expect(bytes(page.sheets[0]![field]).equals(bytes(full.sheets[0]![field]))).toBe(true);
  }
});

it('keeps every word and height across bands including the short last one', () => {
  const world = { globe: valueOf(globeOf(weather, waters)), hours: 51, spinRadS: 7.29e-5, gravityMS2: 9.81 };
  const seen = { up: stormy, ahead: stormy, set: 3, sharp: 0, sun: unit([-1, 0, 0]) };
  const page = { fineWide: 64, fineReachKm: Math.PI * radiusM / 1000, pages: [{ halfKm: 120, size: 72, aheadKm: 0 }] };
  const core = loadWasm<Core>(wasmUrl);
  const maker = new SkyMaker({ core, billows: new Float32Array(4) }, world);
  const full = atOnce(maker.make(seen, { ...page, depths: plan.depths })).sheets[0]!;
  const steps = maker.make(seen, { ...page, depths: [] });
  let step = steps.next(), yields = 0;
  while (!step.done) {
    yields++;
    step = steps.next();
  }
  expect(yields).toBeGreaterThan(3);
  const laid = step.value.sheets[0]!;
  expect(Buffer.from(laid.words.buffer).equals(Buffer.from(full.words.buffer))).toBe(true);
  expect(laid.spans).toEqual(full.spans);
});

it('traces the union once and joins four out-of-order bands to the one-hand page at both sizes', () => {
  const world = { globe: valueOf(globeOf(weather, waters)), hours: 51, spinRadS: 7.29e-5, gravityMS2: 9.81 };
  const fresh = () => loadWasm<Core>(wasmUrl);
  const up = unit([-1, 0.01, 0.1]), seen = { up, ahead: up, set: 3, sharp: 3, sun: stormy };
  const wide = 64, previous: Traces[] = [];
  const strips = Array.from({ length: AIR_STRIPS }, (_, i) => valueOf(atOnce(airStrip(weather, waters, i))));
  const globe = joinAir(strips, 'steady');
  expect(globe.history.length).toBe(1 + (7 + 6 * 9) * GLOBE_WIDE ** 2 / 2);
  const open = () => {
    const core = fresh();
    openGlobe(core, { ...world, globe }, wide);
    return core;
  };
  for (const size of [36, 72]) {
    const page = { size, halfKm: 5000, aheadKm: 0 };
    const parts = ranges(size, 4), core = open();
    const cells = parts.map(part => footprint(core, up, broadly(up), page, part));
    const needed = untraced(cells, previous, wide);
    if (previous.length) expect(needed.length).toBeLessThan(untraced(cells, [], wide).length);
    previous.push(atOnce(trace(core, needed)));
    expect(untraced(cells, previous, wide).length).toBe(0);
    const bands = parts.map(part => {
      const hand = open();
      useTraces(hand, previous);
      return atOnce(layRange(hand, up, page, part));
    });
    const joined = joinBands(core, up, page, bands.reverse());
    const one = atOnce(new SkyMaker({ core: fresh(), billows: new Float32Array(4) }, world).make(seen,
      { pages: [page], fineWide: wide, fineReachKm: Math.PI * 6371, depths: [] })).sheets[0]!;
    const packed = pageBlocks([one]);
    expect(joined.blockSide).toBe(packed.side);
    expect(Buffer.from(joined.words.buffer).equals(Buffer.from(packed.words.buffer))).toBe(true);
    expect(Buffer.from(joined.spans.buffer).equals(Buffer.from(one.spans.buffer))).toBe(true);
  }
}, 60000);

it('lays two pages and the depth toward the star from other hands as one hand lays them', () => {
  const world = { globe: joinAir(Array.from({ length: AIR_STRIPS }, (_, i) => valueOf(atOnce(airStrip(weather, waters, i)))), 'steady'), hours: 48, spinRadS: 7.29e-5, gravityMS2: 9.81 };
  const seen = { up: stormy, ahead: stormy, set: 2, sharp: 3, sun: stormy }, wide = 64;
  const two: SkyPlan = { fineWide: wide, fineReachKm: Math.PI * 6371, pages: [{ halfKm: 700, size: 48, aheadKm: 0, cutKm: 14 }, { halfKm: 1900, size: 40, aheadKm: 0 }], depths: [{ halfKm: 1900, cells: 24, levels: 6, topKm: 18, aheadKm: 0 }] };
  const open = () => { const core = loadWasm<Core>(wasmUrl); openGlobe(core, world, wide); return core; };
  const core = open(), cells = two.pages.flatMap(page => ranges(page.size, 2).map(range => footprint(core, stormy, broadly(stormy), page, range)));
  const traces = [atOnce(trace(core, untraced(cells, [], wide)))];
  const pages = two.pages.map(page => ({ size: page.size, bands: ranges(page.size, 2).map(range => {
    const hand = open();
    useTraces(hand, traces);
    return atOnce(layRange(hand, stormy, page, range));
  }) }));
  const fresh = () => new SkyMaker({ core: loadWasm<Core>(wasmUrl), billows: new Float32Array(4) }, world);
  const one = atOnce(fresh().make(seen, two)), many = atOnce(fresh().make(seen, two, { pages, flowKmH: one.flowKmH }));
  expect(many.sheets.map(({ spans }) => spans)).toEqual(one.sheets.map(({ spans }) => spans));
  expect(many.sheets.map(({ words }) => words)).toEqual(one.sheets.map(sheet => pageBlocks([sheet]).words));
  expect(many.vols!.map(({ depths }) => depths)).toEqual(one.vols!.map(({ depths }) => depths));
}, 60000);

it('opens the dated fields once for both sheets without laying any row or depth by hand', async () => {
  const { prepareSky } = await import('../../../../../../src/kinds/land/weather/sky/prepare');
  const { spanCount } = await import('../../../../../../src/kinds/land/weather/march/sky');
  const layer = layerOf(), globe = valueOf(globeOf(weather, waters));
  let opened = 0;
  const core = Object.create(layer.core);
  Object.defineProperty(core, 'sky', { value: (...args: Parameters<Core['sky']>) => { opened++; return layer.core.sky(...args); } });
  for (const name of ['lay', 'page_rows', 'packed', 'sunvol_build']) Object.defineProperty(core, name, { value: undefined });
  const made = valueOf(atOnce(prepareSky({ ...layer, core }, { globe, hours: 48, spinRadS: 0.00007, gravityMS2: 9.81 },
    { up: stormy, ahead: stormy, set: 0, sharp: 0, sun: stormy }, plan)));
  expect(opened).toBe(1);
  expect(made.record.extras).toHaveLength(1);
  const header = new Uint32Array((made.record.extras![0] as Float32Array).buffer);
  let first = 0;
  for (const [i, { size }] of plan.pages.entries()) {
    const at = (8 + 5 * i + 4) * 4, span = first + size ** 2 * 8;
    expect([...header.slice(at, at + 4)]).toEqual([first, span, size, 0]);
    first = span + spanCount(size);
  }
  expect(header[7]).toBe(first);
  expect(made.header).toBe(first + 32 ** 2 * 8 / 2);
  expect(made.grown.heaps?.reachKm).toBe(0.9 * plan.heaps!.halfKm);
});
