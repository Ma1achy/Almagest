// The whole picture averaged over time, before the telescope and in linear
// light (reconstruct/taa.ts, docs/reconstruction.md). Point stars are left
// out: each frame draws them exactly, and they are put back unchanged.
// #import ./splat-types.wgsl
// #import ./packed-light.wgsl
// #import ./dust-knots.wgsl
// #import ./picture-motion.wgsl
struct Taa {
  motion: RcMotion,
  cfg: vec4f,  // least share of this frame; width of the box in standard deviations; light a pixel then over now; frame number
  size: vec4u, // spheres, words from row to row of the scene's plane
}
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> taa: Taa;
@group(0) @binding(2) var<storage, read_write> scene: array<u32>;
@group(0) @binding(3) var<storage, read> raster: array<u32>;
@group(0) @binding(4) var<storage, read> tile_counts: array<u32>;
@group(0) @binding(5) var t_dv_a: texture_2d<f32>;
@group(0) @binding(6) var t_dv_b: texture_2d<f32>;
@group(0) @binding(7) var t_dv_t: texture_2d<f32>;
@group(0) @binding(8) var layer_through: texture_2d<f32>;
@group(0) @binding(9) var layer_dist: texture_2d<f32>;
@group(0) @binding(10) var old: texture_2d<u32>;
@group(0) @binding(11) var next: texture_storage_2d<r32uint, write>;

fn lum(c: vec3f) -> f32 { return (c.x + c.y + c.z) / 3.0; }
fn screen() -> vec2i { return vec2i(obs.screen_cfg.xy); }

fn scene_at(p: vec2u) -> vec3f {
  let i = p.y * taa.size.y + p.x;
  if (packs_light(obs)) { return unpack_light(scene[i]); }
  return bitcast<vec3f>(vec3u(scene[4u * i], scene[4u * i + 1u], scene[4u * i + 2u]));
}
// The march's own light at a pixel, as the raster and scene_tiles read it.
fn march_light(p: vec2u) -> vec3f {
  let dims = vec2i(textureDimensions(t_dv_t));
  let u = vec2f(p) * 0.5 - 0.25;
  let j = vec2i(floor(u));
  let f = u - floor(u);
  var e = vec3f(0.0);
  for (var c = 0; c < 4; c++) {
    let off = vec2i(c & 1, c >> 1u);
    let w = select(1.0 - f, f, off == vec2i(1));
    e += w.x * w.y * textureLoad(t_dv_t, clamp(j + off, vec2i(0), dims - 1), 0).yzw;
  }
  if (has_layer(obs)) { e *= textureLoad(layer_through, p, 0).rgb; }
  return e;
}
// This frame's point stars at a pixel.
fn stars(p: vec2u) -> vec3f {
  let tile = p.y / 16u * u32(obs.tile_cfg.x) + p.x / 16u;
  if (tile_counts[tile] == 0u) { return vec3f(0.0); }
  let i = p.y * u32(obs.screen_cfg.x) + p.x;
  var all: vec3f;
  var step = 0.0;
  if (packs_light(obs)) { all = unpack_light(raster[2u * i]); step = 1.0 / 256.0; } // the word's own rounding is no star
  else { all = bitcast<vec3f>(vec3u(raster[4u * i], raster[4u * i + 1u], raster[4u * i + 2u])); }
  return max(all - march_light(p) - step * max(all.x, max(all.y, all.z)), vec3f(0.0));
}
fn smooth_part(p: vec2u) -> vec3f { return max(scene_at(p) - stars(p), vec3f(0.0)); }

