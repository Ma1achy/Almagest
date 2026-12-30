import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WATER_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { dropPhase } from '../../../../../src/engine/render/light/sky/drops';
import { loadWasm } from '../../../helpers/wasm';

interface Maker {
  memory: WebAssembly.Memory;
  room(n: number): number;
  light_table(kind: number): number;
  air_room(n: number): number;
  air_ice(radiusRad: number, samples: number): number;
  air_open(nodes: number, angles: number, order: number): number;
  air_cells(index: number, width: number, height: number, cellM: number, layerM: number, sea: number): number;
  air_rays(index: number, heightM: number, pixelRad: number, disc: number, paths: number, seed: number): number;
  air_surface(index: number, heightM: number): number;
}

const maker = () => loadWasm<Maker>(new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url));
function install(core: Maker, data: Float32Array, kind = 0): number {
  const at = core.room(data.length);
  new Float32Array(core.memory.buffer, at, data.length).set(data);
  return core.light_table(kind);
}

function compactAir(): Float32Array {
  const bytes = readFileSync(new URL('../../../../fixtures/weather/whole-earth-air.bin', import.meta.url));
  const raw = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const [bands, heights, angles, scatter, absorb, levels] = new Uint32Array(bytes.buffer, bytes.byteOffset, 6);
  const out = [...raw.slice(0, 10)];
  let offset = out.length;
  function copy(n: number, count = n, scale = 1) {
    out.push(...raw.slice(offset, offset + count).map(v => v * scale));
    offset += n;
  }
  const vector = () => copy(bands!, 4);
  for (let i = 0; i < 4; i++) vector();
  copy(heights! + levels!);
  copy(3 * bands!, 12, bands! / 4);
  for (let i = 0; i < absorb!; i++) { copy(heights!); vector(); }
  for (let i = 0; i < scatter!; i++) {
    copy(heights!);
    for (let j = 0; j < angles! + 2; j++) vector();
  }
  expect(offset).toBe(raw.length);
  const data = Float32Array.from(out);
  new Uint32Array(data.buffer)[0] = 4;
  return data;
}

it('accepts the four physical bands once and refuses a truncated profile', () => {
  const core = maker(), air = compactAir();
  expect(install(core, air)).toBe(0);
  expect(install(core, air.subarray(0, air.length - 1))).toBe(-4);
});

it('carries light through the same sky, ground and cloud at every height and checks against traced paths', () => {
  const core = maker();
  const air = compactAir();
  expect(install(core, air)).toBe(0);
  const bytes = readFileSync(new URL('../../../../fixtures/weather/whole-drops.bin', import.meta.url));
  expect(install(core, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), 1)).toBe(0);
  function put(row: number[]) {
    const at = core.air_room(row.length);
    new Float32Array(core.memory.buffer, at, row.length).set(row);
    return () => Array.from(new Float32Array(core.memory.buffer, at, row.length));
  }
  const stats = put([0, 1, 1, air[8]!, ...air.slice(14, 18)]);
  const index = core.air_open(12, 4, 2);
  expect(index).toBeGreaterThanOrEqual(0);
  expect(stats()[0]).toBeGreaterThan(1);
  function ray(heightM: number, y: number, z: number, paths = 0) {
    const read = put([0, y, z, 0, 0, 0, 0, 0]);
    expect(core.air_rays(index, heightM, 0.001, 0, paths, 19)).toBe(0);
    return read();
  }
  const clear = ray(2, 0, 1);
  expect(clear[0]).toBeGreaterThan(clear[3]!);
  expect(clear[4]).toBeLessThan(clear[7]!);
  expect(ray(400000, 0, 1)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  const limb = ray(400000, 1, -0.35);
  expect(limb[0]).toBeGreaterThan(0);
  expect(limb[4]).toBeGreaterThan(0);
  const grid = new Array<number>(8 * 8 * (1 + 4 * 4)).fill(0);
  grid.fill(1, 128, 192);
  put(grid);
  expect(core.air_cells(index, 8, 4, 500, 250, 0)).toBe(0);
  const cloudy = ray(2, 0, 1);
  expect(cloudy[4]).toBeLessThan(clear[4]!);
  const comparison = ray(2, 0, 1, 4096);
  expect(ray(2, 0, 1, 4096)).toEqual(comparison);
  for (let i = 0; i < 4; i++) {
    const relative = comparison[i]! / comparison[i + 4]! - 1;
    expect(Math.abs(relative), JSON.stringify(comparison)).toBeLessThan(0.25);
  }
}, 120000);

