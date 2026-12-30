import { expect, it } from 'vitest';
import path from '../../../../../../../src/engine/render/light/lens/shaders/path.wgsl?raw';
import medium from '../../../../../../../src/engine/render/light/lens/shaders/medium.wgsl?raw';
import kerr from '../../../../../../../src/engine/render/light/lens/path/kerr.wgsl?raw';
import { kerrThrough, pathHole, TRUE } from '../../../../../../../src/engine/simulate/light/lens/path';
import { isoFromBl } from '../../../../../../../src/engine/simulate/light/lens/path/kerr';
import { able, runNative } from '../../../../../helpers/native';

const spin = 0.99999;
// source: Bardeen, Press & Teukolsky (1972), prograde equatorial photon radius is about 1.0052 GM/c² at this spin.
// A ray at the outer radial turning point at 1.009 GM/c² escapes even though it is inside the former cutoff.
const turningRadius = isoFromBl(1.009, spin);

it('distinguishes escape, horizon crossing and exhaustion in the reference tracer', () => {
  const rotating = pathHole([0, 0, 0], 1, [0, 0, spin], 6);
  const still = pathHole([0, 0, 0], 1, [0, 0, 0], 6);
  expect(kerrThrough([turningRadius, 0, 0], [0, -1, 0], rotating, TRUE).end).toBe('escaped');
  expect(kerrThrough([5, 0, 0], [-1, 0, 0], still, TRUE).end).toBe('captured');
  // source: Schwarzschild's circular photon orbit at r = 3 GM/c², with an integration step small enough to exhaust the work budget.
  const circular = [isoFromBl(3, 0), 0, 0] as const;
  const result = kerrThrough([...circular], [0, 1, 0], still, { ...TRUE, tolerance: 1e-40 });
  expect(result.end).toBe('undecided');
  expect(result.steps).toBe(600);
});

it.skipIf(!able)('lets the near-extremal ray outside the actual horizon escape in the shipping shader', () => {
  const code = `${kerr}
${medium}
${path}
    var<private> path_count: vec4u;
    var<private> path_mass: array<PathMass, 1>;
    var<private> path_ball: array<PathBall, 1>;
    @group(0) @binding(0) var<storage, read> inputs: array<f32>;
    @group(0) @binding(1) var<storage, read_write> output: array<f32>;
    @compute @workgroup_size(1)
    fn probe(@builtin(global_invocation_id) id: vec3u) {
      let i = id.x * 4u;
      let zero = vec3f(0.0);
      let hole = PathMass(zero, 1.0, vec3f(0.0, 0.0, inputs[i]), 6.0, zero, 6.0, 6.0, 0.0, 0.0, 0.0);
      var ray = PathRay(vec3f(inputs[i + 1u], 0.0, 0.0), vec3f(inputs[i + 2u], inputs[i + 3u], 0.0));
      let leaves = kerr_through(hole, &ray);
      output[id.x] = select(f32(path_hit.state), f32(PATH_SKY), leaves);
    }`;
  const answers = runNative(code, [Float32Array.of(spin, turningRadius, 0, -1, 0, 5, -1, 0), new Float32Array(2)], 2);
  expect([...answers]).toEqual([1, 0]);
});
