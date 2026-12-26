// The surface of a magnetic star, line by line from cloud/stars-look-3 (stars-look/base.h, solar.h): granules, the web between supergranules, spots with combed threads, faculae.
// The noise and the cells it is made of are in star-noise.wgsl. Lengths in radii, field in gauss, time in hours. Whoever takes this in gives `sun: SunRow`, `sun_poles: array<vec4f>`. Nothing is chosen here.
struct SunRow {
  m: vec3f, rss: f32,                                     // dipole and the source surface
  mm: f32, gran: f32, gran_rms: f32, gran_life: f32,      // radius in Mm; granules: size, spread of flux, life
  super_: f32, t0: f32, tu: f32, tp: f32,                 // supergranule; K: quiet, umbra, penumbra
  bpeak: f32, qnet: f32, t: f32, seed: f32, poles: f32, pad0: f32, pad1: f32, pad2: f32,
}
struct SunAt { t: f32, fac: f32, um: f32, pen: f32, bz: f32, relief: f32 }
fn sn_field(p: vec3f) -> vec3f {
  let r2 = dot(p, p); let r = sqrt(r2); var b = p * (3.0 * dot(p, sun.m) / (r2 * r2 * r)) - sun.m * (1.0 / (r2 * r) - 1.0 / (sun.rss * sun.rss * sun.rss));
  for (var i = 0u; i < u32(sun.poles); i++) { let q = sun_poles[i]; let d = p - q.xyz; let l = dot(d, d); b += d * (q.w / (l * sqrt(l))); }
  return b;
}
fn sn_level(p: vec3f) -> vec3f { let q = sn_field(p); return normalize(q - p * dot(q, p)); }
// threads combed along the level field: noise averaged along its line, spread 1
fn sn_comb(n: vec3f, w: f32, extent: f32, s: u32, shift: f32) -> f32 {
  let N = i32(clamp(extent / (w * 0.75), 3.0, 22.0)); let ds = extent / f32(N); var sum = 0.0; var ww = 0.0; let k = 1.0 / w;
  for (var side = 0; side < 2; side++) {
    let way = select(1.0, -1.0, side == 0); var p = n; var d = sn_level(p) * way;
    for (var i = select(0, 1, side == 0); i <= N; i++) {
      let u = f32(i) / f32(N + 1); let g = 1.0 - u * u; sum += g * sn_noise(p * k + vec3f(shift, 0.0, 0.0), s); ww += g * g;
      if (i % 3 == 2) { let e = sn_level(p) * way; if (dot(e, d) < -0.3) { break; } d = e; }
      p = normalize(p + d * ds);
    }
  }
  return sum / sqrt(ww) * 0.82;
}
// x: brightness, mean 0, spread 1; y: height of the relief, 0 to 1
fn sn_granules(n: vec3f, foot: f32) -> vec2f {
  let g = sun.gran; let fade = exp(-sn_sq(foot / (0.55 * g))); if (fade < 0.01) { return vec2f(0.0); }
  let p = n * (1.0 / g); let s = u32(sun.seed) + 11u; let fine = exp(-sn_sq(foot / (0.12 * g))); var w = vec3f(0.0); var q = p;
  for (var i = 0u; i < select(2u, 3u, fine > 0.02); i++) {
    let v = sn_noise3(select(select(p * 6.3, p * 2.1 + w, i == 1u), p * 0.55, i == 0u), s + 1u + i);
    if (i == 0u) { w = v * 0.20; q = p + w; } else { q += v * select(0.022 * fine, 0.085, i == 1u); }
  }
  // Of the grains: how wide the lanes are, two sizes of mottle, the lanes' own, and the wide swell.
  var at = array<vec3f, 5>(p * 0.7, p * 2.7 + w * 3.0, p * 7.1, p * 1.7, p * 0.23); var n5: array<f32, 5>;
  for (var i = 0u; i < select(5u, 0u, p.x > 1e30); i++) { n5[i] = sn_noise(at[i], s + 5u + i); }
  let c = sn_cells(q * 0.80, s + 4u, sun.t / sun.gran_life * 0.5); let lane = 0.20 + 0.20 * (0.5 + 0.5 * clamp(n5[0], -1.0, 1.0));
  let up = 1.0 - exp(-sn_sq(max(c.e, 0.0) / lane)); let split = sn_smooth(0.55, 0.85, c.phase) * f32(c.id > 0.45) * exp(-sn_sq(c.d / 0.17)) * 0.75;
  let body = 0.70 + 0.62 * c.id + 0.16 * n5[1] + 0.06 * fine * n5[2]; let rim = 0.10 * exp(-sn_sq((c.e - 1.7 * lane) / (0.8 * lane)));
  let v = up * (body - split + rim) + (1.0 - up) * (0.12 + 0.16 * n5[3]); let meso = 0.10 * n5[4];
  return vec2f(fade * ((v - 0.4651) / 0.3673 + meso), up * (1.0 - split));
}
fn sn_network(n: vec3f, sharp: f32) -> f32 {
  let s = u32(sun.seed); let p = n * (1.0 / sun.super_); let q = p + sn_noise3(p * 1.3, s + 21u) * 0.22 + sn_noise3(p * 4.1, s + 22u) * 0.07; let c = sn_cells(q * 0.8, s + 23u, sun.t / 30.0);
  return exp(-sn_sq(max(c.e, 0.0) / sharp)) * clamp(0.55 + 0.55 * sn_noise(p * 3.0, s + 24u), 0.0, 1.0);
}
fn sun_surface(n: vec3f, foot: f32) -> SunAt {
  let s = u32(sun.seed); let gr = sn_granules(n, foot); let hz = gr.y; let b = sn_field(n); let bz = dot(b, n); let ab = abs(bz) / sun.bpeak; var pen = 0.0; var um = 0.0; var fil = 0.0; var lump = 0.0;
  if (ab > 0.06) {
    let kd = 1.0 / (0.010 * 696.0 / sun.mm * max(sun.bpeak / 3000.0, 0.5)); lump = sn_fbm(n * kd, s + 31u, 4u, 0.6); let w = max(0.00026 * 696.0 / sun.mm, 0.85 * foot);
    fil = sn_comb(n, w, w * 13.0, s + 33u, sun.t * 0.22); let fil2 = sn_comb(n, w * 2.6, w * 26.0, s + 34u, 0.0);
    let e = ab * (1.0 + 0.20 * lump) + 0.016 * fil + 0.028 * fil2; pen = sn_smooth(0.215, 0.275, e);
    let bridge = sn_ridge(n * (kd * 0.62), s + 36u, 2u, 0.5, 1.0); let u = ab * (1.0 + 0.16 * lump) - 0.34 * sn_smooth(0.60, 0.88, bridge) + 0.03 * fil + 0.025 * fil2; um = sn_smooth(0.50, 0.66, u); fil = 0.72 * fil + 0.5 * fil2;
  }
  var t4 = sn_sq(sn_sq(sun.t0)) * max(1.0 + sun.gran_rms * gr.x * (1.0 - pen), 0.25); let inner = sn_smooth(0.28, 0.6, ab);
  let tp4 = sn_sq(sn_sq(sun.tp)) * max(0.92 + 0.30 * clamp(fil, -1.6, 1.6) * (0.8 + 0.5 * inner), 0.30); let dots = max(0.0, sn_noise(n * (1.0 / (0.00055 * 696.0 / sun.mm)), s + 37u) - 1.2);
  let um4 = sn_sq(sn_sq(sun.tu)); let tu4 = um4 * (1.0 + 0.55 * dots + 0.22 * lump); t4 = t4 * (1.0 - pen) + pen * (tp4 * (1.0 - um) + um * max(tu4, 0.3 * um4));
  let web = sn_network(n, 0.16); let plage = sn_smooth(0.006, 0.10, ab) * (1.0 - pen); let clump = clamp(0.5 + 0.5 * sn_fbm(n * (1.0 / (0.35 * sun.super_)), s + 38u, 3u, 0.5), 0.0, 1.0);
  let thread = clamp(0.35 + 0.65 * (1.0 - hz) + 0.3 * sn_noise(n * (1.0 / max(0.5 * sun.gran, 1.5 * foot)), s + 39u), 0.0, 1.0);
  return SunAt(pow(t4, 0.25), clamp(plage * clump * 1.5 + 0.22 * web * f32(sun.qnet > 0.0), 0.0, 1.0) * thread, um, pen, bz, hz);
}
// what the light is read at: faculae shine where one looks into their walls, toward the edge
fn sun_kelvin(a: SunAt, mu: f32, wall: f32) -> f32 { let m = max(mu, 0.02); return a.t * (1.0 + a.fac * (0.004 + 0.050 * (1.0 - m) * sn_smooth(0.0, 0.25, m)) + 0.02 * wall * (1.0 - mu) * (1.0 - a.pen)); }