it('forms the inner ice halo at the minimum deviation of hexagonal crystals', () => {
  const core = maker(), air = compactAir();
  const length = 4 * 1025, at = core.air_room(length);
  new Float32Array(core.memory.buffer, at, length).set(air.subarray(10, 14));
  expect(core.air_ice(air[8]!, 65536)).toBe(0);
  const phase = new Float32Array(core.memory.buffer, at, length);
  const red = (deg: number) => phase[4 * (1 + Math.round(Math.sqrt(deg / 180) * 1023)) + 3]!;
  expect(red(22.2)).toBeGreaterThan(red(20));
  expect(red(22.2)).toBeGreaterThan(red(26));
});

it('carries a supplied oxygen line through the dark column without a solar source', () => {
  const core = maker(), air = compactAir();
  air[9] = 4.8e-5;
  expect(install(core, air)).toBe(0);
  const bytes = readFileSync(new URL('../../../../fixtures/weather/whole-drops.bin', import.meta.url));
  expect(install(core, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), 1)).toBe(0);
  const at = core.air_room(8);
  const row = () => new Float32Array(core.memory.buffer, at, 8);
  row().set([0, 0, -1, air[8]!, 0, 0, 0, 0]);
  const index = core.air_open(6, 2, 2);
  expect(index).toBeGreaterThanOrEqual(0);
  row().set([0, 0, 1]);
  expect(core.air_rays(index, 0, 0.001, 0, 0, 0)).toBe(0);
  expect(row()[2]).toBeGreaterThan(0);
}, 30000);

it('preserves the shadow on ground, cloud and haze when one beam is split between lamps', () => {
  const core = maker(), air = compactAir();
  expect(install(core, air)).toBe(0);
  const bytes = readFileSync(new URL('../../../../fixtures/weather/whole-drops.bin', import.meta.url));
  expect(install(core, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), 1)).toBe(0);
  const grid = new Float32Array(64 * 17);
  grid.fill(8, 128, 192);
  grid.fill(0.5, 576, 640);
  function put(data: Float32Array) {
    const at = core.air_room(data.length);
    new Float32Array(core.memory.buffer, at, data.length).set(data);
    return () => new Float32Array(core.memory.buffer, at, data.length).slice();
  }
  function compare(count: number) {
    const flux = air.slice(14, 18).map(v => v / count);
    put(Float32Array.from(Array.from({ length: count }, () => [0, 1, 1, air[8]!, ...flux]).flat()));
    const index = core.air_open(6, 2, 2);
    expect(index).toBeGreaterThanOrEqual(0);
    put(grid);
    expect(core.air_cells(index, 8, 4, 500, 250, 0)).toBe(0);
    const row = put(Float32Array.of(0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0));
    expect(core.air_rays(index, 100, 0.001, 0, 0, 0)).toBe(0);
    return row();
  }
  const one = compare(1), two = compare(2);
  for (const i of [0, 1, 2, 3, 8, 9, 10, 11]) expect(two[i]! / one[i]!).toBeCloseTo(1, 4);
}, 60000);

it('resolves the coloured glory rings on a thick 9 um drop sheet without step stripes', () => {
  const core = maker(), air = compactAir();
  expect(install(core, air)).toBe(0);
  const drops = readFileSync(new URL('../../../../fixtures/weather/whole-drops.bin', import.meta.url));
  expect(install(core, new Float32Array(drops.buffer, drops.byteOffset, drops.byteLength / 4), 1)).toBe(0);
  const el = 52 * Math.PI / 180;
  const sun = [0, -Math.cos(el), Math.sin(el)];
  let at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([...sun, air[8]!, ...air.slice(14, 18)]);
  const index = core.air_open(12, 4, 2);
  expect(index).toBeGreaterThanOrEqual(0);
  const side = 16, plane = side * side, volume = plane * side;
  const grid = new Float32Array(plane + 4 * volume);
  for (let k = 2; k <= 5; k++) grid.fill(8, plane + k * plane, plane + (k + 1) * plane);
  at = core.air_room(grid.length);
  new Float32Array(core.memory.buffer, at, grid.length).set(grid);
  expect(core.air_cells(index, side, side, 500, 250, 0)).toBe(0);
  const sample = (deg: number) => {
    const a = deg * Math.PI / 180;
    const d = [Math.sin(a), -sun[1]! * Math.cos(a), -sun[2]! * Math.cos(a)];
    const ptr = core.air_room(8);
    new Float32Array(core.memory.buffer, ptr, 8).set([...d, 0, 0, 0, 0, 0]);
    expect(core.air_rays(index, 4600, 0.0005, 0, 0, 1)).toBe(0);
    return Array.from(new Float32Array(core.memory.buffer, ptr, 4));
  };
  const trough = sample(0.75), blueRing = sample(1.25), redRing = sample(2.25), outside = sample(4.0);
  expect(blueRing[0]).toBeGreaterThan(trough[0]!);
  expect(redRing[3]! / redRing[0]!).toBeGreaterThan(blueRing[3]! / blueRing[0]! * 1.04);
  expect(redRing[3]! / redRing[0]!).toBeGreaterThan(outside[3]! / outside[0]! * 1.03);
}, 30000);

