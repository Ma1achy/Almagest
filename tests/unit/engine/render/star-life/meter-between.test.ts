import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { petrovaShaders } from '../../../../../src/engine/render/star-life/shaders';

const COUNT = 256, PLACE = /let place = spread_place\([^;]*;/;
const entries = `
@group(1) @binding(0) var<storage, read> lights: array<f32>;
@group(1) @binding(1) var<storage, read_write> read_out: array<f32>;
@compute @workgroup_size(1)
fn meter_lights() {
  let halvings = petrova_halvings();
  var run = vec4u(0u);
  for (var i = 0u; i < ${COUNT}u; i++) { run = petrova_metered(run, lights[i], halvings); }
  petrova_count(run, halvings);
}
@compute @workgroup_size(1)
fn meter_reads() { read_out[0] = petrova_exposure(0.1, 1.0, 1e-4); read_out[1] = petrova_exposure(0.6, 1.0, 1e-4); }`;
const { look } = petrovaShaders(), exec = new WgslExec(new WgslParser().parse(look + entries)), byRank = new WgslExec(new WgslParser().parse(look.replace(PLACE, 'let place = 1.0 - (most - sum) / max(n, 1.0);') + entries));
const uniform = new Float32Array(1024);
function exposures(light: (i: number) => number, by = exec, size: [number, number] = [COUNT, 1]): number[] {
  const bins = new Uint32Array(1537), out = new Float32Array(2), lights = Float32Array.from({ length: COUNT }, (_, i) => light(i));
  uniform.set(size, 4 * 7);
  by.dispatchWorkgroups('meter_lights', [1, 1, 1], { 0: { 0: { uniform }, 2: bins }, 1: { 0: lights } });
  by.dispatchWorkgroups('meter_reads', [1, 1, 1], { 0: { 0: { uniform }, 7: bins }, 1: { 1: out } });
  return [...out].map(x => -Math.log2(x));
}
const scattered = (i: number) => (i * 0.6180339887) % 1;
const scenes: Readonly<Record<string, (i: number) => number>> = {
  'one even veil': () => 1, 'a veil before the sky': i => i < 100 ? 2 ** (2 * scattered(i)) : .01 * 2 ** scattered(i), 'sparks on a veil': i => i < 20 ? 50 : 2 ** (.3 * scattered(i)),
};
const greatest = (scene: (i: number) => number, by = exec, stops = 3) => {
  const RISE = .02;
  let was = exposures(scene, by), most = 0;
  for (let k = 1; k * RISE < stops; k++) { const now = exposures(i => scene(i) * 2 ** (k * RISE), by); most = Math.max(most, ...now.map((x, n) => Math.abs(x - was[n]! - RISE))); was = now; }
  return most;
};

it.each(Object.entries(scenes))('exposes light that rises through three stops without a step, %s', (name, scene) => {
  const most = greatest(scene);
  console.log(name, most.toFixed(4));
  expect(most).toBeLessThan(.02);
}, 110_000);

it('finds the steps of a meter that knows only how many pixels a bin holds', () => {
  expect(greatest(scenes['one even veil']!, byRank, .5)).toBeGreaterThan(.05);
});

it('keeps the exposure that the old meter gave light which fills its bins', () => {
  for (let k = 0; k < 20; k++) {
    const scene = (i: number) => 2 ** (6 * (i + .5) / COUNT - 2 + k * .037), now = exposures(scene), old = exposures(scene, byRank);
    for (const n of [0, 1]) expect(Math.abs(now[n]! - old[n]!)).toBeLessThan(.06);
  }
});

it('reads a picture of 8K as it reads a small one', () => {
  const scene = scenes['a veil before the sky']!, small = exposures(scene), large = exposures(scene, exec, [7680, 4320]);
  for (const n of [0, 1]) expect(Math.abs(large[n]! - small[n]!)).toBeLessThan(.02);
});
