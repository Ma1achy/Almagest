// The far sky beyond a wormhole, of the metrics study (draw.py: _hash, _noise, haze, side 1), line by line: a band of haze round a pole of its own, bluer than ours. Brightness 1 as the study's discs. Made up.
fn os_h(i: i32, j: i32, k: i32, s: u32) -> f32 {
  var h = bitcast<u32>(i) * 374761393u + bitcast<u32>(j) * 668265263u + bitcast<u32>(k) * 2147483647u + s * 1274126177u; h = (h ^ (h >> 13u)) * 1274126177u; return f32((h ^ (h >> 16u)) & 0xffffffu) / 16777216.0;
}
fn os_noise(p: vec3f, s: u32) -> f32 {
  var a = 0.0; var w = 0.5; var f = 3.0;
  for (var o = 0; o < 6; o++) {
    let q = p * f + vec3f(17.3, -9.1, 4.7) * f32(o); let c = floor(q); let i = vec3i(c); let e = q - c; let u = e * e * (3.0 - 2.0 * e);
    let lo = mix(mix(os_h(i.x, i.y, i.z, s), os_h(i.x + 1, i.y, i.z, s), u.x), mix(os_h(i.x, i.y + 1, i.z, s), os_h(i.x + 1, i.y + 1, i.z, s), u.x), u.y); let hi = mix(mix(os_h(i.x, i.y, i.z + 1, s), os_h(i.x + 1, i.y, i.z + 1, s), u.x), mix(os_h(i.x, i.y + 1, i.z + 1, s), os_h(i.x + 1, i.y + 1, i.z + 1, s), u.x), u.y);
    a += w * mix(lo, hi, u.z); w *= 0.55; f *= 2.07;
  }
  return a;
}
fn other_sky(d: vec3f) -> vec3f {
  let b = dot(d, vec3f(0.9016244, 0.1001805, 0.4207580)); let n = os_noise(d, 4u); let dirt = os_noise(d * 1.7, 12u); let g = exp(-(b / 0.2) * (b / 0.2)) * (0.35 + 1.3 * n * n) + 0.05 * n;
  let dust = exp(-15.0 * max(dirt - 0.42, 0.0) * exp(-(b / 0.1) * (b / 0.1))); return 0.2 * g * vec3f(0.45, 0.9, 1.0) * pow(dust, 0.9);
}