fn knot_depth(k: array<f32, 8>, ratio: f32, goal: f32) -> f32 {
  var d = k;
  for (var i = 1u; i < 8u; i++) {
    let hi = dv_knot(ratio, i);
    if (hi < goal && i < 7u) { continue; }
    let lo = dv_knot(ratio, i - 1u);
    return mix(d[i - 1u], d[i], clamp((goal - lo) / max(hi - lo, 1e-12), 0.0, 1.0));
  }
  return d[7];
}
struct Column { tau: f32, t: f32, near: f32, far: f32 }
// Axial depth where the eye sees into the dust: half of a thin column, optical depth .7 of a deep one. near, far: where what it sees begins and ends.
fn dust_depth(p: vec2u) -> Column {
  let dims = vec2i(textureDimensions(t_dv_t));
  let u = vec2f(p) * 0.5 - 0.25;
  let j = vec2i(floor(u));
  let f = u - floor(u);
  var tau = 0.0;
  var at = vec3f(0.0);
  for (var c = 0; c < 4; c++) {
    let off = vec2i(c & 1, c >> 1u);
    let q = clamp(j + off, vec2i(0), dims - 1);
    let w2 = select(1.0 - f, f, off == vec2i(1));
    let x = textureLoad(t_dv_t, q, 0).x;
    let m = w2.x * w2.y * x;
    if (m <= 0.0) { continue; }
    let a = textureLoad(t_dv_a, q, 0);
    let b = textureLoad(t_dv_b, q, 0);
    var k = array<f32, 8>(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
    let r = dv_knot_ratio(x);
    let see = min(x, 2.0);
    let goals = vec3f(min(0.5 * x, 0.7), 0.15 * see, 0.85 * see);
    var t: vec3f;
    for (var g = 0; g < 3; g++) { t[g] = knot_depth(k, r, goals[g]); }
    tau += m;
    at += m * t;
  }
  at /= max(tau, 1e-30);
  return Column(tau, at.x, at.y, at.z);
}

struct Moved { from_px: vec2f, apart: f32 } // apart: pixels by which a second part of like weight moves otherwise, times its weight
fn moved(id: vec2u, light: vec3f) -> Moved {
  let p = vec2f(id) + 0.5;
  if (has_layer(obs)) {
    let km = textureLoad(layer_dist, id, 0).x;
    if (km > 0.0) { return Moved(rc_body(taa.motion, taa.size.x, p, km), 0.0); }
  }
  let sky = rc_far(taa.motion, p);
  let c = dust_depth(id);
  let glow = lum(march_light(id));
  let share = clamp(glow / max(lum(light), 1e-30), 0.0, 1.0);
  // Without dust: the middle of the scene, or from inside it nothing nearer than the sky.
  let near = select(0.0, c.t, c.tau > 0.0);
  if (near + taa.motion.now.w <= 0.0) { return Moved(sky, 0.0); }
  let dust = rc_at(taa.motion, p, near);
  // Dust also moves the shadow it casts on the sky behind.
  let own = max(share, 1.0 - exp(-lum(obs.k_ext_flags.xyz) * c.tau));
  var apart = min(length(dust - sky), 16.0) * 2.0 * min(own, 1.0 - share);
  // Dust near and far slides apart too, and one place a pixel can follow only one of them.
  if (c.tau > 0.0) { apart += own * min(length(rc_at(taa.motion, p, max(c.near, -taa.motion.now.w)) - rc_at(taa.motion, p, c.far)), 16.0); }
  return Moved(select(sky, dust, own >= 0.5), apart);
}

fn cubic(f: f32) -> vec4f {
  return vec4f(f * (-0.5 + f * (1.0 - 0.5 * f)), 1.0 + f * f * (-2.5 + 1.5 * f), f * (0.5 + f * (2.0 - 1.5 * f)), f * f * (-0.5 + 0.5 * f));
}
// History at a past pixel place: sharp, and held to the four texels round it.
fn history(at: vec2f) -> vec3f {
  let u = at - 0.5;
  let b = vec2i(floor(u));
  let f = u - floor(u);
  let wx = cubic(f.x);
  let wy = cubic(f.y);
  let top = screen() - 1;
  var sum = vec3f(0.0);
  var lo = vec3f(1e38);
  var hi = vec3f(0.0);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
    let c = unpack_light(textureLoad(old, clamp(b + vec2i(x, y) - 1, vec2i(0), top), 0).x);
    sum += wx[x] * wy[y] * c;
    if (x == 1 || x == 2) { if (y == 1 || y == 2) { lo = min(lo, c); hi = max(hi, c); } }
  } }
  return clamp(sum, lo, hi);
}

