import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { toneCode } from '../../../../../src/engine/render/camera/developed/code';
import { SCATTERED } from '../../../../../src/engine/render/camera/graph/glare';
import { LOOKS, lookUniform } from '../../../../../src/engine/render/camera/graph/looks';
import { bandKernel } from '../../../../../src/engine/render/camera/telescope/optics/psf';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/render/camera/optics';
import { AREA, H } from '../../../engine/render/camera/meter/planet';

const code = toneCode(), own = code.slice(code.indexOf('fn look_spread('), code.indexOf('@compute'));
const run = `${code.slice(code.indexOf('struct LookUniform'), code.indexOf('fn look_luma('))}
struct Obs { screen_cfg: vec4f, flux_cfg: vec4f }
@group(0) @binding(0) var<storage, read> look: LookUniform;
@group(0) @binding(1) var<storage, read> obs: Obs;
@group(0) @binding(2) var<storage, read> meter: array<f32>;
@group(0) @binding(3) var<storage, read> given: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> told: array<vec4f>;
var<private> scattered_: vec4f;
${own.replace('let uv = look_place(p);', '').replace(/textureSampleLevel\([^;]*\)\.rgb/, 'scattered_.rgb')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { scattered_ = given[2u * id.x + 1u]; told[id.x] = vec4f(look_spread(given[2u * id.x].xyz, vec2f(0.0)), 1.0); }`;
const kernel = bandKernel(PHYSICAL_CAMERA_PRESETS.ideal_space, .55, Math.sqrt(AREA));

it('gives to the glare the same share of every light, however far over white, in its own colour, and leaves the flux of the telescope alone', () => {
  const unit = .5, meter = new Float32Array(156).fill(0), lights = [[.2, .1, .05], [1, .5, 0], [1e7, 5e6, 1e6]];
  meter[6] = unit;
  const even = lights.flatMap(c => [...c, 0, ...c.map(x => x / (unit * AREA)), 0]), alone = lights.flatMap(c => [...c, 0, 0, 0, 0, 0]), told = new Float32Array(24);
  new WgslExec(new WgslParser().parse(run)).dispatchWorkgroups('main', 6, { 0: [lookUniform(LOOKS.world, H, 1), Float32Array.of(1, 1, 0, 0, AREA, 0, 0, 0), meter, Float32Array.from([...even, ...alone]), told] });
  lights.forEach((c, i) => c.forEach((x, k) => {
    expect(told[4 * i + k]!).toBeCloseTo(x, x > 1e3 ? -2 : 5);
    expect(told[4 * (i + 3) + k]!).toBeCloseTo((1 - SCATTERED) * x, x > 1e3 ? -2 : 5);
  }));
  expect(kernel.flux.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
});
