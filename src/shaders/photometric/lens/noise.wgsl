// The noise of the lensing study (scene.py: _h, noise, fbm), word for word: the same whole numbers, so the same galaxies and the same grain on stars.
fn old_h(i: i32, j: i32, k: i32, s: i32) -> f32 {
  var n = (bitcast<u32>(i) * 73856093u) ^ (bitcast<u32>(j) * 19349663u) ^ (bitcast<u32>(k) * 83492791u) ^ (bitcast<u32>(s) * 2654435761u);
  n = (n ^ (n >> 16u)) * 0x45d9f3bu; n = (n ^ (n >> 16u)) * 0x45d9f3bu; return f32((n ^ (n >> 16u)) & 0xFFFFFFu) / 16777216.0;
}
fn old_noise(p: vec3f, s: i32) -> f32 {
  let o = floor(p); let i = vec3i(o); let f = p - o; let a = f * f * (3.0 - 2.0 * f); var v = 0.0;
  for (var q = 0; q < 8; q++) { let c = vec3i(q & 1, (q >> 1u) & 1, q >> 2u); let w = select(1.0 - a, a, c == vec3i(1)); v += w.x * w.y * w.z * old_h(i.x + c.x, i.y + c.y, i.z + c.z, s); }
  return v;
}
// A sum of octaves with mean 0, each fading to its mean as a ray's footprint covers a cell.
fn old_fbm(p: vec3f, first: f32, fp: f32, s: i32, octaves: i32) -> f32 {
  var v = 0.0; var a = 0.5; var f = first;
  for (var o = 0; o < octaves; o++) { let w = fp * f; if (w > 1.0) { break; } v += a * (1.0 - w) * (old_noise(p * f, s + o) - 0.5) * 2.0; f *= 2.03; a *= 0.55; }
  return v;
}
