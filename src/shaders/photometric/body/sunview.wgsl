// Views from the suns: for each strong source a few square sheets round the eye, square to its light, and on each texel where along the line
// to the sun the ground first stands in the way, and how much cloud, smoke or rain lies on it between two places. One view answers for all
// that stands on or over the ground (docs/modules.md 2.4): the haze reads it here, the ground for its veils, things that stand on it later.
// Lengths in km, places from the ball's centre on the view's axes. src/photometric/body/sunview.ts lays the sheets and explains them.
struct SunSheet {
  way: vec3f, half: f32,      // towards the sun; half the sheet's width, 0: none
  right: vec3f, body: f32,    // its axes, and the ball it is for
  down: vec3f, pad0: f32,
  at: vec3f, pad1: f32,       // its middle
}
const SUN_VIEWS = 2u;         // sources that have one
const SUN_SHEETS = 3u;        // of each, near to far
const SUN_CELLS = 256.0;
@group(0) @binding(26) var<uniform> sun_sheets: array<SunSheet, 6>;
// x: how far towards the sun the ground reaches (less than this is in its shadow); y: depth of the veil; z, w: where it begins and ends, both along `way`
@group(0) @binding(27) var sun_sheet_view: texture_2d_array<f32>;

struct Open { ground: f32, veil: f32 }   // share of the sun's light that passes each
// A texel stands for ground of many heights: a place counts as in its shadow from three quarters of a texel behind it.
fn open_at(cell: vec2i, layer: u32, w: f32) -> vec2f {
  let t = textureLoad(sun_sheet_view, clamp(cell, vec2i(0), vec2i(i32(SUN_CELLS) - 1)), layer, 0);
  return vec2f(select(0.0, 1.0, w + 1.5 / SUN_CELLS * sun_sheets[layer].half >= t.x), t.y * clamp((t.z - w) / max(t.z - t.w, 1e-6), 0.0, 1.0));
}
// What a source's light has met on the way to p. `fine`: the four texels about it by their nearness; else the nearest one, for places that are averaged anyway.
fn sun_open(body: u32, k: u32, p: vec3f, fine: bool) -> Open {
  var o = Open(1.0, 1.0);
  if (k >= SUN_VIEWS) { return o; }
  var left = 1.0;
  var sum = vec2f(0.0);
  for (var i = 0u; i < SUN_SHEETS && left > 0.0; i++) {
    let layer = k * SUN_SHEETS + i;
    let half = sun_sheets[layer].half;
    if (half <= 0.0 || u32(sun_sheets[layer].body) != body) { break; }
    let q = p - sun_sheets[layer].at;
    let uv = vec2f(dot(q, sun_sheets[layer].right), dot(q, sun_sheets[layer].down)) / half;
    let inner = 1.0 - max(abs(uv.x), abs(uv.y));
    if (inner <= 0.0) { continue; }
    let w = dot(q, sun_sheets[layer].way);
    let g = (uv * 0.5 + 0.5) * SUN_CELLS - select(0.0, 0.5, fine);
    let c = vec2i(floor(g));
    var here = vec2f(0.0);
    if (fine) {
      let f = g - floor(g);
      here = mix(mix(open_at(c, layer, w), open_at(c + vec2i(1, 0), layer, w), f.x), mix(open_at(c + vec2i(0, 1), layer, w), open_at(c + vec2i(1, 1), layer, w), f.x), f.y);
    } else { here = open_at(c, layer, w); }
    // Towards its rim a sheet gives way to the next, wider one; the last to nothing in the way.
    let part = left * smoothstep(0.0, 0.15, inner);
    sum += part * here;
    left -= part;
  }
  return Open(sum.x + left, exp(-sum.y));
}
// The mean over a step of a ray, so that shafts have soft edges: four places on it.
fn sun_over(body: u32, k: u32, p: vec3f, step: vec3f) -> f32 {
  if (k >= SUN_VIEWS) { return 1.0; }
  if (sun_sheets[k * SUN_SHEETS].half <= 0.0) { return 1.0; }
  var s = 0.0;
  for (var i = 0u; i < 4u; i++) { let o = sun_open(body, k, p + step * (f32(i) * 0.25 - 0.375), false); s += o.ground * o.veil; }
  return 0.25 * s;
}
