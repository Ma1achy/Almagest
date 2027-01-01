import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { add, scale, type Vector3 } from '../../../../src/core/math/vec';
import { radiance } from '../../../../src/core/physics/light/planck';
import latticeWgsl from '../../../../src/core/random/lattice.wgsl?raw';
import phaseWgsl from '../../../../src/engine/render/shaders/phase.wgsl?raw';
import noiseWgsl from '../../../../src/kinds/built/noise.wgsl?raw';
import plumeWgsl from '../../../../src/kinds/built/plume/plume.wgsl?raw';
import { PLUME_CONSTANTS, plumeRows, warmthRows } from '../../../../src/kinds/built/plume/rows';
import { SEEN } from '../../../../src/makers/built/made/bright';
import { PICTURES } from '../../../../src/makers/built/made/pictures';
import { burningAt, plumesOfLine, type Plume } from '../../../../src/makers/built/made/plumes/plume';
import { writtenBurners, writtenLines, writtenSmokes } from '../../../../src/makers/built/made/plumes/write';
import { able, runNative } from '../../helpers/native';

// source: rust band.rs, sunlight at its three wavelengths, sent back by a white wall
const sunWm2 = [0.61, 0.55, 0.465].map(um => 6.794e-5 * radiance(5772, um)) as [number, number, number];
const code = `${latticeWgsl}
${phaseWgsl}
const CUSTOM_VOLS: u32 = 1u;
struct VolumePart { light: vec3f, transmission: vec3f, samples: u32 }
struct Config { focalPx: f32 }
const compose_cfg = Config(1e3);
@group(0) @binding(0) var<storage, read> prim_data: array<vec4f>;
@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
${noiseWgsl}
${PLUME_CONSTANTS}
${plumeWgsl}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let eye = prim_data[4u + 2u * id.x]; let way = prim_data[5u + 2u * id.x].xyz;
  plume_begin();
  let span = plume_span(0u, 0u, way, eye.xyz, 1e30, 0.5);
  var part = VolumePart(vec3f(0.0), vec3f(1.0), 0u);
  if (span.y > span.x) {
    let halfway = plume_go(0u, 0u, mix(span.x, span.y, eye.w), false); let rest = plume_go(0u, 0u, span.y, true);
    part = VolumePart(halfway.light + halfway.transmission * rest.light, halfway.transmission * rest.transmission, halfway.samples + rest.samples);
  }
  out[2u * id.x] = vec4f(part.light, 0.0);
  out[2u * id.x + 1u] = vec4f(part.transmission, 0.0);
}`;

function across(plume: Plume, alongs: readonly number[], halfway = 0.5) {
  const { data } = plumeRows(plume, [{ way: [0, 1, 0], wm2: sunWm2 }], SEEN), warm = warmthRows(SEEN), store = new Float32Array(data.length + warm.length), prims = new Float32Array(16 + 8 * alongs.length);
  store.set(data); store.set(warm, data.length);
  prims[4] = 1; new Uint32Array(prims.buffer).set([0, data.length / 4], 12);
  alongs.forEach((along, i) => {
    const at = add(plume.at, scale(plume.dir, along * plume.longM));
    prims.set([...add(at, scale(plume.x, -1000)), halfway, ...plume.x, 0], 16 + 8 * i);
  });
  const words = (from: Float32Array) => new Uint32Array(from.buffer), out = new Float32Array(runNative(code, [words(prims), words(store), new Uint32Array(8 * alongs.length)], alongs.length).buffer);
  return alongs.map((_, i) => ({ light: sunWm2.map((sun, c) => out[8 * i + c]! * Math.PI / sun) as Vector3, through: [...out.slice(8 * i + 4, 8 * i + 7)] as Vector3 }));
}
const plumeOn = (craft: string, body: number, t: number) => burningAt(craft, t).find(b => b.body === body)!.plume;

it('keeps the fire of the engines as their maker gives it', () => {
  const kept = (name: string) => readFileSync(new URL(`../../../../src/makers/built/made/plumes/${name}.json`, import.meta.url), 'utf8');
  expect(kept('burners')).toBe(writtenBurners());
  expect(kept('lines')).toBe(writtenLines());
  expect(kept('smokes')).toBe(writtenSmokes());
}, 300_000);

it('burns the engines of a stage from its start to its end, wider as the air grows thin', () => {
  expect(burningAt('winged-carrier', 60).map(b => b.body)).toEqual([0, 2, 3]);
  expect(burningAt('winged-carrier', 300).map(b => b.body)).toEqual([0]);
  expect(burningAt('winged-carrier', 3000)).toEqual([]);
  const [low, high] = [plumeOn('three-to-the-moon', 1, 5), plumeOn('three-to-the-moon', 1, 130)];
  expect(high.wideM).toBeGreaterThan(2 * low.wideM);
});

it.runIf(able)('burns kerosene and solid fuel brighter than a white wall in the sun, and hydrogen so thin that one sees through it', () => {
  const [near, ...far] = across(plumeOn('three-to-the-moon', 1, 5), [0.02, 0.3, 0.5]), solid = across(plumeOn('winged-carrier', 2, 20), [0.2, 0.4]), clear = across(plumeOn('winged-carrier', 0, 20), [0.1, 0.4]);
  for (const { light: [red, , blue] } of [...far, ...solid]) { expect(red).toBeGreaterThan(5); expect(red).toBeGreaterThan(blue); }
  expect(near!.light[0]).toBeLessThan(far[0]!.light[0] / 3);
  for (const { light, through } of clear) { expect(Math.max(...light)).toBeLessThan(0.5); expect(Math.min(...through)).toBeGreaterThan(0.9); }
});

it('fires the small motors of a booster for the second in which it leaves, away from the tank', () => {
  const motors = burningAt('winged-carrier', 125.5).filter(({ body }) => body === 2), side = Math.sign(motors[0]!.plume.at[0]);
  expect(motors).toHaveLength(2);
  for (const { plume } of motors) { expect(plume.fuel).toBe(0); expect(plume.dir[0] * side).toBeLessThan(0); expect(plume.longM).toBeLessThan(30); }
  expect(burningAt('winged-carrier', 127).map(({ body }) => body)).toEqual([0]);
});

it.runIf(able)('glows before and behind a body that falls into the air, and is clear beside it', () => {
  const [fall] = plumesOfLine(PICTURES.find(([name]) => name === 'entry')![1]), [before, wake] = across(fall!, [0.001, 0.2]);
  expect(Math.max(...before!.light)).toBeGreaterThan(0.3);
  expect(wake!.light[0]).toBeGreaterThan(wake!.light[2]);
  expect(across(fall!, [-0.1])[0]!.light).toEqual([0, 0, 0]);
});

it.runIf(able)('gives the same light however the ray is parted', () => {
  const plume = plumeOn('three-to-the-moon', 1, 5), [whole, parted] = [0, 0.37].map(halfway => across(plume, [0.3], halfway)[0]!);
  whole!.light.forEach((x, c) => expect(parted!.light[c]! / x).toBeCloseTo(1, 3));
});
