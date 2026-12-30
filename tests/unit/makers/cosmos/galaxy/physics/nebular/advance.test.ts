import { expect, it } from 'vitest';
import build from '../../../../../../../src/engine/render/volume/nebulae/shaders/sheet-build.wgsl?raw';
import { rbBlend, rbColumn, rbDensity, rbLayer, rbStepsR, rbTarget, rbWeight } from '../../../../../../../src/makers/cosmos/galaxy/physics/remnant/front.twin';
import { declaration } from '../../../../../../../tools/build/twin.mjs';
import { able, runNative } from '../../../../../helpers/native';

const names = ['RB_DEPTH', 'RB_FORGET', 'rb_steps_r', 'rb_density', 'rb_target', 'rb_weight', 'rb_layer', 'rb_column', 'rb_blend'];
const probe = `
${names.map(name => declaration(build, name)).join('\n')}
@group(0) @binding(0) var<storage, read_write> result: array<vec4f, 8>;
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let radius = rb_steps_r(22., 4u, f32(i));
  let layer = rb_layer(radius, 10.);
  let g = rb_density(layer, 2.);
  let goal = rb_target(-0.5, g, 0.25, 0.75);
  let weight = rb_weight(i, 0.5, 2., radius);
  let speed = rb_blend(2., goal, weight);
  let column = rb_column(i, 3., 2., speed, radius, 0.5 * speed, g);
  result[2u*i] = vec4f(radius, layer, g, goal);
  result[2u*i+1u] = vec4f(weight, speed, column, rb_density(layer, -10.));
}`;

it.runIf(able)('follows the shader for the first and later steps of the expanding shell', () => {
  const at = runNative(probe, [new Float32Array(32)], 4);
  for (let i = 0; i < 4; i++) {
    const radius = rbStepsR(22, 4, i);
    const layer = rbLayer(radius, 10);
    const density = rbDensity(layer, 2);
    const target = rbTarget(-.5, density, .25, .75);
    const weight = rbWeight(i, .5, 2, radius);
    const speed = rbBlend(2, target, weight);
    const column = rbColumn(i, 3, 2, speed, radius, .5 * speed, density);
    [radius, layer, density, target, weight, speed, column, rbDensity(layer, -10)].forEach((value, j) =>
      expect(value, `step ${i}, channel ${j}`).toBeCloseTo(at[8 * i + j]!, 5));
  }
});