it('forms a primary rainbow arc in rain with red outside blue and a dark band outside', () => {
  const core = maker(), air = compactAir();
  expect(install(core, air)).toBe(0);
  const drops = readFileSync(new URL('../../../../fixtures/weather/whole-drops.bin', import.meta.url));
  expect(install(core, new Float32Array(drops.buffer, drops.byteOffset, drops.byteLength / 4), 1)).toBe(0);
  const rain = dropPhase({ radiusUm: 320, variance: 0.02, samples: 64, refractiveIndex: WATER_VAPOUR.refractiveIndex }, air[8]!);
  expect(install(core, rain, 3)).toBe(0);
  const el = 14 * Math.PI / 180;
  const sun = [0, Math.cos(el), Math.sin(el)];
  let at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([...sun, air[8]!, ...air.slice(14, 18)]);
  const index = core.air_open(12, 4, 2);
  expect(index).toBeGreaterThanOrEqual(0);
  const side = 16, plane = side * side, volume = plane * side;
  const grid = new Float32Array(plane + 4 * volume);
  for (let k = 0; k < 8; k++) grid.fill(0.25, plane + 3 * volume + k * plane, plane + 3 * volume + (k + 1) * plane);
  at = core.air_room(grid.length);
  new Float32Array(core.memory.buffer, at, grid.length).set(grid);
  expect(core.air_cells(index, side, side, 500, 250, 0)).toBe(0);
  const angles = Array.from({ length: 19 }, (_, i) => 134 + i * 0.5);
  const baseRows = new Float32Array(angles.length * 8);
  angles.forEach((deg, i) => {
    const theta = deg * Math.PI / 180;
    const b = Math.cos(theta), s = Math.sin(theta);
    const u0 = [0, -Math.sin(el), Math.cos(el)];
    const d = [s * 0.6, sun[1]! * b + u0[1]! * s * 0.8, sun[2]! * b + u0[2]! * s * 0.8];
    baseRows.set(d, i * 8);
  });
  at = core.air_room(baseRows.length);
  new Float32Array(core.memory.buffer, at, baseRows.length).set(baseRows);
  expect(core.air_rays(index, 50, 0.001, 0, 0, 1)).toBe(0);
  const out = new Float32Array(core.memory.buffer, at, baseRows.length).slice();
  const red = angles.map((_, i) => out[8 * i + 3]!);
  const blue = angles.map((_, i) => out[8 * i]!);
  const peakOf = (values: number[]) => angles[values.indexOf(Math.max(...values))]!;
  const redPeak = peakOf(red), bluePeak = peakOf(blue);
  expect(redPeak).toBeGreaterThanOrEqual(137);
  expect(redPeak).toBeLessThanOrEqual(139.5);
  expect(bluePeak).toBeGreaterThan(redPeak);
  expect(Math.max(...red)).toBeGreaterThan(red[0]! * 1.15);
}, 30000);

