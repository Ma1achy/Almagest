// The field of the dark growth over a star, line by line from cloud/star-life (star-life/mat.h); twin of star-life/mat.ts. Needs star-noise.wgsl. Whoever takes this in gives `mat_star: MatStar` and `mat_pole(i)`.
struct MatStar {
  m: vec3f, rss: f32,                            // the star's dipole and source surface
  super_: f32, hours: f32, seed: f32, poles: f32, // its supergranule (radii), clock, seed, how many poles
  days: f32, rot: f32, own: f32, foot: f32,      // time of the stirring, 0 whole to 1 foundering, the growth's own seed, what a reader sees at once (radii)
}
fn mat_psi(n: vec3f, s: u32, t: f32) -> f32 { let p = n + vec3f(0.31, 0.17, -0.23) * (t * 0.010); return 0.30 * sn_noise(p * 2.6, s) + 0.095 * sn_noise(p * 6.3 + vec3f(0.0, 0.0, t * 0.021), s + 1u) + 0.018 * sn_noise(p * 15.0 + vec3f(t * 0.05, 0.0, 0.0), s + 2u); }
fn mat_flow(n: vec3f, s: u32, t: f32) -> vec3f {
  let a = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9), n)); let b = cross(n, a); let c = mat_psi(n, s, t);
  let x = (mat_psi(normalize(n + a * 0.004), s, t) - c) / 0.004; let y = (mat_psi(normalize(n + b * 0.004), s, t) - c) / 0.004; let zonal = 0.55 * (n.z * n.z - 0.22);
  return a * (y + zonal * sqrt(max(1.0 - n.z * n.z, 0.0))) - b * x;
}
fn mat_bell(x: f32) -> f32 { return exp(-min(x * x, 60.0)); }
fn mat_field(n: vec3f, days: f32) -> f32 {
  let own = u32(mat_star.own); let seed = u32(mat_star.seed); var p = n; let dt = 0.10 / 26.0;
  for (var i = 0; i < 26; i++) { let t = days - f32(i) * dt * 6.0; let m = normalize(p - mat_flow(p, own, t) * (0.5 * dt)); p = normalize(p - mat_flow(m, own, t) * dt); }
  var f = 0.74 * sn_fbm(p * 2.3, own + 11u, 3u, 0.62) + 0.46 * sn_fbm(p * 9.0, own + 14u, 3u, 0.66); let k = mat_star.super_; let foot = mat_star.foot;
  if (foot < 0.3 * k) { f += 0.15 * sn_fbm(p * 46.0, own + 17u, 3u, 0.7) * sn_smooth(0.3 * k, 0.1 * k, foot); }
  let q = n / k; let c = sn_cells((q + sn_noise3(q * 1.3, seed + 21u) * 0.22) * 0.8, seed + 23u, mat_star.hours / 30.0); f += 0.20 * (mat_bell(max(c.e, 0.0) / 0.34) - 0.35) * sn_smooth(1.2 * k, 0.4 * k, foot);
  let r3 = 1.0; var b = n * (3.0 * dot(n, mat_star.m) * r3) - mat_star.m * (r3 - 1.0 / (mat_star.rss * mat_star.rss * mat_star.rss));
  for (var i = 0u; i < u32(mat_star.poles); i++) { let o = mat_pole(i); let d = n - o.xyz; let l = dot(d, d); b += d * (o.w / (l * sqrt(l))); }
  let bz = dot(b, n); let bt = length(b - n * bz); let a = abs(bz); f += 0.30 * sn_smooth(12.0, 90.0, bt) * bt / (bt + 1.5 * a + 1.0) - 1.5 * sn_smooth(120.0, 700.0, a);
  if (mat_star.rot > 0.0) {
    let rot = mat_star.rot; let h = p + sn_noise3(p * 21.0, own + 31u) * 0.018; let c1 = sn_cells(h * 13.0, own + 32u, 0.0); let c2 = sn_cells(h * 34.0, own + 33u, 0.0); let r1 = 0.50 * c1.id * rot; let r2 = 0.62 * c2.id * rot; let on1 = f32(c1.id > 0.25);
    f += rot * (0.32 * mat_bell((c1.d - r1 - 0.07) / 0.06) * on1 - 1.7 * max(sn_smooth(r1 + 0.10, r1 - 0.06, c1.d) * on1, 0.85 * sn_smooth(r2 + 0.12, r2 - 0.08, c2.d) * f32(c2.id > 0.4)));
  }
  return f - 0.10 * sn_fbm(n * 5.0, own + 19u, 2u, 0.6);
}
