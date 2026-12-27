// HARD: the first thing in a pixel that lets no light through. One f32 (r32float) in metres; 0 = nothing. It holds 1 cm to 14 Gpc to 6e-8 of itself.
// SOFT: what glows or dims along a stretch, and kept tiles. One u32 a texel:
//   bits  0-10  place of the light, 1 to 2047; 0: no light
//   bits 11-20  place of the middle of its dust, 1 to 1023; 0: no dust
//   bit  21     the light is a nebula's
//   bits 22-26  how far the dust reaches before that middle, bits 27-31 past it: 0 not at all, else 2^((k - 31) / 3) of the scale, rounded up
// A word of 0 is empty. The place of the light is where most of it comes from: the mean of one stretch, but never a mean across a gap. A path that meets a
// disc twice keeps the brighter meeting.

struct DistScale { near: f32, p: f32, c: f32, pad: f32 }
struct DistSoft {
  light: f32,   // x of the light; below 0: none
  dust: f32,    // x of the dust's middle; below 0: none
  lo: f32,
  hi: f32,
  nebula: u32,
}
const DIST_LIGHT: f32 = 2046.0;
const DIST_DUST: f32 = 1022.0;
const DIST_FAR: f32 = 1e30;

fn dist_hard(t: f32) -> f32 { return select(0.0, t, t > 0.0 && t < DIST_FAR); }
fn dist_nearer(a: f32, b: f32) -> f32 { let m = min(a, b); return select(max(a, b), m, m > 0.0); }
fn dist_before(a: f32, b: f32) -> bool { return a > 0.0 && (b <= 0.0 || a < b); }
fn dist_in(t: f32, metres_per_unit: f32) -> f32 { return t / metres_per_unit; }
fn dist_to_depth(t: f32, near_plane: f32, slant: f32) -> f32 { return select(0.0, near_plane / max(t, 1e-30) * slant, t > 0.0); }
fn dist_from_depth(z: f32, near_plane: f32, slant: f32) -> f32 { return select(0.0, near_plane / max(z, 1e-37) * slant, z > 0.0); }
fn dist_hard_move(d: vec3f, t: f32, step: vec3f) -> vec4f {
  if (t <= 0.0) { return vec4f(d, 0.0); }
  let q = d * t - step; let most = max(abs(q.x), max(abs(q.y), abs(q.z)));
  if (most <= 0.0) { return vec4f(d, 0.0); }
  let n = q / most; let l = length(n);
  return vec4f(n / l, most * l);
}

fn dist_scale(near: f32, depth: f32) -> DistScale { let c = depth / (near + depth); return DistScale(near, near * c, c, 0.0); }
fn dist_scale_open(near: f32) -> DistScale { return DistScale(near, near, 1.0, 0.0); }
fn dist_scale_even(near: f32, depth: f32) -> DistScale { return DistScale(near, depth, 0.0, 0.0); }
fn dist_u(s: DistScale, x: f32) -> f32 {
  if (!(x > 0.0)) { return 0.0; }
  if (x >= DIST_FAR) { return 1.0; }
  return min(x / (s.p + s.c * x), 1.0);
}
fn dist_x(s: DistScale, u: f32) -> f32 { let r = 1.0 - s.c * u; if (r <= 0.0) { return DIST_FAR; } return u * s.p / r; }
fn dist_inverse(s: DistScale, u: f32) -> f32 { let r = 1.0 - s.c * u; return max(r, 0.0) / max(s.near * r + u * s.p, 1e-37); }
fn dist_fits(s: DistScale, x: f32) -> bool { return x >= 0.0 && (x >= DIST_FAR || x <= (s.p + s.c * x) * 1.000001) && (x < DIST_FAR || s.c >= 1.0); }
fn dist_place(s: DistScale, x: f32, steps: f32) -> u32 { return 1u + u32(floor((1.0 - dist_u(s, x)) * steps + 0.5)); }
fn dist_place_u(q: u32, steps: f32) -> f32 { return 1.0 - f32(q - 1u) / steps; }

fn dist_reach(du: f32) -> u32 {
  if (!(du > 1e-5)) { return 0u; }
  return u32(clamp(ceil(31.0 + 3.0 * log2(du + 0.5 / DIST_DUST) - 1e-4), 1.0, 31.0));
}
fn dist_reach_u(k: u32) -> f32 { return select(0.0, exp2((f32(k) - 31.0) / 3.0), k > 0u); }
fn dist_pack(s: DistScale, v: DistSoft) -> u32 {
  var w = 0u;
  if (v.light >= 0.0) { w = dist_place(s, v.light, DIST_LIGHT) | ((v.nebula & 1u) << 21u); }
  if (v.dust >= 0.0) {
    let m = dist_u(s, v.dust);
    w |= (dist_place(s, v.dust, DIST_DUST) << 11u) | (dist_reach(m - dist_u(s, v.lo)) << 22u) | (dist_reach(dist_u(s, v.hi) - m) << 27u);
  }
  return w;
}
fn dist_unpack(s: DistScale, w: u32) -> DistSoft {
  var v = DistSoft(-1.0, -1.0, -1.0, -1.0, (w >> 21u) & 1u);
  let l = w & 0x7ffu; let q = (w >> 11u) & 0x3ffu;
  if (l > 0u) { v.light = dist_x(s, dist_place_u(l, DIST_LIGHT)); }
  if (q > 0u) {
    let m = dist_place_u(q, DIST_DUST); v.dust = dist_x(s, m);
    v.lo = dist_x(s, max(m - dist_reach_u((w >> 22u) & 31u), 0.0));
    v.hi = dist_x(s, min(m + dist_reach_u((w >> 27u) & 31u), 1.0));
  }
  return v;
}
fn dist_empty(w: u32) -> bool { return (w & 0x1fffffu) == 0u; }
fn dist_rank(w: u32) -> u32 {
  let l = w & 0x7ffu; let q = (w >> 11u) & 0x3ffu;
  if (l > 0u) { return 2u * (2047u - l); }
  return select(0xffffu, 4u * (1023u - q), q > 0u);
}
fn dist_shown(s: DistScale, w: u32) -> f32 {
  let l = w & 0x7ffu; let q = (w >> 11u) & 0x3ffu;
  if (l > 0u) { return dist_x(s, dist_place_u(l, DIST_LIGHT)); }
  if (q > 0u) { return dist_x(s, dist_place_u(q, DIST_DUST)); }
  return -1.0;
}
fn dist_ahead(a: DistScale, xa: f32, b: DistScale, xb: f32) -> f32 { return (a.near - b.near) + (xa - xb); }
fn dist_move(old: DistScale, w: u32, next: DistScale, now: f32) -> u32 {
  if (dist_empty(w)) { return 0u; }
  var v = dist_unpack(old, w); let by = now - dist_shown(old, w);
  if (v.light >= 0.0) { v.light = max(v.light + by, 0.0); }
  if (v.dust >= 0.0) { v.dust = max(v.dust + by, 0.0); v.lo = max(v.lo + by, 0.0); v.hi = max(v.hi + by, 0.0); }
  return dist_pack(next, v);
}
fn dist_share(v: DistSoft, x: f32) -> f32 {
  if (v.dust < 0.0) { return 0.0; }
  if (v.hi <= v.lo) { return select(0.0, 1.0, x > v.dust); }
  return clamp((x - v.lo) / (v.hi - v.lo), 0.0, 1.0);
}