it('forms a diffraction corona, green-flash dispersion, smooth dense mist, safe floor height and night starlight', () => {
  const core = maker(), air = compactAir();
  expect(install(core, air)).toBe(0);
  const fine = dropPhase({ radiusUm: 5, variance: 0.02, samples: 96, refractiveIndex: WATER_VAPOUR.refractiveIndex }, 0.002);
  expect(install(core, fine, 1)).toBe(0);
  const coronaEl = 45 * Math.PI / 180;
  let at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([0, Math.cos(coronaEl), Math.sin(coronaEl), 0.002, ...air.slice(14, 18)]);
  const coronaIndex = core.air_open(12, 4, 2);
  expect(coronaIndex).toBeGreaterThanOrEqual(0);
  const side = 16, plane = side * side, volume = plane * side;
  const grid = new Float32Array(plane + 4 * volume);
  grid.fill(0.4, plane + 2 * plane, plane + 3 * plane);
  at = core.air_room(grid.length);
  new Float32Array(core.memory.buffer, at, grid.length).set(grid);
  expect(core.air_cells(coronaIndex, side, side, 500, 250, 0)).toBe(0);
  const coronaDeg = Array.from({ length: 16 }, (_, i) => 1 + i * 0.5);
  const coronaRays = new Float32Array(coronaDeg.length * 8);
  coronaDeg.forEach((deg, i) => {
    const a = deg * Math.PI / 180;
    coronaRays.set([Math.sin(a), Math.cos(coronaEl) * Math.cos(a), Math.sin(coronaEl) * Math.cos(a)], i * 8);
  });
  at = core.air_room(coronaRays.length);
  new Float32Array(core.memory.buffer, at, coronaRays.length).set(coronaRays);
  expect(core.air_rays(coronaIndex, 50, 0.001, 0, 0, 1)).toBe(0);
  const coronaOut = new Float32Array(core.memory.buffer, at, coronaRays.length).slice();
  const ratios = coronaDeg.map((_, i) => coronaOut[8 * i + 3]! / coronaOut[8 * i]!);
  expect(Math.max(...ratios) / Math.min(...ratios)).toBeGreaterThan(1.25);

  const mistGrid = new Float32Array(plane + 4 * volume);
  for (let y = 6; y <= 9; y++) for (let x = 6; x <= 9; x++) mistGrid[y * side + x] = 80;
  for (let k = 0; k < 3; k++) mistGrid.fill(0.08, plane + 2 * volume + k * plane, plane + 2 * volume + (k + 1) * plane);
  at = core.air_room(mistGrid.length);
  new Float32Array(core.memory.buffer, at, mistGrid.length).set(mistGrid);
  expect(core.air_cells(coronaIndex, side, side, 500, 125, 0)).toBe(0);
  const up = new Float32Array([0, 0, 1, 0, 0, 0, 0, 0]);
  at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set(up);
  expect(core.air_rays(coronaIndex, 50, 0.001, 0, 0, 1)).toBe(0);
  const zenith = new Float32Array(core.memory.buffer, at, 8).slice();
  expect(zenith[4]).toBeGreaterThan(0.5);
  expect(zenith[0]).toBeGreaterThan(zenith[3]!);

  const sweep = new Float32Array(76 * 8);
  for (let i = 0; i < 76; i++) {
    const a = (1 + i * 0.25) * Math.PI / 180;
    sweep.set([Math.cos(a), 0, Math.sin(a)], i * 8);
  }
  at = core.air_room(sweep.length);
  new Float32Array(core.memory.buffer, at, sweep.length).set(sweep);
  expect(core.air_rays(coronaIndex, 50, 0.001, 0, 0, 1)).toBe(0);
  const mistOut = new Float32Array(core.memory.buffer, at, sweep.length).slice();
  let maxKink = 0;
  for (let i = 1; i < 75; i++) {
    const a = mistOut[8 * (i - 1) + 2]!, b = mistOut[8 * i + 2]!, c = mistOut[8 * (i + 1) + 2]!;
    maxKink = Math.max(maxKink, Math.abs(b - 0.5 * (a + c)) / Math.max(b, 1e-6));
  }
  expect(maxKink).toBeLessThan(0.015);

  const setEl = -0.52 * Math.PI / 180;
  at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([0, Math.cos(setEl), Math.sin(setEl), air[8]!, ...air.slice(14, 18)]);
  const flashIndex = core.air_open(24, 4, 2);
  expect(flashIndex).toBeGreaterThanOrEqual(0);
  const flashRays = new Float32Array(60 * 8);
  for (let i = 0; i < 60; i++) {
    const a = (-0.05 + i * 0.01) * Math.PI / 180;
    flashRays.set([0, Math.cos(a), Math.sin(a)], i * 8);
  }
  at = core.air_room(flashRays.length);
  new Float32Array(core.memory.buffer, at, flashRays.length).set(flashRays);
  expect(core.air_rays(flashIndex, 25, 0.0001, 1, 0, 1)).toBe(0);
  const flashOut = new Float32Array(core.memory.buffer, at, flashRays.length).slice();
  let topRed = -1, topGreen = -1;
  for (let i = 0; i < 60; i++) {
    if (flashOut[8 * i + 3]! > 200) topRed = i;
    if (flashOut[8 * i + 2]! > 200) topGreen = i;
  }
  expect(topRed).toBeGreaterThan(0);
  expect(topGreen).toBeGreaterThan(topRed);
  expect(flashOut[8 * topGreen + 2]! / flashOut[8 * topGreen + 3]!).toBeGreaterThan(10);

  at = core.air_room(12);
  new Float32Array(core.memory.buffer, at, 12).set([0, 0, -1, air[8]!, 0, 0, 0, 0, 0.02, 0.02, 0.02, 0.02]);
  const nightIndex = core.air_open(6, 2, 2);
  expect(nightIndex).toBeGreaterThanOrEqual(0);
  at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([0, 0, 1, 0, 0, 0, 0, 0]);
  expect(core.air_rays(nightIndex, 0, 0.001, 0, 0, 0)).toBe(0);
  const darkSky = new Float32Array(core.memory.buffer, at, 8).slice();
  expect(darkSky[2]).toBeGreaterThan(0.01);
}, 60000);

