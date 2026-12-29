// Follows march.wgsl. The march for the pixels of a picture, a small tile a pass: planes that body/living/world.wgsl reads, each kept as the mean of the rays so far.
// All of it is for one unit of star outside the air, in the picture's three channels: `to` holds each band's share of a channel.
struct Picture { right: vec4f, down: vec4f, back: vec4f, eye: vec4f, rows: vec4u, to: array<vec4f, 10>, was: array<vec4f, 4> }   // axes of the view in this frame, w: focal length, width, height, px; the eye, w: rays held; first column and row, number of the ray, 1: ground known + 2 * place of the tile on the sheet; to[0].w: share of the hills' height, 1: `ends` holds this view's distances; was: of a moving view, the axes and the eye of the picture in `before`, whose w is the share that this ray counts for, 0: nothing is carried on; was[2].w: 1, one pixel of each four is traced
@group(0) @binding(7) var<uniform> pic: Picture;
@group(0) @binding(8) var before: texture_2d_array<f32>;
@group(0) @binding(9) var sheet: texture_storage_2d_array<rgba16float, write>;   // tiles beside each other, SHEET a row; layer.ts copies them to their places
@group(0) @binding(10) var ends: texture_2d<f32>;                     // km to the ground the trace met in this view, 0: none
fn in_three(x: Bands) -> vec3f {
  return x.a.x * pic.to[0].xyz + x.a.y * pic.to[1].xyz + x.a.z * pic.to[2].xyz + x.a.w * pic.to[3].xyz + x.b.x * pic.to[4].xyz
    + x.b.y * pic.to[5].xyz + x.b.z * pic.to[6].xyz + x.b.w * pic.to[7].xyz + x.c.x * pic.to[8].xyz + x.c.y * pic.to[9].xyz;
}
// Light of the whole sky on level ground (Air::skyfall): the table's row after its mean light.
fn skyfall(mu: f32) -> Bands { let j = loc(at_mean(), n_mean(), mu); let o = of_m() + n_shell() * n_mean() * 3u + j.i; return mix_(pick(o), pick(o + 1u), j.f); }
const TILE = 16u;
const SHEET = 16u;
// A moving view goes on from the picture before it: what that one saw where this ray's cloud stands, and for the ground where this ray's ground is. Without it each picture is one ray a pixel, and all of them are grain.
var<private> carry: array<vec4f, 5>;
// Reads planes `from` to `to` where the picture before had the place t km along d; far_: the plane whose w is a distance. False where it did not see that place.
fn carried(d: vec3f, t: f32, from_: u32, to_: u32, far_: u32) -> bool {
  let q = pic.eye.xyz + d * t - pic.was[3].xyz; let ahead = -dot(q, pic.was[2].xyz); if (ahead <= 0.0) { return false; } let size = vec2f(pic.down.w, pic.back.w); let l = length(q);
  let s = vec2f(dot(q, pic.was[0].xyz), dot(q, pic.was[1].xyz)) / ahead * pic.right.w + 0.5 * size; if (any(s < vec2f(0.0)) || any(s >= size)) { return false; }
  let u = clamp(s, vec2f(0.5), size - 0.5) - 0.5; let low = floor(u); let f = u - low; var all = 0.0; var there = 0.0; for (var k = from_; k <= to_; k++) { carry[k] = vec4f(0.0); }
  for (var i = 0u; i < 4u; i++) {
    let o = vec2f(f32(i & 1u), f32(i >> 1u)); let at = vec2u(min(low + o, size - 1.0)); let was = textureLoad(before, at, far_, 0).w; let w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
    // What stood there and was nearer or farther by a third is something else. Rays that met nothing count at a cloud's edge, not at the ground's.
    if (w <= 0.0 || (was <= 0.0 && from_ > 0u) || (was > 0.0 && abs(was - l) > 0.35 * l + 0.2)) { continue; }
    all += w; if (was > 0.0) { there += w; } for (var k = from_; k <= to_; k++) { carry[k] += w * textureLoad(before, at, k, 0); }
  }
  if (all < 0.25) { return false; } for (var k = from_; k <= to_; k++) { carry[k] /= all; } if (there > 0.0) { carry[far_].w = max(carry[far_].w * all / there + t - l, 1e-3); } return true;
}
var<private> own: array<vec4f, 5>;                                     // what this ray found
// Writes a pixel. A moving view traces one of each four (`was[2].w`) and carries the other three on; where there is nothing to carry they are as their neighbour. seen: the ray went through this one. ground: km to the ground there, 0: none.
fn keep(at: vec2u, seen: bool, ground: f32) {
  var v = own; let n = pic.rows.w >> 1u; let thin = pic.was[2].w > 0.0;
  if (pic.eye.w > 0.0) { for (var k = 0u; k < 5u; k++) { v[k] = mix(textureLoad(before, at, k, 0), own[k], 1.0 / (pic.eye.w + 1.0)); } }
  if (pic.was[3].w > 0.0) {
    let size = vec2f(pic.down.w, pic.back.w); let m = (vec2f(at) + 0.5 - 0.5 * size) / pic.right.w; let mid = normalize(pic.right.xyz * m.x + pic.down.xyz * m.y - pic.back.xyz); let new_ = select(0.0, pic.was[3].w, seen);
    // A ray that met no cloud where the last picture had one is at an edge: it speaks of the same place.
    var place = own[1].w; if (place <= 0.0) { place = textureLoad(before, at, 1u, 0).w; }
    if (place > 0.0) { if (carried(mid, min(place, 6e4), 0u, 1u, 1u)) { if (v[1].w <= 0.0) { v[1].w = carry[1].w; } if (carry[1].w <= 0.0) { carry[1].w = v[1].w; } v[0] = mix(carry[0], v[0], new_); v[1] = mix(carry[1], v[1], new_); } }   // a mean with nowhere is nowhere
    if (ground > 0.0) { if (carried(mid, min(ground, 6e4), 2u, 4u, 4u)) { for (var k = 2u; k < 5u; k++) { v[k] = mix(carry[k], v[k], new_); } } }
  }
  let wide = select(TILE, 2u * TILE, thin); for (var k = 0u; k < 5u; k++) { textureStore(sheet, at - pic.rows.xy + wide * vec2u(n % SHEET, n / SHEET), k, v[k]); }
}
// The sixteen rays of a pixel stand in sixteen squares of it, each somewhere in its own (render.rs `draw`, 16 samples). `turn` is the order they are drawn in, so that the first few lie well apart.
fn turn(ray_: u32) -> u32 { let order = array<u32, 16>(0u, 10u, 2u, 8u, 5u, 15u, 7u, 13u, 1u, 11u, 3u, 9u, 4u, 14u, 6u, 12u); return order[ray_ % 16u]; }
fn spot(x: i32, y: i32, nth: u32) -> vec2f { let h = hash(x, y, i32(nth), 9u); return (vec2f(f32(nth % 4u), f32(nth / 4u)) + vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0) / 4.0; }
// Where a ray ends whose pixel has ground `h` km high. The trace met it on the ray through the pixel's middle; this one ends where it comes to that height, less from high up: near the edge of
// a planet a kilometre of height is many of the haziest air, and the old pictures from orbit had no hills (place.ts hillsAt). One that passes over them ends where it is lowest.
fn stops(o: vec3f, d: vec3f, h: f32, share: f32) -> f32 { let there = crosses(o, d, h * share, false); return select(max(-dot(vec3f(o.xy, o.z + sky.r), d), 0.0), there, there > 0.0); }
@compute @workgroup_size(4, 4) fn draw(@builtin(global_invocation_id) g: vec3u) {
  let size = vec2u(vec2f(pic.down.w, pic.back.w)); let thin = pic.was[2].w > 0.0; let first = g.xy * select(1u, 2u, thin) + pic.rows.xy; if (any(first >= size)) { return; }
  // Of each four in turn: the two across from each other first.
  let of_ = pic.rows.z & 3u; let at = select(first, min(first + vec2u((of_ + 1u) >> 1u & 1u, of_ & 1u), size - 1u), thin);
  let nth = turn(pic.rows.z); let q = (vec2f(at) + spot(i32(at.x), i32(at.y), nth) - 0.5 * vec2f(size)) / pic.right.w; let d = normalize(pic.right.xyz * q.x + pic.down.xyz * q.y - pic.back.xyz); let o = pic.eye.xyz; let px = 1.0 / pic.right.w;
  // grain of render.rs `draw`, another for every ray of the pixel
  let jit = fract(f32(hash(i32(at.x), i32(at.y), 77, 5u) & 0xffffu) / 65536.0 + f32(nth) * 0.618034);
  var far = 1e30; if ((pic.rows.w & 1u) != 0u) { let e = textureLoad(ends, at, 0).x; if (e > 0.0) {
    let m = (vec2f(at) + 0.5 - 0.5 * vec2f(size)) / pic.right.w; far = stops(o, d, height_of(o + normalize(pic.right.xyz * m.x + pic.down.xyz * m.y - pic.back.xyz) * e), pic.to[0].w);
  } }
  let r = ray_to(o, d, px, jit, far); let c = exp(-r.cloud);
  own[0] = vec4f(in_three(r.light), c); own[1] = vec4f(in_three(r.left) * c, min(r.place, 6e4));
  // What reaches the ground there (render.rs `ground`): the beam, the light of the whole sky, the sky's mean light that water mirrors, and the cloud toward the star.
  var sun = vec3f(0.0); var sky_ = vec3f(0.0); var mean = vec3f(0.0); var ts = 0.0;
  if (r.ground > 0.0) {
    let p = o + d * r.ground; let up = up_at(p); let z = max(height_of(p), 0.0); let mu = dot(up, way.star.xyz); let foot = max(r.ground * px, 0.004);
    if (mu > -0.12) { ts = star_soft(p + up * 0.01, foot, 12u, min(0.12 + foot * 0.02, 1.0), 0.5); }
    sun = in_three(sun_at(z + 0.02, mu)); sky_ = in_three(skyfall(mu)); mean = in_three(diffuse(z + 0.02, mu).j); ts = max(ts, 0.0);
  }
  own[2] = vec4f(sun, exp(-0.55 * ts));
  let mu1 = select(0.1, max(dot(up_at(o + d * r.ground), way.star.xyz), 0.1), r.ground > 0.0); let thru = 1.0 / (1.0 + 0.105 * ts * mu1);
  own[3] = vec4f(sky_, thru); own[4] = vec4f(mean, min(r.ground, 6e4)); keep(at, true, r.ground);
  if (thin) { for (var k = 0u; k < 4u; k++) {
    let q2 = first + vec2u(k & 1u, k >> 1u); if (all(q2 == at) || any(q2 >= size)) { continue; } let m = (vec2f(q2) + 0.5 - 0.5 * vec2f(size)) / pic.right.w; keep(q2, false, max(crosses(o, normalize(pic.right.xyz * m.x + pic.down.xyz * m.y - pic.back.xyz), 0.0, false), 0.0));
  } }
}
