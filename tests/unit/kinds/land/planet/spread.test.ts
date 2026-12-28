import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import pyramid from '../../../../../src/engine/render/camera/look.wgsl?raw';
import common from '../../../../../src/engine/render/camera/look-common.wgsl?raw';
import srgbWgsl from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import { bandKernel } from '../../../../../src/engine/render/camera/telescope/optics/psf';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/render/camera/optics';
import { LOOKS, lookUniform } from '../../../../../src/engine/render/camera/graph/looks';
import { AREA, H, part } from '../../../engine/render/camera/meter/planet';

const glare = new WgslParser().parse(`
${srgbWgsl}
${common}
@group(0) @binding(0) var<storage, read> look: LookUniform;
@group(0) @binding(1) var<storage, read> sample: array<f32>;
@group(0) @binding(2) var<storage, read_write> output: array<vec2f>;
${part(pyramid, 'fn given(', 'fn light(')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = given(vec3f(sample[id.x]));
  output[id.x] = vec2f(c.x,look_log(c,0.,look));
}`);

const kernel = bandKernel(PHYSICAL_CAMERA_PRESETS.ideal_space, .55, Math.sqrt(AREA));
const look = LOOKS.gallery;

it('admits only displayable light to the glare and leaves the telescope flux intact', () => {
  for (const peak of [1,4,8]) {
    const values = new Float32Array(6);
    new WgslExec(glare).dispatchWorkgroups('main',3,{0:[lookUniform(look,H,peak),Float32Array.of(.2,peak,1e7),values]});
    expect(values[0]).toBeCloseTo(.2,6);
    expect(values[2]).toBe(peak);
    expect(values[4]).toBeCloseTo(peak,5);
  }
  const map = lookUniform(look,H,1,undefined,undefined,undefined,.5);
  const out = new Float32Array(2);
  new WgslExec(glare).dispatchWorkgroups('main',1,{0:[map,Float32Array.of(2),out]});
  expect(out[0]).toBe(.5);
  expect(kernel.flux.reduce((a,b)=>a+b,0)).toBeCloseTo(1,10);
});
