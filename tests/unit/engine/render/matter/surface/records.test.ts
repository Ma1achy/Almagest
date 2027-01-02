import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { RECIPES } from '../../../../../../src/engine/simulate/matter/kinds';
import { AS_IT_LIES, solidOf } from '../../../../../../src/engine/simulate/matter/surface/solid';
import { EYE } from '../../../../../../src/engine/render/matter/sheet.dev';
import { sampleCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';

const designs = [
  'granite', 'basalt', 'limestone', 'sandstone', 'shingle', 'scree', 'seabed sand', 'soil', 'dry mud', 'snow',
  'ice', 'oak bark', 'leaf', 'planks', 'brick', 'plaster', 'worn steel', 'glass cloth', 'window glass', 'lava rubble',
] as const;

it.runIf(able)('keeps light, relief and sound finite for a hundred seeded surface records in either sampling order', () => {
  const table = new MatterTable();
  for (const design of designs) for (const seed of [1, 2, 3, 4, 5]) {
    const recipe = RECIPES[design](seed);
    expect(recipe.seed).toBe(seed);
    table.add(recipe);
    for (const wet of [0, 1]) {
      const body = solidOf(recipe, { ...AS_IT_LIES, wet });
      const state = [body.densityKgM3, body.youngPa, body.lossFactor, body.asperityM, body.reliefM];
      expect(state.every(x => Number.isFinite(x) && x >= 0), design).toBe(true);
      expect(body.densityKgM3, design).toBeGreaterThan(0);
      expect(body.youngPa, design).toBeGreaterThan(0);
    }
  }
  expect(table.materials).toHaveLength(100);
  const samplesPerSeed = 20;
  const samplesPerDesign = 5 * samplesPerSeed;
  const count = table.materials.length * samplesPerSeed;
  const code = sampleCode() + `
@group(1) @binding(1) var<storage, read> order: array<u32>;
@group(1) @binding(2) var<storage, read_write> readings: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = order[id.x];
  let widthM = array<f32, 5>(0.03, 0.1, 1.0, 8.0, 60.0)[i % 5u];
  let wet = f32(i / 5u % 2u);
  let sun = normalize(vec3f(1, 0, select(0.2, 3.0, i / 10u % 2u == 1u)));
  let light = Incident(sun, 0.005, vec3f(1), 0.0, vec3f(0.1), 1.0);
  let n = normalize(vec3f(0, -0.4, 1));
  surfaceWeather = vec2f(wet, 288.0);
  let s = surfaceSample(i / ${samplesPerSeed}u, vec3f(0.125, 0.25, 0.1), n, n, widthM / 128.0, Cause(0.0, 0.5, n.z, 0.4), 1.0, light);
  readings[2u * i] = vec4f(s.direct + s.scattered + s.glow, s.skin.rough);
  readings[2u * i + 1u] = vec4f(s.skin.n, heightM);
}`;
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const words = table.words(EYE, 'surface');
  const read = () => runNative(code, [words, order, new Float32Array(count * 8)], count);
  const values = read();
  order.reverse();
  expect(read()).toEqual(values);
  for (let i = 0; i < count; i++) {
    const view = values.subarray(i * 8, i * 8 + 8);
    const label = designs[Math.floor(i / samplesPerDesign)] + ' sample ' + i;
    expect(view.every(Number.isFinite), label).toBe(true);
    expect(view.subarray(0, 4).every(x => x >= 0), label).toBe(true);
    expect(view[3], label).toBeLessThanOrEqual(1);
    expect(Math.hypot(...view.subarray(4, 7)), label).toBeCloseTo(1, 5);
  }
});
