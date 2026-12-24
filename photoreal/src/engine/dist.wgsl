// Distance, one format for everything that is drawn (MODULES.md 2.2). Twin: dist.ts. Names begin with dist_.
//
// Distances are lengths along the ray from the eye; where light is bent, along its path. Not the straight line to the point.
//
// HARD: the first thing in a pixel that lets no light through. One f32 (r32float) in metres; 0 = nothing. It holds 1 cm to 14 Gpc to 6e-8 of itself.
// NEVER SQUARE IT: (4e26 m)^2 is past the end of f32. Turn it to a kind's unit first (dist_in).
//
// SOFT: what glows or dims along a stretch, and kept tiles. One u32 a texel:
//   bits  0-10  place of the light, 1 to 2047; 0: no light
//   bits 11-20  place of the middle of its dust, 1 to 1023; 0: no dust
//   bit  21     the light is a nebula's
//   bits 22-26  how far the dust reaches before that middle, bits 27-31 past it: 0 not at all, else 2^((k - 31) / 3) of the scale, rounded up
// A word of 0 is empty. The place of the light is where most of it comes from: the mean of one stretch, but never a mean across a gap. A path that meets a
// disc twice keeps the brighter meeting.
//
// THE SCALE. Each tile, layer or copy brings one: places run from its near end (greatest place) to its far end (1). They are made from x, the distance PAST
// THE NEAR END, which the caller measures in the thing's own frame. Do not get x by taking one f32 distance in metres from another: at 1 Gpc a step of f32 is
// 60 pc. Any unit will do, the same for the scale and x. Before the near end or past the far one a place is that end's: ask dist_fits first where it matters,
// a kept tile that does not fit is drawn anew.
//   u = x / (p + c x), 0 at the near end and 1 at the far one; back: x = u p / (1 - c u)
// dist_scale is even in 1 / distance: a step is the same parallax everywhere. dist_scale_open has no far end. dist_scale_even is even in x, for an eye inside
// a thing or one that is far away and thin.
// Words of two scales cannot be compared: dist_ahead. On one scale compare dist_rank, never whole words: their upper bits are the dust's.

struct DistScale { near: f32, p: f32, c: f32, pad: f32 }
struct DistSoft {
  light: f32,   // x of the light; below 0: none
  dust: f32,    // x of the dust's middle; below 0: none
  lo: f32,      // x where the dust begins and ends
  hi: f32,
  nebula: u32,  // 1: the light is a nebula's
}
const DIST_LIGHT: f32 = 2046.0;  // steps of the light's place
const DIST_DUST: f32 = 1022.0;   // and of the dust's
const DIST_FAR: f32 = 1e30;      // stands for without end: farther than anything, still finite when added to

// ------------------------------------------------------------ hard
// What a hard store keeps of t: nothing for a miss, for what is behind the eye, and for what is no number.
fn dist_hard(t: f32) -> f32 { return select(0.0, t, t > 0.0 && t < DIST_FAR); }
fn dist_nearer(a: f32, b: f32) -> f32 { let m = min(a, b); return select(max(a, b), m, m > 0.0); }
// a is there, and in front of b or b is nothing.
fn dist_before(a: f32, b: f32) -> bool { return a > 0.0 && (b <= 0.0 || a < b); }
fn dist_in(t: f32, metres_per_unit: f32) -> f32 { return t / metres_per_unit; }
// Reversed depth without a far plane (depth32float) and back; `slant`: length of the ray for each length along the view axis. 0 is nothing in both.
fn dist_to_depth(t: f32, near_plane: f32, slant: f32) -> f32 { return select(0.0, near_plane / max(t, 1e-30) * slant, t > 0.0); }
fn dist_from_depth(z: f32, near_plane: f32, slant: f32) -> f32 { return select(0.0, near_plane / max(z, 1e-37) * slant, z > 0.0); }
// The same point from an eye that has gone `step` on (unit of t): the way to it, and its distance. d has length 1. Straight rays only.
fn dist_hard_move(d: vec3f, t: f32, step: vec3f) -> vec4f {
  if (t <= 0.0) { return vec4f(d, 0.0); }
  let q = d * t - step; let most = max(abs(q.x), max(abs(q.y), abs(q.z)));
  if (most <= 0.0) { return vec4f(d, 0.0); }
  let n = q / most; let l = length(n);
  return vec4f(n / l, most * l);
}

