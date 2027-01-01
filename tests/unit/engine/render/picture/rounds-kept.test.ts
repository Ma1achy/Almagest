import { expect, it } from 'vitest';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene, type BodyShaderPart } from '../../../../../src/engine/render/picture/contract';
import { drawSplit } from './split';

const QUICK = 1, SLOW = 256, ROUNDS_WORD = 7, PIXEL_WORDS = 12, SIDE = 32;
const fire: BodyShaderPart = { id: 'fire', space: 'body', hookId: 7, spanFn: 'fire_span', goFn: 'fire_go', beginFn: 'fire_begin', readingFn: 'fire_reading', modules: [`
var<private> fire_met: u32;
var<private> fire_lot: f32;
fn fire_begin() { fire_met = 0u; }
fn fire_reading(reading: u32) -> u32 { return select(0u, fire_met, reading == 254u); }
fn fire_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f { fire_lot = seed; return vec2f(10.0, 20.0); }
fn fire_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let row = prim_data[primOff + 2u];
  let met = fire_lot < row.z;
  if (met) { fire_met = u32(row.y); }
  return VolumePart(vec3f(select(0.0, row.x / row.z, last && met)), vec3f(1.0), 1u);
}`] };
function sceneOf(light?: number, kind = QUICK, share = 1) {
  const scene = new LightScene({ width: SIDE, height: SIDE, focalPx: 28 }, visibleBands, valueOf(channelsOf(visibleBands)));
  if (light !== undefined) scene.add({ kind: 'custom-volume', address: 'fire', frame: 0, least: [-100, -100, -150], edge: 300, unitM: 1, hookId: 7, params: [light, kind, share, 0] });
  return scene;
}
const look = (scene: LightScene, clockRound: number, round = 0, sparse?: Float32Array) => drawSplit(scene, undefined, { deep: [], body: [fire], runs: 1, round, sparse, clockRound });
const lights = (pixels: Float32Array) => Array.from({ length: SIDE * SIDE }, (_, i) => pixels[PIXEL_WORDS * i]!);
const meanOf = (all: readonly number[]) => all.reduce((sum, x) => sum + x, 0) / all.length;
const lightOf = (pixels: Float32Array) => meanOf(lights(pixels));
function gathered(rounds: number, kind = QUICK, share = 1) {
  const pixels = look(sceneOf(1, kind, share), 1).slice(), words = new Uint32Array(pixels.buffer);
  for (let i = ROUNDS_WORD; i < words.length; i += PIXEL_WORDS) words[i] = words[i]! & ~0xff0000 | rounds << 16;
  return pixels;
}
// source: screen.gpu.ts, while the scene changes in every frame the round of the picture stays at 49
const go = (pixels: Float32Array, scene: LightScene, runs: boolean, rounds: number, from = 2) => { for (let n = 0; n < rounds; n++) pixels = look(scene, runs ? from + n : 0, 49, pixels); return pixels; };

it.runIf(able)('lets the light of a fire follow it within eleven rounds while the clock runs, however long the eye has stood', () => {
  const old = gathered(200);
  expect(lightOf(old)).toBeCloseTo(1, 5);
  expect(lightOf(go(old, sceneOf(2), true, 11))).toBeCloseTo(2 - 0.75 ** 11, 4);
  expect(lightOf(go(old, sceneOf(2), false, 11))).toBeLessThan(1.06);
  expect(lightOf(go(gathered(200, SLOW), sceneOf(2, SLOW), true, 1))).toBeCloseTo(1 + 1 / 32, 5);
}, 300000);

it.runIf(able)('lets a fire that has gone on fade as fast, and takes the plain mean again once the clock stands', () => {
  const old = gathered(200);
  expect(lightOf(go(old, sceneOf(), true, 11))).toBeCloseTo(0.75 ** 11, 4);
  const kept = go(old, sceneOf(1), true, 1);
  expect(lightOf(go(kept, sceneOf(2), false, 4))).toBeCloseTo(1.5, 4);
}, 300000);

it.runIf(able)('keeps the thin edge of a steady smoke as bright and as even from round to round, where one ray in ten meets it', () => {
  const scene = sceneOf(1, QUICK, 0.1), means: number[] = [], spreads: number[] = [];
  let pixels: Float32Array = gathered(200, QUICK, 0.1);
  for (let n = 0; n < 90; n++) {
    pixels = look(scene, 2 + n, 49, pixels);
    if (n < 30) continue;
    const all = lights(pixels), mean = meanOf(all);
    means.push(mean);
    spreads.push(Math.sqrt(meanOf(all.map(x => (x - mean) ** 2))));
  }
  console.info('thin edge', meanOf(means), Math.min(...means), Math.max(...means), 'spread', meanOf(spreads), Math.min(...spreads), Math.max(...spreads));
  expect(Math.abs(meanOf(means) - 1)).toBeLessThan(0.05);
  expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.3);
  expect(Math.max(...spreads) / Math.min(...spreads)).toBeLessThan(1.5);
  expect(meanOf(spreads)).toBeLessThan(1.5);
}, 300000);
