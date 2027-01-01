// #import ../../../../../core/random/lattice.wgsl
// source: coast/noise.rs, the same numbers for the same place
fn shore_hash(a: i32, b: i32, c: i32, seed: u32) -> u32 { return lattice_weather(u32(a), u32(b), u32(c), seed); }
fn shore_bit(h: u32, k: u32) -> f32 {
  var x = h ^ (k * 0x9e3779b9u + 0x7f4a7c15u);
  x = (x ^ (x >> 16u)) * 0x45d9f3bu;
  x = (x ^ (x >> 16u)) * 0x45d9f3bu;
  return f32((x ^ (x >> 16u)) >> 8u) / 16777216.0;
}
fn shore_bell(h: u32, k: u32) -> f32 {
  return (shore_bit(h, k) + shore_bit(h, k + 101u) + shore_bit(h, k + 202u) + shore_bit(h, k + 303u) - 2.0) * 1.732;
}
// source: coast/noise.rs grad, twelve ways to the edges of a cube: the first of the pair, the second, and their signs
fn shore_grad(h: u32, p: vec3f) -> f32 {
  let k = h & 15u;
  let pair = select(select(p.xy, p.xz, k >= 4u), p.yz, k >= 8u && k != 12u && k != 13u);
  let flat2 = select(pair, p.xy, k >= 12u && k < 14u);
  let flip = select(vec2f(1.0), vec2f(-1.0, 1.0), k == 1u || k == 5u || k == 9u || k == 13u || k == 14u)
    * select(vec2f(1.0), vec2f(1.0, -1.0), k == 2u || k == 6u || k == 10u)
    * select(1.0, -1.0, k == 3u || k == 7u || k == 11u || k == 15u);
  return dot(flat2, flip);
}
fn shore_noise(p: vec3f, seed: u32) -> f32 {
  let low = floor(p);
  let f = p - low;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let cell = vec3i(low);
  var line = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  for (var i = 0u; i < 4u; i++) {
    let at = vec2i(i32(i & 1u), i32(i >> 1u));
    let a = shore_grad(shore_hash(cell.x, cell.y + at.x, cell.z + at.y, seed) >> 7u, f - vec3f(0.0, vec2f(at)));
    let b = shore_grad(shore_hash(cell.x + 1, cell.y + at.x, cell.z + at.y, seed) >> 7u, f - vec3f(1.0, vec2f(at)));
    line[i] = a + (b - a) * w.x;
  }
  let near = line[0] + (line[1] - line[0]) * w.y;
  let far = line[2] + (line[3] - line[2]) * w.y;
  return near + (far - near) * w.z;
}
