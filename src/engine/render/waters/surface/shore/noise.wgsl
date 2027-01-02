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
  var sum = 0.0;
  for (var i = 0; i < 8; i++) {
    let x = i & 1;
    let y = (i >> 1u) & 1;
    let z = i >> 2u;
    let share = select(1.0 - w.x, w.x, x == 1) * select(1.0 - w.y, w.y, y == 1) * select(1.0 - w.z, w.z, z == 1);
    sum += share * shore_grad(shore_hash(cell.x + x, cell.y + y, cell.z + z, seed) >> 7u, vec3f(f.x - f32(x), f.y - f32(y), f.z - f32(z)));
  }
  return sum;
}
// source: coast/sea.rs size, waves of a sea differ in height as Rayleigh has it, and neighbours are alike
fn shore_size_part(seed: u32, n: i32, crestM: f32, k: i32) -> f32 {
  let g = (0.55 * shore_bell(shore_hash(n - 1, k, 0, seed), 1u) + shore_bell(shore_hash(n, k, 0, seed), 1u)
    + 0.55 * shore_bell(shore_hash(n + 1, k, 0, seed), 1u)) / 1.267;
  return (0.86 * g + 1.8 * shore_noise(vec3f(crestM / 85.0, f32(n) * 0.71, f32(k) * 3.7), seed + 5u)) * 0.5;
}
fn shore_size(seed: u32, n: i32, crestM: f32) -> f32 {
  let a = shore_size_part(seed, n, crestM, 1);
  let b = shore_size_part(seed, n, crestM, 2);
  return clamp(sqrt(a * a + b * b), 0.12, 1.9);
}
fn shore_late(seed: u32, n: i32, crestM: f32) -> f32 {
  return clamp(0.10 * shore_bell(shore_hash(n, 9, 9, seed), 2u) + 0.10 * shore_noise(vec3f(crestM / 60.0, f32(n) * 0.63, 0.5), seed + 6u), -0.33, 0.33);
}