it('keeps sky smooth across the cell box exit at dusk and reports surface direct and twilight irradiance', () => {
  const core = maker(), air = compactAir();
  expect(install(core, air)).toBe(0);
  const drops = readFileSync(new URL('../../../../fixtures/weather/whole-drops.bin', import.meta.url));
  expect(install(core, new Float32Array(drops.buffer, drops.byteOffset, drops.byteLength / 4), 1)).toBe(0);
  const side = 16, plane = side * side, volume = plane * side;
  const grid = new Float32Array(plane + 4 * volume);
  for (let k = 0; k < 6; k++) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const edge = Math.max(Math.abs(i + 0.5 - 8), Math.abs(j + 0.5 - 8)) / 8;
    const t = Math.max(0, Math.min(1, (0.9375 - edge) / (0.9375 - 0.6875)));
    grid[plane + 2 * volume + k * plane + j * side + i] = 0.05 * t * t * (3 - 2 * t);
  }
  let at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([0.88, 0.46, -0.05, air[8]!, ...air.slice(14, 18)]);
  const duskIndex = core.air_open(12, 4, 2);
  expect(duskIndex).toBeGreaterThanOrEqual(0);
  at = core.air_room(grid.length);
  new Float32Array(core.memory.buffer, at, grid.length).set(grid);
  expect(core.air_cells(duskIndex, side, side, 500, 500, 0)).toBe(0);
  const count = 240, rays = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) rays.set([1, i / count * 0.65, 0.08], i * 8);
  at = core.air_room(rays.length);
  new Float32Array(core.memory.buffer, at, rays.length).set(rays);
  expect(core.air_rays(duskIndex, 50, 0.001, 0, 0, 1)).toBe(0);
  const out = new Float32Array(core.memory.buffer, at, rays.length).slice();
  let maxKink = 0;
  for (let i = 1; i < count - 1; i++) {
    const a = out[8 * (i - 1) + 2]!, b = out[8 * i + 2]!, c = out[8 * (i + 1) + 2]!;
    maxKink = Math.max(maxKink, Math.abs(b - 0.5 * (a + c)) / Math.max(b, 1e-6));
  }
  expect(maxKink).toBeLessThan(0.002);

  at = core.air_room(12);
  expect(core.air_surface(duskIndex, 0)).toBe(0);
  const duskSurface = new Float32Array(core.memory.buffer, at, 12).slice();
  expect(duskSurface[4]).toBe(0);
  expect(duskSurface[8]).toBeGreaterThan(0);
  expect(duskSurface[8]).toBeGreaterThan(duskSurface[11]!);

  at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([0, 0.2, 0.98, air[8]!, ...air.slice(14, 18)]);
  const dayIndex = core.air_open(12, 4, 2);
  expect(dayIndex).toBeGreaterThanOrEqual(0);
  at = core.air_room(12);
  expect(core.air_surface(dayIndex, 0)).toBe(0);
  const daySurface = new Float32Array(core.memory.buffer, at, 12).slice();
  expect(daySurface[6]).toBeGreaterThan(500);
  expect(daySurface[8]).toBeGreaterThan(daySurface[11]!);
  expect(core.air_surface(dayIndex, -1)).toBeLessThan(0);
}, 60000);
