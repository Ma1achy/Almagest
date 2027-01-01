import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import numbers from '../../../../../src/core/math/numbers.wgsl?raw';
import { toneCode } from '../../../../../src/engine/render/camera/developed/code';

export const SIZE = [480, 270] as const, AREA = 1.4e5;
export interface Pixel { readonly light: readonly number[]; readonly at: readonly [number, number] }

export function toneRun(code: string, entry: string): string {
  const flat = 'vec4f(max(seen_, vec3f(0.0)) / (levels[6] * obs.flux_cfg.x), 0.0)';
  return `struct Obs { screen_cfg: vec4f, flux_cfg: vec4f }
@group(0) @binding(0) var<storage, read> obs: Obs;
@group(0) @binding(1) var<uniform> look: LookUniform;
@group(0) @binding(2) var<storage, read> levels: array<f32>;
@group(0) @binding(3) var<storage, read> given: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> told: array<vec4f>;
var<private> seen_: vec3f;
${code.replace(/fn look_place[^\n]*/, 'fn look_place(p: vec2f) -> vec2f { return p; }').replace(/textureSampleLevel\(look_sum[^)]*\)/g, flat).replace(/textureSampleLevel\(look_blur[^)]*\)/g, `vec4f(look_log(${flat}.xyz, levels[5] / levels[6], look))`)}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  seen_ = given[2u * id.x].xyz;
  told[id.x] = vec4f(${entry}(seen_, given[2u * id.x + 1u].xy).xyz, 1.0);
}`;
}

export function screenOf(code: string, entry: string, look: Float32Array, state: Float32Array, pixels: readonly Pixel[]): number[][] {
  const told = new Float32Array(4 * pixels.length);
  new WgslExec(new WgslParser().parse(toneRun(code, entry))).dispatchWorkgroups('main', [pixels.length, 1, 1], { 0: { 0: Float32Array.of(...SIZE, 0, 0, AREA, 0, 0, 0), 1: { uniform: look }, 2: state,
    3: Float32Array.from(pixels.flatMap(({ light, at }) => [...light.map(x => x * AREA), 0, ...at, 0, 0])), 4: told } });
  return pixels.map((_, i) => [...told.subarray(4 * i, 4 * i + 3)]);
}

export function newTone(): string {
  const code = toneCode();
  const luma = code.slice(code.indexOf('const REC709_LUMA'), code.indexOf('struct LookUniform'));
  const body = code.slice(code.indexOf('struct LookUniform'), code.indexOf('@group(0) @binding(0) var<uniform> obs')) + code.slice(code.indexOf('fn look_colour'), code.indexOf('@compute'));
  return (numbers + luma + body).replace(/\bmeter\[/g, 'levels[');
}
