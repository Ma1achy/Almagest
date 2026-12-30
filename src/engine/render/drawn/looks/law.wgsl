// #import ../../../../core/random/lattice.wgsl

// source: nested dart throwing: a mark stands at the same place at every finer level, so marks come and none move.
const DRAWN_CAP: i32 = 4;
const DRAWN_SOFT: f32 = 0.25;
const DRAWN_SLAB: f32 = 0.1;

fn drawn_word(cell: vec3u, level: i32, lane: u32, seed: u32) -> f32 {
  let word = lattice_terrain(cell.x, cell.y, cell.z, seed + u32(level) * 0x9e3779b1u + lane * 0x85ebca6bu);
  return f32(word >> 8u) / 16777216.0;
}

fn drawn_cell(anchor: vec3u, local: vec3f) -> vec3u {
  return vec3u(anchor.x + u32(i32(local.x)), anchor.y + u32(i32(local.y)), anchor.z + u32(i32(local.z)));
}

fn drawn_mark(r: vec3f, anchors: array<vec3u, 5>, fracs: array<vec3f, 5>, level: i32, offset: vec3f, seed: u32) -> vec4f {
  let size = pow(2.0, f32(level));
  let own = floor(fracs[0] + r / size) + offset;
  let centre = own - fracs[0] + vec3f(0.5);
  var mark = vec3f(0.0);
  var rank = 0.0;
  var born = 0;
  for (var k = DRAWN_CAP; k >= 0; k = k - 1) {
    let wide = pow(2.0, f32(k));
    let local = floor(fracs[k] + centre / wide);
    let low = (local - fracs[k]) * wide;
    let high = low + vec3f(wide);
    let inside = mark.x >= low.x && mark.x < high.x && mark.y >= low.y && mark.y < high.y && mark.z >= low.z && mark.z < high.z;
    if (k == DRAWN_CAP || !inside) {
      let cell = drawn_cell(anchors[k], local);
      let jitter = vec3f(drawn_word(cell, level + k, 0u, seed), drawn_word(cell, level + k, 1u, seed), drawn_word(cell, level + k, 2u, seed));
      mark = low + jitter * wide;
      rank = drawn_word(cell, level + k, 3u, seed);
      born = k;
    }
  }
  return vec4f(mark * size, f32(born) + rank);
}

fn drawn_grown(born_rank: f32, spacing_log: f32, level: i32) -> f32 {
  if (born_rank >= 1.0) { return 1.0; }
  let f = clamp(f32(level) + 1.0 - spacing_log, 0.0, 1.0);
  let share = (pow(8.0, f) - 1.0) / 7.0;
  return clamp((share * (1.0 + DRAWN_SOFT) - born_rank) / DRAWN_SOFT, 0.0, 1.0);
}

fn drawn_slab(height: f32, spacing: f32) -> f32 {
  return clamp((0.5 * spacing - abs(height)) / (DRAWN_SLAB * spacing), 0.0, 1.0);
}

fn drawn_screen(at: vec3f, right: vec3f, down: vec3f, back: vec3f, focal: f32, centre: vec2f) -> vec3f {
  let depth = -dot(back, at);
  return vec3f(centre + focal / max(depth, 1.0e-20) * vec2f(dot(right, at), dot(down, at)), depth);
}
