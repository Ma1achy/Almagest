// Where a compact march ray goes. The march always dispatches over a dense
// grid of rays; with fewer rays than half-resolution texels that grid is
// smaller than the picture and each ray owns a cell of it, of which it
// samples one part per frame (`phase` rotates it). These functions are the
// whole pattern: the march places its rays with them and
// dust-volume-resolve.wgsl finds them with them. A per-tile density map
// replaces them by a lookup, without touching either caller.
//
// code = density + 4 * phase + flags. Density 0: every texel, 1: a
// checkerboard (cell 2 x 1), 2: one texel in each 2 x 2 block, 3: one ray in
// each 1.5 x 1.5 texels (3 x 3 output pixels, one of them per frame).
const DV_RAY_NO_CLUSTERS: u32 = 64u; // compact complexes are drawn, not hit
const DV_RAY_FOOT: u32 = 256u;       // from this bit up: field footprint in 1/16 texel (0: one texel)
const DV_RAY_NINTH = array<vec2f, 9>(vec2f(1.0, 1.0), vec2f(0.0, 0.0), vec2f(2.0, 2.0), vec2f(2.0, 0.0), vec2f(0.0, 2.0),
  vec2f(1.0, 0.0), vec2f(1.0, 2.0), vec2f(0.0, 1.0), vec2f(2.0, 1.0));
// Cell of one ray and side of the part it samples in one frame, in half-resolution texels.
fn dv_ray_cell(code: u32) -> vec2f {
  let d = code & 3u;
  if (d == 3u) { return vec2f(1.5); }
  return vec2f(select(1.0, 2.0, d > 0u), select(1.0, 2.0, d > 1u));
}
fn dv_ray_part(code: u32) -> f32 { return select(1.0, 0.5, (code & 3u) == 3u); }
// First corner of that part.
fn dv_ray_texel(c: vec2<u32>, code: u32) -> vec2f {
  let density = code & 3u;
  let phase = (code >> 2u) & 15u;
  let g = vec2f(c);
  if (density == 0u) { return g; }
  if (density == 1u) { return vec2f(2.0 * g.x + f32((c.y + phase) & 1u), g.y); }
  if (density == 3u) { var ninth = DV_RAY_NINTH; return 1.5 * g + 0.5 * ninth[phase % 9u]; }
  // Diagonal first, so two consecutive frames already form a checkerboard.
  return 2.0 * g + vec2f(f32((phase ^ (phase >> 1u)) & 1u), f32(phase & 1u));
}
// Side of the ray's field footprint in output pixels.
fn dv_ray_foot(code: u32) -> f32 { return select(2.0, f32(code / DV_RAY_FOOT) / 8.0, code >= DV_RAY_FOOT); }
