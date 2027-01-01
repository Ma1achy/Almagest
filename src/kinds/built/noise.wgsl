// source: cloud/space-builders, space-stations, instruments, spacecraft math.rs
fn made_step(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn made_grad(i: u32, j: u32, k: u32, s: u32) -> u32 {
  return lattice_skin(i, j, k, s);
}
fn made_corner(c: vec3u, d: vec3f, s: u32) -> f32 {
  let h = made_grad(c.x, c.y, c.z, s);
  let u = select(d.y, d.x, (h & 8u) == 0u);
  var w = select(select(d.z, d.x, (h & 2u) == 0u), d.y, (h & 4u) == 0u);
  if ((h & 12u) == 0u) { w = d.z; }
  return select(-u, u, (h & 1u) == 0u) + select(-w, w, (h & 16u) == 0u);
}
fn made_noise_in(c: vec3u, t: vec3f, s: u32) -> f32 {
  let q = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let a = mix(made_corner(c, t, s), made_corner(vec3u(c.x + 1u, c.y, c.z), t - vec3f(1.0, 0.0, 0.0), s), q.x);
  let b = mix(made_corner(vec3u(c.x, c.y + 1u, c.z), t - vec3f(0.0, 1.0, 0.0), s), made_corner(vec3u(c.x + 1u, c.y + 1u, c.z), t - vec3f(1.0, 1.0, 0.0), s), q.x);
  let e = mix(made_corner(vec3u(c.x, c.y, c.z + 1u), t - vec3f(0.0, 0.0, 1.0), s), made_corner(vec3u(c.x + 1u, c.y, c.z + 1u), t - vec3f(1.0, 0.0, 1.0), s), q.x);
  let f = mix(made_corner(vec3u(c.x, c.y + 1u, c.z + 1u), t - vec3f(0.0, 1.0, 1.0), s), made_corner(vec3u(c.x + 1u, c.y + 1u, c.z + 1u), t - vec3f(1.0, 1.0, 1.0), s), q.x);
  return mix(mix(a, b, q.y), mix(e, f, q.y), q.z);
}
fn made_whole(x: f32) -> u32 { return bitcast<u32>(i32(floor(x))); }
fn made_noise(p: vec3f, s: u32) -> f32 { return made_noise_in(vec3u(made_whole(p.x), made_whole(p.y), made_whole(p.z)), p - floor(p), s); }
fn made_fbm(p: vec3f, oct: u32, gain: f32, foot: f32, s: u32) -> f32 {
  var a = 1.0; var f = 1.0; var r = 0.0;
  for (var o = 0u; o < oct; o++) {
    let k = 1.0 - made_step(0.25, 0.6, foot * f);
    if (k <= 0.0) { break; }
    r += a * k * made_noise(p * f + f32(o) * 17.13, s + o);
    a *= gain; f *= 2.03;
  }
  return r;
}
struct Cells { a: f32, b: f32, id: u32 }
fn made_cells_in(cell: vec3u, t: vec3f, s: u32) -> Cells {
  var o = Cells(9.0, 9.0, 0u);
  for (var i = 0u; i < 3u; i++) { for (var j = 0u; j < 3u; j++) { for (var k = 0u; k < 3u; k++) {
    let h = made_grad(cell.x + i - 1u, cell.y + j - 1u, cell.z + k - 1u, s);
    let q = vec3f(f32(i), f32(j), f32(k)) - 1.0 + vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
    let d = length(q - t);
    if (d < o.a) { o.b = o.a; o.a = d; o.id = h; } else if (d < o.b) { o.b = d; }
  } } }
  return o;
}
fn made_cells(p: vec3f, s: u32) -> Cells { return made_cells_in(vec3u(made_whole(p.x), made_whole(p.y), made_whole(p.z)), p - floor(p), s); }
