// Follows field.wgsl. Depth of cloud toward the star on a block of points over a page: `SunVol::build` of kinds/weather/core/src/sunvol.rs. Filled from the top level down, a tile of one level a
// dispatch: a point's depth is that of the place its ray meets one level higher, and the short stretch between through the true field.
struct Fill { c: vec4f, e: vec4f, n: vec4f, star: vec4f, k: vec4f, at: vec4u, from_: vec4u }   // the block's axes and the way to the star, in this frame; k: cell, half width, top, km; at: first number, cells a side, levels, this level; from_: the tile's first cell, its width
@group(0) @binding(4) var<uniform> fill: Fill;
@group(0) @binding(5) var<storage, read_write> toward: array<u32>;   // two halves a word: neighbours along a row
fn depth_of(i: u32) -> f32 { return unpack2x16float(toward[i >> 1u])[i & 1u]; }
fn level_z(k: u32) -> f32 { let x = f32(k) / f32(fill.at.z - 1u); return fill.k.z * (0.55 * x + 0.45 * x * x); }
fn above_at(u: vec2f, k: u32) -> f32 {
  let n = fill.at.y; let i = vec2u(u); let f = u - vec2f(i); let a = fill.at.x + (k * n + i.y) * n + i.x;
  return mix(mix(depth_of(a), depth_of(a + 1u), f.x), mix(depth_of(a + n), depth_of(a + n + 1u), f.x), f.y);
}
fn star_depth_at(id: vec2u, n: u32, k: u32) -> f32 {
  if (k + 1u >= fill.at.z) { return 0.0; }
  let cell = fill.k.x; let x = ((vec2f(id) + 0.5) * cell - fill.k.y) / sky.r; let t = length(x); let q = select(sin(t) / max(t, 1e-9), 1.0, t < 1e-6);
  let d = normalize(fill.c.xyz * cos(t) + fill.e.xyz * (x.x * q) + fill.n.xyz * (x.y * q)); let z = level_z(k); let rr = sky.r + z; let p = d * rr - vec3f(0.0, 0.0, sky.r); let s = fill.star.xyz; let m = dot(d, s);
  if (m < -0.05) { return 300.0; }
  // way along the ray to the next level, on a round planet
  let dz = level_z(k + 1u) - z; let w = 2.0 * rr * dz + dz * dz; let root = sqrt(rr * rr * m * m + w); let l = select(root - rr * m, w / (rr * m + root), m > 0.0);
  let end = vec3f(p.xy, p.z + sky.r) + s * l; let v = vec3f(dot(end, fill.e.xyz), dot(end, fill.n.xyz), dot(end, fill.c.xyz)) / length(end); var far = 0.0;
  if (v.z > 0.0) { let o = length(v.xy); let u = v.xy * (select(atan2(o, v.z) / max(o, 1e-9), 1.0, o < 1e-9) * sky.r / cell) + f32(n) * 0.5 - 0.5; if (all(u >= vec2f(0.0)) && all(u < vec2f(f32(n) - 1.001))) { far = above_at(u, k + 1u); } }
  if (far > 60.0) { return far; }
  // clear air is leapt over
  if (clear_way(p, z, dz / l) > l) { return far; }
  let ns = u32(clamp(ceil(l / (1.4 * cell)), 1.0, 24.0)); var sum = 0.0;
  for (var a = 0u; a < ns; a++) { let at = p + s * (l * (f32(a) + 0.5) / f32(ns)); let c = cloud_at(at, cell * 0.6); sum += c.drops + c.ice; if (c.c[11] > 0.5) { sum += rain_at(at, cell * 0.6, c); } }
  return far + sum * l / f32(ns);
}
// One invocation makes two neighbours and writes their word once. Blocks have an even number of cells a side, and tiles begin at even ones.
@compute @workgroup_size(4, 8) fn stars(@builtin(global_invocation_id) g: vec3u) {
  let id = vec2u(2u * g.x, g.y) + fill.from_.xy; let n = fill.at.y; if (2u * g.x >= fill.from_.z || g.y >= fill.from_.z || id.x >= n || id.y >= n) { return; }
  let k = fill.at.w; let me = fill.at.x + (k * n + id.y) * n + id.x; toward[me >> 1u] = pack2x16float(min(vec2f(star_depth_at(id, n, k), star_depth_at(id + vec2u(1u, 0u), n, k)), vec2f(6e4)));
}
