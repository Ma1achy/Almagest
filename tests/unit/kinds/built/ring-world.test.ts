import { expect, it } from 'vitest';
import { unit, type Vector3 } from '../../../../src/core/math/vec';
import type { Bands } from '../../../../src/core/physics/light/emission/bands';
import { radiance } from '../../../../src/core/physics/light/planck';
import { rec709Luma } from '../../../../src/core/physics/light/srgb.twin';
import latticeWgsl from '../../../../src/core/random/lattice.wgsl?raw';
import phaseWgsl from '../../../../src/engine/render/shaders/phase.wgsl?raw';
import noiseWgsl from '../../../../src/kinds/built/noise.wgsl?raw';
import ringWgsl from '../../../../src/kinds/built/ring-world/ring-world.wgsl?raw';
import { RING_WORLD_CONSTANTS, ringWorldRows } from '../../../../src/kinds/built/ring-world/rows';
import views from '../../../../src/makers/built/made/views.json';
import { able, runNative } from '../../helpers/native';

// source: src/makers/built/made/rust band.rs and far.rs, its three wavelengths and 133 klm/m2 of sunlight in each
const bands: Bands = { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]], z: 0 }, KLX = 133.005;
const sunWm2 = [0.61, 0.55, 0.465].map(um => 6.794e-5 * radiance(5772, um)) as [number, number, number];
const RAYS = 4000;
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
${RING_WORLD_CONSTANTS}
${ringWgsl}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  hoop_load(0u);
  let seen = hoop_look(vec3f(0.0, 0.0, 2.0), prim_data[id.x].xyz, 1e30, 0.5);
  out[2u * id.x] = vec4f(seen.light, 0.0);
  out[2u * id.x + 1u] = vec4f(seen.through, 0.0);
}`;

function looks(ways: readonly Vector3[]) {
  const { rings: [ring], suns: [sun] } = views.ring;
  const { data } = ringWorldRows({ ...ring!, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } as never, bands, [{ way: unit(sun!.at as Vector3), wm2: sunWm2 }]);
  const words = (from: Float32Array) => new Uint32Array(from.buffer);
  const out = new Float32Array(runNative(code, [words(Float32Array.from(ways.flatMap(way => [...way, 0]))), words(data), new Uint32Array(8 * ways.length)], ways.length).buffer);
  return ways.map((_, i) => ({ light: rec709Luma(sunWm2.map((sun, c) => out[8 * i + c]! * KLX / sun)), through: rec709Luma([...out.slice(8 * i + 4, 8 * i + 7)]) }));
}

it.runIf(able)('shows the air of a ring and its far side as bright as the maker of the ring did', () => {
  const sky = Array.from({ length: RAYS }, (_, i): Vector3 => {
    const z = Math.sqrt((i + 0.5) / RAYS), r = Math.sqrt(1 - z * z), a = i * 2.399963;
    return [r * Math.cos(a), r * Math.sin(a), z];
  });
  const [toSun, zenith, ...all] = looks([unit(views.ring.suns[0]!.at as Vector3), [0, 0, 1], ...sky]);
  expect(toSun!.through).toBeCloseTo(0.598, 2);
  expect(zenith!.light).toBeCloseTo(0.784, 0);
  expect(all.reduce((sum, { light }) => sum + light, 0) * Math.PI / RAYS).toBeCloseTo(9.02, 1);
});
