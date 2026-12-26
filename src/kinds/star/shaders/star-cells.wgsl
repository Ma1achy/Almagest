// The huge cells of a giant's surface, line by line from cloud/stars-look-3 (stars-look/others.h, giant_flux). Shared by star-giant.wgsl and gas-star.wgsl. Needs star-noise.wgsl. u: the cells' lives gone by.
// A few huge upwellings with broad soft dark lanes; smaller cells ride inside and fade into the lanes; lanes hold thin darker threads.
fn huge_layer(n: vec3f, w0: vec3f, cell: f32, u: f32, f: f32, s: u32, wp: f32) -> vec2f {
  let p = n * (f / cell) + w0 * (0.6 * f); let c = sn_cells((p + sn_noise3(p * 1.7, s) * wp) * 0.8, s + 9u, u * f * 0.5); return vec2f(max(c.e, 0.0), c.id);
}
fn huge_flux(n: vec3f, cell: f32, u: f32, s: u32, foot: f32) -> f32 {
  let k = 1.0 / cell;
  let w0 = sn_noise3(n * (k * 0.9) + vec3f(0.0, 0.0, u * 0.4), s + 1u) * 0.22 + sn_noise3(n * (k * 2.6), s + 2u) * 0.10;
  let a = huge_layer(n, w0, cell, u, 1.0, s, 0.16); let b = huge_layer(n, w0, cell, u, 2.9, s + 40u, 0.20); var c = vec2f(0.3, 0.5); if (foot < 0.10 * cell) { c = huge_layer(n, w0, cell, u, 7.5, s + 80u, 0.22); }
  let A = 1.0 - exp(-sn_sq(a.x / 0.36)); let B = 1.0 - exp(-sn_sq(b.x / 0.36)); let D = 1.0 - exp(-sn_sq(c.x / 0.34)); let thread = exp(-sn_sq(a.x / 0.050));
  let tur = sn_fbm(n * (4.2 * k) + w0 * 3.0, s + 4u, 4u, 0.58); let big = sn_noise(n * (0.5 * k) + vec3f(u * 0.2, 0.0, 0.0), s + 3u);
  let up = (0.22 + 0.78 * A) * (0.62 + 0.75 * a.y); let v = up * (0.62 + 0.38 * B * (0.55 + 0.9 * b.y)) * (0.86 + 0.20 * D * (0.5 + c.y)) - 0.05 * thread;
  return 1.7 * (v - 0.46) + 0.30 * big + 0.10 * tur * (0.4 + A);
}
