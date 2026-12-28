import keyWgsl from '../../../../../src/engine/render/drawn/key/pass.wgsl?raw';
import { AROUND, NEAR } from '../../../../../src/engine/render/drawn/key/shader';
import type { Picture } from '../../../../../src/engine/render/drawn/marks/paint';
import { runNative } from '../../../helpers/native';

const consts = keyWgsl.slice(keyWgsl.indexOf('const NIGHT'), keyWgsl.indexOf('@compute'));
const helpers = keyWgsl.slice(keyWgsl.indexOf('fn lifted'), keyWgsl.indexOf('@compute', keyWgsl.indexOf('fn lifted')));
const keyBody = keyWgsl.slice(keyWgsl.indexOf('let uv ='), keyWgsl.lastIndexOf('textureStore(into'));

const shrinkShader = `
@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<storage, read> dims: array<u32>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let w = dims[0]; let h = dims[1]; let ow = dims[2]; let n = i32(dims[3]);
  let ox = i32(id.x % ow); let oy = i32(id.x / ow);
  let last = vec2i(i32(w) - 1, i32(h) - 1);
  var s = vec3f(0.0);
  for (var j = 0; j < n; j++) {
    for (var i = 0; i < n; i++) {
      let p = min(vec2i(ox, oy) * n + vec2i(i, j), last);
      s += src[u32(p.y) * w + u32(p.x)].rgb;
    }
  }
  dst[id.x] = vec4f(s / f32(n * n), 1.0);
}`;

const blurShader = `
@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<storage, read> dims: array<i32>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let w = dims[0]; let h = dims[1]; let sx = dims[2]; let sy = dims[3]; let reach = dims[4];
  let x = i32(id.x) % w; let y = i32(id.x) / w;
  let last = vec2i(w - 1, h - 1);
  var s = vec3f(0.0);
  for (var i = -reach; i <= reach; i++) {
    let p = clamp(vec2i(x, y) + i * vec2i(sx, sy), vec2i(0), last);
    s += src[u32(p.y * w + p.x)].rgb;
  }
  dst[id.x] = vec4f(s / f32(2 * reach + 1), 1.0);
}`;

const keyShader = `
${consts}
${helpers}
@group(0) @binding(0) var<storage, read> source: array<vec4f>;
@group(0) @binding(1) var<storage, read> near: array<vec4f>;
@group(0) @binding(2) var<storage, read> far: array<vec4f>;
@group(0) @binding(3) var<storage, read> dims: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4f>;
fn read_linear(buf: u32, w: u32, h: u32, uv: vec2f) -> vec4f {
  let p = uv * vec2f(f32(w), f32(h)) - 0.5;
  let i = vec2i(floor(p));
  let f = p - vec2f(i);
  let last = vec2i(i32(w) - 1, i32(h) - 1);
  let p00 = clamp(i, vec2i(0), last);
  let p10 = clamp(i + vec2i(1, 0), vec2i(0), last);
  let p01 = clamp(i + vec2i(0, 1), vec2i(0), last);
  let p11 = clamp(i + vec2i(1, 1), vec2i(0), last);
  let i00 = u32(p00.y) * w + u32(p00.x);
  let i10 = u32(p10.y) * w + u32(p10.x);
  let i01 = u32(p01.y) * w + u32(p01.x);
  let i11 = u32(p11.y) * w + u32(p11.x);
  if (buf == 0u) {
    return mix(mix(near[i00], near[i10], f.x), mix(near[i01], near[i11], f.x), f.y);
  }
  return mix(mix(far[i00], far[i10], f.x), mix(far[i01], far[i11], f.x), f.y);
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let size = vec2u(dims[0], dims[1]);
  let id = vec3u(gid.x % size.x, gid.x / size.x, 0u);
  ${keyBody
    .replace('textureSampleLevel(near, smooth_read, uv, 0.0)', 'read_linear(0u, dims[2], dims[3], uv)')
    .replace('textureSampleLevel(far, smooth_read, uv, 0.0)', 'read_linear(1u, dims[4], dims[5], uv)')
    .replace('textureLoad(source, id.xy, 0)', 'source[gid.x]')}
  dst[gid.x] = vec4f(base, luma(min(NIGHT + (1.0 - NIGHT) * c, vec3f(1.0))) / luma(base));
}`;

function soft(src: Float32Array, w: number, h: number, by: number, pixels: number) {
  const ow = Math.ceil(w / by), oh = Math.ceil(h / by), reach = Math.max(1, Math.round(pixels * Math.min(w, h) / 560 / by));
  let cur = runNative(shrinkShader, [src, Uint32Array.of(w, h, ow, by), new Float32Array(4 * ow * oh)], ow * oh);
  for (let i = 0; i < 2; i++) {
    cur = runNative(blurShader, [cur, new Uint32Array(Int32Array.of(ow, oh, 1, 0, reach).buffer), new Float32Array(4 * ow * oh)], ow * oh);
    cur = runNative(blurShader, [cur, new Uint32Array(Int32Array.of(ow, oh, 0, 1, reach).buffer), new Float32Array(4 * ow * oh)], ow * oh);
  }
  return { w: ow, h: oh, data: cur };
}

export function keyedGpu(p: Picture): Picture & { points: Float32Array } {
  const { w, h } = p, n = w * h, src = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) { src[4 * i] = p.rgb[3 * i]!; src[4 * i + 1] = p.rgb[3 * i + 1]!; src[4 * i + 2] = p.rgb[3 * i + 2]!; src[4 * i + 3] = 1; }
  const near = soft(src, w, h, 2, NEAR), far = soft(src, w, h, 4, AROUND);
  const out = runNative(keyShader, [src, near.data, far.data, Uint32Array.of(w, h, near.w, near.h, far.w, far.h), new Float32Array(4 * n)], n);
  const rgb = new Float32Array(3 * n), points = new Float32Array(n);
  for (let i = 0; i < n; i++) { rgb[3 * i] = out[4 * i]!; rgb[3 * i + 1] = out[4 * i + 1]!; rgb[3 * i + 2] = out[4 * i + 2]!; points[i] = out[4 * i + 3]!; }
  return { w, h, rgb, points };
}