// The box looks 3 pixels out as well: the march has a ray for 2 x 2 pixels, whose own
// grain is even from one pixel to the next and would pass for a sharp, sure value.
const REACH: i32 = 3;
const SIDE: u32 = 14u;
var<workgroup> part: array<vec3f, 196>;
fn near_part(l: vec2u, d: vec2i) -> vec3f { let q = vec2u(vec2i(l) + REACH + d); return part[q.y * SIDE + q.x]; }

fn u01(p: vec2u, salt: u32) -> f32 {
  var h = (p.x * 1597334677u) ^ (p.y * 3812015801u) ^ ((u32(taa.cfg.w) * 4u + salt) * 2798796415u);
  h = (h ^ (h >> 15u)) * 2246822519u;
  h = (h ^ (h >> 13u)) * 3266489917u;
  return f32((h ^ (h >> 16u)) >> 8u) / 16777216.0;
}
// Rounds up or down at random, so that a long mean does not drift.
fn put_away(c: vec3f, p: vec2u) -> u32 {
  let top = max(c.x, max(c.y, c.z));
  if (!(top > 0.0)) { return PACKED_BLACK; }
  let step = exp2(ceil(log2(top)) - 8.0);
  return pack_light(max(c + step * (vec3f(u01(p, 0u), u01(p, 1u), u01(p, 2u)) - 0.5) * vec3f(1.0, 0.5, 1.0), vec3f(0.0)));
}

fn averaged(id: vec2u, l: vec2u) -> u32 {
  let own = near_part(l, vec2i(0));
  let least = taa.cfg.x;
  if (least >= 1.0) { return pack_light(own); }
  let m = moved(id, own);
  if (any(m.from_px < vec2f(0.5)) || any(m.from_px > obs.screen_cfg.xy - 0.5)) { return pack_light(own); }
  // Mean and spread of what is near, close by and three pixels out.
  var s = own;
  var q = own * own;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) { continue; }
    let a = near_part(l, vec2i(x, y));
    let b = near_part(l, REACH * vec2i(x, y));
    s += a + b;
    q += a * a + b * b;
  } }
  s /= 17.0;
  let half = taa.cfg.y * sqrt(max(q / 17.0 - s * s, vec3f(0.0))) + 2e-3 * s;
  let was = history(m.from_px) * taa.cfg.z;
  // Towards the mean until it meets the box: the colour is kept.
  let far = abs(was - s) / max(half, vec3f(1e-30));
  let held = s + (was - s) / max(1.0, max(far.x, max(far.y, far.z)));
  let share = clamp(least + 0.5 * m.apart, 0.0, 1.0);
  return put_away(mix(held, own, share), id);
}

@compute @workgroup_size(8, 8)
fn average(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  for (var k = li; k < SIDE * SIDE; k += 64u) {
    let q = vec2i(wg.xy * 8u) + vec2i(vec2u(k % SIDE, k / SIDE)) - REACH;
    part[k] = smooth_part(vec2u(clamp(q, vec2i(0), screen() - 1)));
  }
  workgroupBarrier();
  let id = wg.xy * 8u + l.xy;
  if (any(vec2i(id) >= screen())) { return; }
  textureStore(next, id, vec4u(averaged(id, l.xy), 0u, 0u, 0u));
}

// The average and this frame's stars go back into the scene.
@compute @workgroup_size(8, 8)
fn put_back(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2i(id.xy) >= screen())) { return; }
  let word = textureLoad(old, id.xy, 0).x;
  let star = stars(id.xy);
  let i = id.y * taa.size.y + id.x;
  if (packs_light(obs)) {
    scene[i] = select(pack_light(unpack_light(word) + star), word, all(star == vec3f(0.0)));
    return;
  }
  let c = bitcast<vec3u>(unpack_light(word) + star);
  scene[4u * i] = c.x; scene[4u * i + 1u] = c.y; scene[4u * i + 2u] = c.z;
}
