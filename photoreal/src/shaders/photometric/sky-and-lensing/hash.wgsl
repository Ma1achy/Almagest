// Integer hashes and seeded uniform deviates shared by the sky layers, artefacts and noise.

fn pcg3d_sky(a_in: u32, b_in: u32, c_in: u32) -> vec3<u32> {
  var x = a_in * 1664525u + 1013904223u;
  var y = b_in * 1664525u + 1013904223u;
  var z = c_in * 1664525u + 1013904223u;
  x = x + y * z;
  y = y + z * x;
  z = z + x * y;
  x = x ^ (x >> 16u);
  y = y ^ (y >> 16u);
  z = z ^ (z >> 16u);
  x = x + y * z;
  y = y + z * x;
  z = z + x * y;
  return vec3<u32>(x, y, z);
}

fn u32_to_u01(v: u32) -> f32 {
  return f32(v >> 8u) * (1.0 / 16777216.0);
}

fn pcg3d_voxel(ix: i32, iy: i32, iz: i32, salt: u32) -> vec3<u32> {
  let ux = bitcast<u32>(ix) ^ salt;
  let uy = bitcast<u32>(iy) ^ (salt * 0x9e3779b9u);
  let uz = bitcast<u32>(iz) ^ (salt * 0x85ebca6bu);
  return pcg3d_sky(ux, uy, uz);
}

fn seed_offset_uvw(seed: u32) -> vec3<f32> {
  let h = pcg3d_sky(seed, seed ^ 0x9e3779b9u, seed ^ 0x85ebca6bu);
  return vec3<f32>(u32_to_u01(h.x), u32_to_u01(h.y), u32_to_u01(h.z));
}

fn normal_pair(h: vec3<u32>) -> vec2<f32> {
  let radius = sqrt(-2.0 * log(max(u32_to_u01(h.x), 5.96e-8)));
  let angle = 6.283185307 * u32_to_u01(h.y);
  return radius * vec2<f32>(cos(angle), sin(angle));
}

// Invert the discrete CDF before the normal approximation is accurate.
// Bound the tail in case f32 summation rounds the CDF just below one.
fn photon_count(mu: f32, u: f32, normal: f32) -> f32 {
  if (mu >= 30.0) { return max(0.0, round(mu + sqrt(mu)*normal)); }
  var mass = exp(-mu);
  var left = u;
  for (var k = 0u; k < 80u; k++) {
    if (left < mass || (mass < 1e-12 && f32(k) > mu)) { return f32(k); }
    left -= mass;
    mass *= mu / f32(k+1u);
  }
  return 80.0;
}
