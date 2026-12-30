import frontWgsl from '../../../../../../src/kinds/cosmos/nebula/shaders/hii-front.wgsl?raw';
import { HII_CHANNELS, hiiTexel, type HiiMap } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front/map';
import { runReference } from '../../../../helpers/native';

const octFn = frontWgsl.slice(frontWgsl.indexOf('fn hii_oct'), frontWgsl.indexOf('struct HiiTexel'));
const mathFns = frontWgsl.slice(frontWgsl.indexOf('fn hii_q'), frontWgsl.indexOf('// source: hii-clusters.ts (filling)'));

const shader = `
${octFn}
${mathFns}
@group(0) @binding(0) var<storage, read> levels: array<f32>;
@group(0) @binding(1) var<storage, read> head: array<f32>;
@group(0) @binding(2) var<storage, read> rays: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> out: array<f32>;

fn oct_wrap(i0: i32, j0: i32, n: i32) -> vec2i {
  var i = i0; var j = j0;
  if (i < 0) { i = -1 - i; j = n - 1 - j; }
  else if (i >= n) { i = 2 * n - 1 - i; j = n - 1 - j; }
  if (j < 0) { j = -1 - j; i = n - 1 - i; }
  else if (j >= n) { j = 2 * n - 1 - j; i = n - 1 - i; }
  return vec2i(clamp(i, 0, n - 1), clamp(j, 0, n - 1));
}
struct Sample { lnR: f32, spread2: f32, K: f32, absorbed: f32, w: f32 }
fn read_level(off: u32, n: i32, u: f32, v: f32) -> Sample {
  let x = u * f32(n) - 0.5; let y = v * f32(n) - 0.5;
  let i = i32(floor(x)); let j = i32(floor(y));
  let a = x - f32(i); let b = y - f32(j);
  var s = Sample(0.0, 0.0, 0.0, 0.0, 0.0);
  for (var q = 0u; q < 4u; q++) {
    let dx = i32(q & 1u); let dy = i32(q >> 1u);
    let w = select(1.0 - a, a, dx == 1) * select(1.0 - b, b, dy == 1);
    if (w == 0.0) { continue; }
    let p = oct_wrap(i + dx, j + dy, n);
    let o = off + u32(p.x + n * p.y) * ${HII_CHANNELS}u;
    s.lnR += w * levels[o]; s.spread2 += w * levels[o + 1u];
    s.K += w * levels[o + 2u]; s.absorbed += w * levels[o + 3u]; s.w += w * levels[o + 4u];
  }
  return s;
}
fn sample_map(dir: vec3f, angle_rad: f32) -> Sample {
  let uv = hii_oct(dir);
  let n_levels = u32(head[0]);
  let texel = head[4];
  let lod = clamp(log2(max(angle_rad / texel, 1e-9)), 0.0, f32(n_levels - 1u));
  let l = min(u32(floor(lod)), n_levels - 1u);
  let f = lod - f32(l);
  let a = read_level(u32(head[5u + 2u * l]), i32(head[6u + 2u * l]), uv.x, uv.y);
  if (f <= 0.0 || l + 1u >= n_levels) { return a; }
  let b = read_level(u32(head[5u + 2u * (l + 1u)]), i32(head[6u + 2u * (l + 1u)]), uv.x, uv.y);
  return Sample(mix(a.lnR, b.lnR, f), mix(a.spread2, b.spread2, f), mix(a.K, b.K, f), mix(a.absorbed, b.absorbed, f), mix(a.w, b.w, f));
}
struct Knot { t: f32, r: f32, R: f32, K: f32, w: f32, absorbed: f32, soft: f32 }
fn knot_at(o: vec3f, v: vec3f, t: f32, px: f32) -> Knot {
  let p = o + t * v;
  let r = max(length(p), 1e-9);
  let m = sample_map(p / r, px / r);
  let R = head[1] * exp(m.lnR);
  let spread2 = m.spread2 * R * R;
  return Knot(t, r, R, m.K, m.w, m.absorbed, max(sqrt(0.5 * (spread2 + px * px / 12.0)), 1e-4 * R));
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let o = rays[2u * id.x].xyz;
  let px = rays[2u * id.x].w;
  let v = rays[2u * id.x + 1u].xyz;
  let acc = rays[2u * id.x + 1u].w;
  let b = dot(o, v); let c = dot(o, o);
  let reach = 1.35 * head[2];
  let disc = b * b - c + reach * reach;
  if (disc <= 0.0) { out[2u * id.x] = 0.0; out[2u * id.x + 1u] = 0.0; return; }
  let near = max(0.0, -b - sqrt(disc)); let far = -b + sqrt(disc); let mid = -b;
  if (far <= near) { out[2u * id.x] = 0.0; out[2u * id.x + 1u] = 0.0; return; }
  let texel = head[4]; let qH = head[3];
  var q = knot_at(o, v, near, px);
  var knots = 1.0; var sum = 0.0;
  for (var step = 0; step < 4096; step++) {
    if (q.t >= far - 1e-9 * reach) { break; }
    let fine = max(acc * texel * q.r, px);
    var t = q.t + min(max(0.6 * abs(q.R - q.r), fine), 0.35 * max(q.r, 0.4 * q.R));
    if (q.t < mid && t > mid) { t = mid; }
    t = min(t, far);
    let e = knot_at(o, v, t, px);
    knots += 1.0;
    let R = sqrt(q.R * e.R); let K = 0.5 * (q.K + e.K); let w = 0.5 * (q.w + e.w); let a = 0.5 * (q.soft + e.soft);
    let k = K / R; let D = R * (1.0 - w); let d0 = q.R - q.r; let d1 = e.R - e.r;
    let V = hii_volume(K, w); let cut = exp(-min(k * D, 60.0));
    let J = 0.5 * (q.absorbed + e.absorbed) * qH / (12.566370614359172 * (R * R * R * V + 2.0 * a * a * R * hii_depth(K, w)));
    let m0 = hii_edge_mean(d0, d1, k, a);
    let m1 = hii_edge_mean(d0 - D, d1 - D, k, a);
    sum += max(0.0, J * (m0 - cut * m1)) * (e.t - q.t);
    q = e;
  }
  out[2u * id.x] = sum; out[2u * id.x + 1u] = knots;
}`;

export function walkHiiGpu(map: HiiMap, origins: readonly (readonly [number, number, number])[], dir: readonly [number, number, number], px: number, accuracy = 1) {
  let total = 0;
  const offsets: number[] = [];
  for (const lv of map.levels) { offsets.push(total); total += lv.data.length; }
  const flat = new Float64Array(total);
  map.levels.forEach((lv, i) => flat.set(lv.data, offsets[i]!));
  const head = new Float64Array(5 + 2 * map.levels.length);
  head.set([map.levels.length, map.meanR, map.maxR, map.qH, hiiTexel(map)]);
  map.levels.forEach((lv, i) => { head[5 + 2 * i] = offsets[i]!; head[6 + 2 * i] = lv.n; });
  const rays = new Float64Array(origins.length * 8);
  origins.forEach((o, i) => rays.set([o[0], o[1], o[2], px, dir[0], dir[1], dir[2], accuracy], 8 * i));
  return runReference(shader, [flat, head, rays, new Float64Array(origins.length * 2)], origins.length);
}
