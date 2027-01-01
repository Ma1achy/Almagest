import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { packBridgeParams } from '../../../../../../src/engine/render/camera/picture-layout';
import { pictureBridgeSource } from '../../../../../../src/engine/render/camera/picture-chain.gpu';
import { lightBelow, METER_WORDS, readMeter, readingOf, type MeterReading } from '../../../../../../src/engine/render/camera/meter/histogram';
import { builtInInstrumentRecords } from '../../../../../../src/engine/render/camera/capture/presets';

const SIDE = 16, ideal = builtInInstrumentRecords().ideal!;
const params = packBridgeParams(ideal, { lensAndStars: false }, { width: SIDE, height: SIDE, stride: SIDE, alreadySrgb: false, refGreyCdM2: 300 });
new Float32Array(params, 16, 12).set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
const exec = new WgslExec(new WgslParser().parse(pictureBridgeSource));
function seen(light: (i: number) => number, awayM: (i: number) => number, keepsPlaces = true): MeterReading {
  const samples = new Float32Array(SIDE * SIDE * 12), words = new Uint32Array(METER_WORDS);
  for (let i = 0; i < SIDE * SIDE; i++) { samples.fill(light(i), 12 * i, 12 * i + 3); samples[12 * i + 3] = awayM(i); }
  exec.dispatchWorkgroups('unpack_radiance', [SIDE / 8, SIDE / 8, 1], { 0: { 0: { uniform: new Uint32Array(params) }, 1: samples, 2: new Float32Array(SIDE * SIDE * 4), 3: words, 4: new Float32Array(SIDE * SIDE * 4) } });
  if (!keepsPlaces) for (const [counts, sums, squares, bins] of [[0, 324, 580, 256], [260, 836, 900, 64]] as const) for (let bin = 0; bin < bins; bin++) { words[sums + bin] = words[counts + bin]! * 63.5; words[squares + bin] = words[counts + bin]! * 63.5 ** 2; }
  return readMeter(words, SIDE * SIDE);
}
const scattered = (i: number) => (i * 0.6180339887) % 1;
const scenes: Readonly<Record<string, (i: number) => number>> = {
  'one even wall': () => 1,
  'ground, sky and a lamp': i => i < 160 ? .1 * 2 ** scattered(i) : i < 250 ? .8 * 2 ** (.2 * scattered(i)) : 300,
};
const values = (reading: MeterReading) => [reading.meanCdM2, reading.usualCdM2, reading.meteredCdM2, lightBelow(reading, .25), lightBelow(reading, .6), reading.subjectM].map(Math.log2);
const RISE = .03, FROM = -5;
function greatest(scene: (i: number) => number, keepsPlaces = true, stops = 4): { light: number; away: number } {
  const at = (k: number) => values(seen(i => scene(i) * 2 ** (FROM + k * RISE), i => scene(i) * 2 ** (k * RISE), keepsPlaces));
  let was = at(0), light = 0, away = 0;
  for (let k = 1; k * RISE < stops; k++) {
    const now = at(k), steps = now.map((x, n) => Math.abs(x - was[n]! - RISE));
    light = Math.max(light, ...steps.slice(0, 5));
    away = Math.max(away, steps[5]!);
    was = now;
  }
  return { light, away };
}

it.each(Object.entries(scenes))('reads light and distance that rise through four stops without a step, %s', (name, scene) => {
  const { light, away } = greatest(scene);
  console.log(name, light.toFixed(4), away.toFixed(4));
  expect(light).toBeLessThan(.01);
  expect(away).toBeLessThan(.05);
}, 110_000);

it('finds the steps of a meter that reads each bin in its middle', () => {
  const { light, away } = greatest(scenes['one even wall']!, false, 1);
  expect(light).toBeGreaterThan(.08);
  expect(away).toBeGreaterThan(.4);
});

it('takes light told as numbers as it takes the light of a picture', () => {
  const scene = scenes['ground, sky and a lamp']!, lights = Array.from({ length: SIDE * SIDE }, (_, i) => scene(i)), told = values(readingOf(lights)), drawn = values(seen(scene, () => 1));
  for (let n = 0; n < 5; n++) expect(told[n]).toBeCloseTo(drawn[n]!, 3);
});
