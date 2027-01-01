import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { cross, dot, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { WindWaveField } from '../../../../../src/engine/simulate/motion/plant';
import { resolveWgslModule } from '../../../../../src/engine/render/gpu/wgsl-modules';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import motion from '../../../../../src/makers/shared/motion/law.wgsl?raw';
import bend from '../../../../../src/engine/render/things/wind/bend.wgsl?raw';
import { breeze, WIND_FLOATS, windWords } from '../../../../../src/engine/render/things/wind/rows';

const eyeM: Vector3 = [3.1e6, -4.2e6, 3.7e6], up = unit(eyeM), east = unit(cross([0, 0, 1], up)), north = cross(up, east);
const windCode = resolveWgslModule('engine/render/things/wind/bend.wgsl', {
  'engine/render/things/wind/bend.wgsl': bend,
  'makers/shared/motion/law.wgsl': motion,
});
const code = reachableShader(windCode.replace('var<uniform> windNow: WindNow', 'var<storage, read> winds: array<WindNow>').replace('@binding(7)', '@binding(0)').replace(/\bwindNow\./g, 'winds[0].') + `
@group(0) @binding(1) var<storage, read> places: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outPoints: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  wind_axes = mat3x3f(vec3f(${east.join()}), vec3f(${north.join()}), vec3f(${up.join()}));
  let p = places[id.x];
  outPoints[3u * id.x] = vec4f(wind_push(p.xyz, p.w, 0.08).now, 0.0);
  outPoints[3u * id.x + 1u] = vec4f(tree_swayed(vec3f(3.0, 1.0, 14.0 * f32(id.x) / 3.0), 18.0, 0.4), 0.0);
  outPoints[3u * id.x + 2u] = vec4f(herb_swayed(vec3f(0.0, 0.0, 0.3 * f32(id.x)), vec3f(1.0, 2.0, 0.0), 0.9), 0.0);
  outPoints[12u + 3u * id.x + 2u] = vec4f(swayed_back, 0.0);
  let crown = tree_swayed(vec3f(3.0, 1.0, 14.0 * f32(id.x) / 3.0), 18.0, 0.4);
  outPoints[12u + 3u * id.x + 1u] = vec4f(swayed_back, 0.0);
  let far = far_leaned(vec3f(0.0, 0.0, 4.0 * f32(id.x)), vec3f(1.0, 2.0, 0.0), 18.0, 0.4);
  outPoints[12u + 3u * id.x] = vec4f(swayed_back, far.x);
}`);
const at = (timeS: number, blows = true, sinceS = 0) => runNative(code, [windWords(blows ? breeze(3) : undefined, eyeM, timeS, sinceS), Float32Array.from([[0, 0, 0, 0.4], [12, -7, 0, 0.4], [-30, 18, 0, 1.2], [5, 5, 0, 3]].flat()), new Float32Array(96)], 4);

it.runIf(able)('pushes plants on the ground of a world as the law of motion does', () => {
  const wind = breeze(3), timeS = 31_557_600.5, seen = at(timeS), eye: Vector3 = [dot(eyeM, east), dot(eyeM, north), 0];
  [[0, 0, 0.4], [12, -7, 0.4], [-30, 18, 1.2], [5, 5, 3]].forEach(([x, y, hz], i) => {
    const want = WindWaveField.push(wind.felt([eye[0] + x!, eye[1] + y!, 0], timeS, hz!, 0.08));
    for (const k of [0, 1]) expect(seen[12 * i + k]).toBeCloseTo(want[k]!, 1);
  });
});

it.runIf(able)('moves crowns and stems between two moments and leaves their feet, and nothing where no wind is', () => {
  const [one, two, still] = [at(100), at(101.5), at(100, false)], point = (v: Float32Array, i: number) => v.subarray(4 * i, 4 * i + 3);
  const moved = (i: number) => Math.hypot(...[0, 1, 2].map(k => point(one, i)[k]! - point(two, i)[k]!));
  expect(moved(1)).toBe(0);
  expect(moved(2)).toBe(0);
  expect(moved(10)).toBeGreaterThan(0.002);
  expect(moved(10)).toBeLessThan(0.6);
  expect(moved(11)).toBeGreaterThan(0.002);
  expect(moved(11)).toBeLessThan(0.3);
  expect([...point(still, 10)]).toEqual([3, 1, 14]);
  expect(windWords(undefined, eyeM, 0)).toHaveLength(WIND_FLOATS);
});

it.runIf(able)('tells how far what sways has come since the last picture, as the wind of that moment had laid it', () => {
  for (const sinceS of [1 / 60, .5]) {
    const now = at(101.5, true, sinceS), before = at(101.5 - sinceS);
    for (let i = 0; i < 12; i++) for (const k of [0, 1, 2]) {
      if (i % 3 === 0) continue;
      expect(now[48 + 4 * i + k]!, `${i} ${k}`).toBeCloseTo(before[4 * i + k]! - now[4 * i + k]!, 4);
    }
    for (let i = 0; i < 4; i++) expect(now[48 + 12 * i]!).toBeCloseTo(before[48 + 12 * i + 3]! - now[48 + 12 * i + 3]!, 4);
  }
  expect(Math.abs(at(101.5, true, .5)[48 + 4 * 10]!)).toBeGreaterThan(1e-3);
});