// ------------------------------------------------------------ the scale
fn dist_scale(near: f32, depth: f32) -> DistScale { let c = depth / (near + depth); return DistScale(near, near * c, c, 0.0); } // near > 0
fn dist_scale_open(near: f32) -> DistScale { return DistScale(near, near, 1.0, 0.0); }                                          // near > 0
fn dist_scale_even(near: f32, depth: f32) -> DistScale { return DistScale(near, depth, 0.0, 0.0); }                             // near may be 0
fn dist_u(s: DistScale, x: f32) -> f32 {
  if (!(x > 0.0)) { return 0.0; }
  if (x >= DIST_FAR) { return 1.0; }
  return min(x / (s.p + s.c * x), 1.0);
}
// DIST_FAR at the end of an open scale.
fn dist_x(s: DistScale, u: f32) -> f32 { let r = 1.0 - s.c * u; if (r <= 0.0) { return DIST_FAR; } return u * s.p / r; }
// 1 / distance from the eye, 0 at the end of an open scale: what a move needs of something that far.
fn dist_inverse(s: DistScale, u: f32) -> f32 { let r = 1.0 - s.c * u; return max(r, 0.0) / max(s.near * r + u * s.p, 1e-37); }
fn dist_fits(s: DistScale, x: f32) -> bool { return x >= 0.0 && (x >= DIST_FAR || x <= (s.p + s.c * x) * 1.000001) && (x < DIST_FAR || s.c >= 1.0); }
fn dist_place(s: DistScale, x: f32, steps: f32) -> u32 { return 1u + u32(floor((1.0 - dist_u(s, x)) * steps + 0.5)); }
fn dist_place_u(q: u32, steps: f32) -> f32 { return 1.0 - f32(q - 1u) / steps; }

// ------------------------------------------------------------ soft
// Never too short, also after the middle was rounded; at most 1.26 times too long, and a step.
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
// Order of two texels on ONE scale, by what they show (light, else dust): farther is more, 0xffff for nothing.
fn dist_rank(w: u32) -> u32 {
  let l = w & 0x7ffu; let q = (w >> 11u) & 0x3ffu;
  if (l > 0u) { return 2u * (2047u - l); }
  return select(0xffffu, 4u * (1023u - q), q > 0u);
}
// x of what a texel shows: its light, else its dust; below 0 for nothing. A tile is moved over by this.
fn dist_shown(s: DistScale, w: u32) -> f32 {
  let l = w & 0x7ffu; let q = (w >> 11u) & 0x3ffu;
  if (l > 0u) { return dist_x(s, dist_place_u(l, DIST_LIGHT)); }
  if (q > 0u) { return dist_x(s, dist_place_u(q, DIST_DUST)); }
  return -1.0;
}
// How far xa on one scale lies behind xb on another (the same unit): below 0, it is nearer. The near ends are taken from each other first.
fn dist_ahead(a: DistScale, xa: f32, b: DistScale, xb: f32) -> f32 { return (a.near - b.near) + (xa - xb); }
// A texel taken over to another eye: `now` is the x, on the new scale and ray, of the point that dist_shown gave on the old one (DIST_FAR for DIST_FAR).
// Light and dust go along by the same length. Each move rounds once more, by half a step at most. Ask dist_fits(next, now) first.
fn dist_move(old: DistScale, w: u32, next: DistScale, now: f32) -> u32 {
  if (dist_empty(w)) { return 0u; }
  var v = dist_unpack(old, w); let by = now - dist_shown(old, w);
  if (v.light >= 0.0) { v.light = max(v.light + by, 0.0); }
  if (v.dust >= 0.0) { v.dust = max(v.dust + by, 0.0); v.lo = max(v.lo + by, 0.0); v.hi = max(v.hi + by, 0.0); }
  return dist_pack(next, v);
}
// Share of a texel's dust that lies in front of x: for a hard thing, a star or another layer that stands in it. Its dust counts as even.
fn dist_share(v: DistSoft, x: f32) -> f32 {
  if (v.dust < 0.0) { return 0.0; }
  if (v.hi <= v.lo) { return select(0.0, 1.0, x > v.dust); }
  return clamp((x - v.lo) / (v.hi - v.lo), 0.0, 1.0);
}
