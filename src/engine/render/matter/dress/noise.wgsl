// source: cloud/wild-worlds a1f5b459d living-ground/draw main.rs, more.rs
fn old_hash(x: i32, y: i32, z: i32) -> f32 {
  return f32(lattice_star(u32(x), u32(y), u32(z), 0u) & 0xffffffu) / 8388608.0 - 1.0;
}
fn old_noise(p: vec3f) -> f32 {
  let c = floor(p);
  let t = p - c;
  let w = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let i = vec3i(c);
  // source: OURS, one call in a loop, so that a compiler that copies functions into their callers copies the hash once
  var h = array<f32, 8>();
  for (var k = 0; k < 8; k++) { h[k] = old_hash(i.x + (k & 1), i.y + ((k >> 1u) & 1), i.z + (k >> 2u)); }
  let a = mix(mix(h[0], h[1], w.x), mix(h[2], h[3], w.x), w.y);
  let b = mix(mix(h[4], h[5], w.x), mix(h[6], h[7], w.x), w.y);
  return mix(a, b, w.z);
}
fn old_fbm(p0: vec3f, n: i32) -> f32 {
  var p = p0;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < n; i++) { s += a * old_noise(p); a *= 0.5; p = vec3f(p.x * 1.6 + p.y * 1.2 + 3.7, p.y * 1.6 - p.x * 1.2 + 1.3, p.z * 2.0 + 5.1); }
  return s;
}
fn old_h1(i: i32, s: i32) -> f32 {
  return f32(lattice_star(u32(i), u32(s), 0u, 0u) & 0xffffffu) / 16777216.0;
}
fn old_sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn old_smooth(a: f32, b: f32, x: f32) -> f32 { let t = old_sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
struct OldBasis { a: vec3f, b: vec3f }
fn old_basis(n: vec3f) -> OldBasis {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return OldBasis(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y));
}
fn old_cells(x: f32, y: f32) -> f32 {
  let i = floor(x);
  let j = floor(y);
  var a = 9.0;
  var b = 9.0;
  for (var q = -1; q < 2; q++) { for (var p = -1; p < 2; p++) {
    let u = i + f32(p);
    let v = j + f32(q);
    let dx = u + 0.5 + 0.45 * old_noise(vec3f(u * 7.31 + 0.5, v * 5.17 + 0.5, 1.5)) - x;
    let dy = v + 0.5 + 0.45 * old_noise(vec3f(u * 7.31 + 0.5, v * 5.17 + 0.5, 8.5)) - y;
    let d = dx * dx + dy * dy;
    if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
  } }
  return sqrt(b) - sqrt(a);
}
