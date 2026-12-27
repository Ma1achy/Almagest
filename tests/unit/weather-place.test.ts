import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { hillsAt, onward, placed, setFor, shareFor } from '../../src/kinds/weather/place';
import { reaches, ROOM, wordRooms } from '../../src/kinds/weather/columns/maps';
import { towardCode, volBytes } from '../../src/kinds/weather/march/toward';
import { marchWords, pictureCode, skyWords } from '../../src/kinds/weather/march/sky';
import oldWeather from '../../src/kinds/planet/living/shaders/old-weather.wgsl?raw';
import { MIRROR_KM, coarseOf, mapBytes, nextTiles, WIDER } from '../../src/kinds/weather/layer';
import { carried, type Eye } from '../../src/engine/body/weather-view';
import { fineAt, surfaceMap, TS, UL } from '../../src/kinds/weather/surface';
import { MAP } from '../../src/kinds/planet/living/weather';
import type { V3 } from '../../src/kinds/weather/march/sky';

it('has the pages of the old pictures at their heights', () => { expect([0.03, 9, 380, 25000].map(h => setFor(h).name)).toEqual(['ground-noon', 'plane', 'low-orbit', 'globe-full']); });
it('lets the hills sink with height, evenly, to none at the old low orbit', () => {
  expect([0, 0.03, 9, 60].map(hillsAt)).toEqual([1, 1, 1, 1]); expect(hillsAt(380)).toBeCloseTo(0, 9); expect(hillsAt(25000)).toBe(0);
  for (let h = 50; h < 420; h *= 1.01) { const step = hillsAt(h) - hillsAt(h * 1.01); expect(step).toBeGreaterThanOrEqual(0); expect(step).toBeLessThan(0.0085); }
});
it('has no step in the light over far hills on a way down', () => {
  // The march itself (ray_to) through the old Earth's air, without cloud, the sun 8 degrees up: toward one place 1.5 km high, from ever lower. Four rays with grains of their own, as a pixel has sixteen.
  const R = 6371, b = readFileSync(new URL('../../src/kinds/weather/worlds/first-earth-air.bin', import.meta.url)), air = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), code = pictureCode(), Z: V3 = [0, 0, 1];
  const main = `${code.slice(0, code.indexOf('@compute'))}`.replace(/@group\(0\) @binding\((8|9|10)\)[^\n]*\n/g, '').replace(/fn hold\([^\n]*\n/, '') + `\n@group(0) @binding(8) var<storage, read_write> told: array<f32>;\n@compute @workgroup_size(1) fn main() {
  let o = vec3f(0.0, 0.0, told[0]); let to = vec3f(told[1], 0.0, told[2]) - o; let d = normalize(to); let far = stops(o, d, 1.5, told[3]); told[7] = far;
  for (var i = 0u; i < 4u; i++) { let r = ray_to(o, d, 1e-3, fract(0.3 + f32(i) * 0.618034), far); told[4] += r.light.a.x / 4.0; told[5] += r.light.b.x / 4.0; told[6] += r.light.c.x / 4.0; } }`;
  const program = new WgslParser().parse(main), sun = Math.PI / 2 - 8 * Math.PI / 180, star: V3 = [Math.sin(sun), 0, Math.cos(sun)], sky = skyWords({ radiusKm: R, topKm: 19, hours: 48, eye: Z, flow: [0, 0, 0], sheets: [] }), way = marchWords({ radiusKm: R, eye: Z, star, quality: 1, vols: [] });
  // The second stretch is where the far hill goes down behind the planet's edge: steeper, so in finer steps. A step in the picture would stay as large.
  for (const [away, from, to, by] of [[1500, 520, 205, 1.12], [1500, 206, 198, 1.01], [550, 460, 48, 1.12]] as const) {
    const a = away / R, x = (R + 1.5) * Math.sin(a), z = (R + 1.5) * Math.cos(a) - R, seen: number[][] = [];
    const light = (h: number, share: number) => { const told = new Float32Array([h, x, z, share, 0, 0, 0, 0]); new WgslExec(program).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: new Float32Array(sky), 1: new Uint32Array(8), 2: new Float32Array(8), 3: new Float32Array(4), 4: new Float32Array(way), 5: air, 6: new Uint32Array(8), 7: new Float32Array(60), 8: told } }); return told; };
    // What the sinking of the hills adds to the light, over hills that stay: from all of it to nothing, with no step.
    for (let h = from; h > to; h /= by) { const a = light(h, hillsAt(h)), b = light(h, 1); seen.push([h, a[4]! / b[4]!, a[5]! / b[5]!, a[6]! / b[6]!]); }
    if (process.env.SHOW) console.log(seen.map(s => ['ROW', away, by, ...s.map(v => v.toFixed(4))].join(' ')).join('\n'));
    for (const c of [1, 2, 3]) { const step = seen.slice(1).map((s, i) => s[c]! - seen[i]![c]!); expect(Math.max(...step.map(Math.abs)), `${away} ${c}`).toBeLessThan(0.05); if (to < 60) expect(seen.at(-1)![c]).toBeCloseTo(1, 6); }
  }
}, 120000);
it('lays pages ahead of the eye, as far as they were', () => {
  const R = 6371, at: V3 = [1, 0, 0], p = placed(at, [-0.5, 0.6, 0.6], 380, R), away = (a: V3) => Math.acos(a[0] * at[0] + a[1] * at[1] + a[2] * at[2]) * R;
  expect(p.sheets.map(s => [s.half, s.size])).toEqual([[540, 3600], [1900, 2400]]); expect(away(p.sheets[0]!.c)).toBeCloseTo(440, 6); expect(away(p.vols[1]!.c)).toBeCloseTo(900, 6); expect(p.sheets[0]!.c[1]).toBeCloseTo(p.sheets[0]!.c[2], 12);
  expect(onward([0, 0, 1], [0, 0, -1])).toEqual([1, 0, 0]); onward(at, [-1, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo([0, 0, 1][i]!, 12));
});
it('makes the maps as large as the room lets them, in whole blocks', () => {
  for (const h of [0.03, 9, 380, 25000]) { const s = shareFor(h, 256 * 2 ** 20), p = placed([1, 0, 0], [-1, 0, 0], h, 6371, s); expect(p.sheets.reduce((t, x) => t + 32 * x.size ** 2, 0)).toBeLessThanOrEqual(257 * 2 ** 20); for (const x of p.sheets) expect(x.size % 8).toBe(0); }
  expect(shareFor(9, 1e12)).toBe(1);
});
it('sends fewer tiles after a slow frame at once, and more only step by step', () => {
  expect(nextTiles(40, 48)).toBe(10); expect(nextTiles(40, 1000)).toBe(10); expect(nextTiles(1, 500)).toBe(1); expect(nextTiles(8, 5)).toBe(10); expect(nextTiles(256, 1)).toBe(256);
});
it('gives the trace the sea of the old climate at the right place, turned to its axes', () => {
  // Cold north of 60 degrees; wind only between longitudes 60 and 120 of the old axes, which are 60 to 120 west here.
  const wide = 128, high = 64, fine = new Float32Array(wide * high * 37); for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) { const o = (y * wide + x) * 37, la = 90 - 180 * (y + 0.5) / high, lo = 360 * (x + 0.5) / wide - 180; fine[o + TS] = la > 60 ? 250 : 300; fine[o + UL] = lo > 60 && lo < 120 ? 6 : 0; fine[o + UL + 1] = lo > 60 && lo < 120 ? 8 : 0; }
  expect(fineAt(fine, wide, [0, 1, 0], UL + 1)).toBeCloseTo(8, 5);
  const m = surfaceMap(fine, wide, 6371), [W, H] = MAP, at = (lon: number, z: number) => 4 * (Math.floor((z + 1) / 2 * H) * W + Math.floor((lon / 360 + 0.5) * W)), two = 4 * W * H;
  expect(m[two + at(-90, 0.1) + 2]! / 255 * 40).toBeCloseTo(10, 0); expect(m[two + at(90, 0.1) + 2]).toBe(0); expect(m[at(0, 0.97) + 3]).toBe(255); expect(m[at(0, 0.97)]).toBe(0); expect(m[at(0, 0.3)]).toBe(255); expect(m[at(0, 0.3) + 3]).toBe(0); expect(m[two + at(0, 0.3)]! / 255 * 400).toBeCloseTo(300, 0);
});
const eye = (at: V3, altKm: number, right: V3, down: V3, back: V3): Eye => ({ at, altKm, axes: [right, down, back], focalPx: 800, width: 1600, height: 1000, star: [1, 0, 0], shares: [] });
it('makes the picture of a moving view smaller and wider', () => { const c = coarseOf(eye([1, 0, 0], 10, [0, 1, 0], [0, 0, -1], [1, 0, 0])); expect([c.width, c.height]).toEqual([400, 250]); expect(c.width / c.focalPx).toBeCloseTo(WIDER * 1600 / 800, 10); });
it('carries a picture to the eye of now: a place falls on the pixel where the old eye saw it', () => {
  const R = 6371, was = eye([1, 0, 0], 10, [0, 1, 0], [0, 0, -1], [1, 0, 0]), a = 0.3, l = Math.hypot(1, 0.001), now = eye([1 / l, 0.001 / l, 0], 12, [-Math.sin(a), Math.cos(a), 0], [0, 0, -1], [Math.cos(a), Math.sin(a), 0]), c = carried(was, now, R);
  const place: V3 = [R + 2, 3, 1.5], on = (e: Eye) => { const q = place.map((x, i) => x - e.at[i]! * (R + e.altKm)); return e.axes.map(v => v[0] * q[0]! + v[1] * q[1]! + v[2] * q[2]!); };
  // As old_spot of old-weather.wgsl does it, from the place on the axes of now.
  const p = on(now), q = p.map((x, i) => x - c.moved[i]!), got = c.axes.map(v => v[0] * q[0]! + v[1] * q[1]! + v[2] * q[2]!); on(was).forEach((x, i) => expect(got[i]).toBeCloseTo(x, 6));
  expect(carried(was, was, R).moved.every(x => Math.abs(x) < 1e-12)).toBe(true);
});
it('spreads the maps over three buffers that every device can bind, by what the machine has', () => {
  expect(wordRooms(300 * 2 ** 20).map(x => x / 2 ** 20)).toEqual([128, 128, 44]); expect(wordRooms(1000)).toEqual([1000, 32, 32]); expect(() => wordRooms(3 * ROOM + 32)).toThrow('three'); expect(ROOM / 4).toBe(33554432);
  expect([1.5, 4, 0.5].map(g => mapBytes(g * 2 ** 30) / 2 ** 20)).toEqual([128, 384, 128]);
  for (const h of [0.03, 9, 380, 25000]) { const b = mapBytes(4 * 2 ** 30), p = placed([1, 0, 0], [-1, 0, 0], h, 6371, shareFor(h, b)); expect(p.sheets.reduce((t, x) => t + 32 * x.size ** 2, 0)).toBeLessThanOrEqual(b); }
});
it('binds nothing larger than every device can, and no more buffers', () => {
  for (const h of [0.03, 9, 380, 25000]) for (const v of placed([1, 0, 0], [-1, 0, 0], h, 6371).vols) expect(volBytes(v), `star depth at ${h} km`).toBeLessThanOrEqual(ROOM);
  for (const code of [pictureCode(), towardCode()]) expect([...code.replace(/\/\/.*$/gm, '').matchAll(/var<storage/g)].length).toBeLessThanOrEqual(8);
});
it('asks the core for a hurricane where one may reach a tile, and nowhere else', () => {
  const page = { c: [1, 0, 0] as V3, half: 1200, size: 1200 }, at = (km: number) => ({ c: [Math.cos(km / 6371), Math.sin(km / 6371), 0] as V3, reachKm: 300 });
  // The tile at the page's right edge has its middle some 1,130 km from the page's.
  expect(reaches(at(1130), page, 6371, 1072, 536)).toBe(true); expect(reaches(at(800), page, 6371, 1072, 536)).toBe(true); expect(reaches(at(0), page, 6371, 1072, 536)).toBe(false); expect(reaches(at(0), page, 6371, 536, 536)).toBe(true);
});
it('draws the sky for the water at the height where the water reads it, and lays new maps there', () => {
  expect(Number(oldWeather.match(/OLD_SEA_M = ([\d.]+)/)![1])).toBe(1000 * MIRROR_KM); expect(setFor(MIRROR_KM - 1e-6).name).not.toBe(setFor(MIRROR_KM).name);
});
