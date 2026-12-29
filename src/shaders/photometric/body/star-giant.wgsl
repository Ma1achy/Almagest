// A red supergiant: the whole outer star is a volume, with a veil of lifted gas, molecules and new dust round it. Line by line from cloud/stars-look-3 (stars-look/others.h, giant_flux and giant_ray).
// Lengths in radii. Needs star-noise.wgsl. Whoever takes this in gives `giant: GiantRow` and `giant_glow(kelvin) -> vec3f`, the light of a surface at a temperature. Nothing is chosen here.
struct GiantRow {
  kelvin: f32, high: f32, cell: f32, contrast: f32,      // temperature; scale height of its gas; size of the huge cells; spread of their light
  lump: f32, env: f32, rin: f32, dust: f32,              // height of the uneven surface; end of the veil; where dust begins; its depth
  life: f32, t: f32, mol: f32, seed: f32,                // of a cell, and the time in the same unit; depth of the molecules
}
struct GiantRay { light: vec3f, hit: f32, through: vec3f }
var<private> gi_light: vec3f;
var<private> gi_through: vec3f;
fn gi_add(depth: vec3f, source: vec3f) { let e = exp(-depth); gi_light += gi_through * (vec3f(1.0) - e) * source; gi_through *= e; }
// entry and exit of a sphere about the middle; x > y: missed
fn gi_sphere(o: vec3f, d: vec3f, r: f32) -> vec2f {
  let b = dot(o, d); let c = o - d * b; let h2 = r * r - dot(c, c); if (h2 <= 0.0) { return vec2f(1.0, 0.0); }
  let s = sqrt(h2); if (s - b <= 0.0) { return vec2f(1.0, 0.0); } return vec2f(-b - s, s - b);
}
// A few huge upwellings with broad soft dark lanes; smaller cells ride inside and fade into the lanes; lanes hold thin darker threads.
fn gi_layer(n: vec3f, w0: vec3f, f: f32, s: u32, wp: f32) -> vec2f {
  let p = n * (f / giant.cell) + w0 * (0.6 * f); let c = sn_cells((p + sn_noise3(p * 1.7, s) * wp) * 0.8, s + 9u, giant.t / giant.life * f * 0.5); return vec2f(max(c.e, 0.0), c.id);
}
fn gi_flux(n: vec3f, foot: f32) -> f32 {
  let k = 1.0 / giant.cell; let u = giant.t / giant.life; let s = u32(giant.seed);
  let w0 = sn_noise3(n * (k * 0.9) + vec3f(0.0, 0.0, u * 0.4), s + 1u) * 0.22 + sn_noise3(n * (k * 2.6), s + 2u) * 0.10;
  let a = gi_layer(n, w0, 1.0, s, 0.16); let b = gi_layer(n, w0, 2.9, s + 40u, 0.20); var c = vec2f(0.3, 0.5); if (foot < 0.10 * giant.cell) { c = gi_layer(n, w0, 7.5, s + 80u, 0.22); }
  let A = 1.0 - exp(-sn_sq(a.x / 0.36)); let B = 1.0 - exp(-sn_sq(b.x / 0.36)); let D = 1.0 - exp(-sn_sq(c.x / 0.34)); let thread = exp(-sn_sq(a.x / 0.050));
  let tur = sn_fbm(n * (4.2 * k) + w0 * 3.0, s + 4u, 4u, 0.58); let big = sn_noise(n * (0.5 * k) + vec3f(u * 0.2, 0.0, 0.0), s + 3u);
  let up = (0.22 + 0.78 * A) * (0.62 + 0.75 * a.y); let v = up * (0.62 + 0.38 * B * (0.55 + 0.9 * b.y)) * (0.86 + 0.20 * D * (0.5 + c.y)) - 0.05 * thread;
  return 1.7 * (v - 0.46) + 0.30 * big + 0.10 * tur * (0.4 + A);
}
// lifted gas, molecules and new dust: scatters the star's light, reddens what is behind it
fn gi_veil(o: vec3f, d: vec3f, start: f32, end: f32, jit: f32) {
  let s = u32(giant.seed); let core = giant_glow(giant.kelvin); let b = -dot(o, d); let h = max(length(o + d * b), 0.8); let u0 = asinh((start - b) / h); let u1 = asinh((end - b) / h);
  for (var i = 0; i < 110; i++) {
    let u = mix(u0, u1, (f32(i) + jit) / 110.0); let ds = h * cosh(u) * (u1 - u0) / 110.0; let p = o + d * (b + h * sinh(u)); let r = length(p); if (r < 1.01) { continue; }
    let n = p / r; let lr = log(r); let qn = n * 2.1 + sn_noise3(n * 1.7 + vec3f(lr * 0.8, 0.0, 0.0), s + 21u) * 0.35; let plume = sn_smooth(-0.3, 1.7, sn_fbm(qn + n * (0.35 * lr), s + 22u, 4u, 0.55));
    let arc = exp(0.95 * sn_fbm(n * 3.2 + n * (2.6 * lr - giant.t * 0.02) + sn_noise3(p * 0.9, s + 23u) * 0.3, s + 24u, 5u, 0.6) - 0.4);
    let shell1 = exp(-sn_sq((r - 1.12 - 0.05 * sn_noise(n * 1.9, s + 26u)) / 0.10)); let shell2 = exp(-sn_sq((r - 1.34 - 0.10 * sn_noise(n * 1.5, s + 27u)) / 0.13));
    let mol = giant.mol * (0.75 * shell1 + 0.42 * shell2 * (0.35 + 1.2 * plume) + 0.20 * exp(-(r - 1.0) / 0.22)) * (0.55 + 0.75 * arc);
    let gas = 0.07 * pow(r, -2.4) * arc * (0.15 + 2.2 * plume * plume) * sn_smooth(giant.env, 0.55 * giant.env, r);
    let du = giant.dust * sn_smooth(giant.rin, giant.rin * 1.35, r) * pow(r / giant.rin, -2.0) * sn_sq(arc) * (0.08 + 1.8 * plume * plume) * sn_smooth(giant.env, 0.5 * giant.env, r) / giant.rin;
    let W = 0.5 * (1.0 - sqrt(max(1.0 - 1.0 / sn_sq(max(r, 1.0)), 0.0))); let cs = dot(n, d); let ph = 0.75 * (1.0 + cs * cs); let hg = 0.55 + 1.1 * sn_sq(clamp(0.5 + 0.5 * cs, 0.0, 1.0));
    let ex = vec3f(0.55, 1.0, 1.45) * (mol + du) + vec3f(0.25 * gas); let em = core * (W * ph * 0.9 * (gas + mol * 0.55)) + core * vec3f(0.62, 0.55, 0.42) * (W * hg * 1.6 * du);
    gi_add(ex * ds, em / max(ex, vec3f(1e-6)));
  }
}
fn giant_ray(o: vec3f, d: vec3f, jit: f32, pix: f32) -> GiantRay {
  gi_light = vec3f(0.0); gi_through = vec3f(1.0); let far = gi_sphere(o, d, giant.env); if (far.x > far.y) { return GiantRay(vec3f(0.0), 0.0, vec3f(1.0)); }
  let H = giant.high; let lump = giant.lump; let s = u32(giant.seed); let shell = gi_sphere(o, d, 1.0 + lump * 2.2 + 9.0 * H); let inside = shell.x <= shell.y; let a0 = max(far.x, 0.0); var hit = 0.0;
  gi_veil(o, d, a0, select(far.y, shell.x, inside), jit);
  if (inside) {
    var t = shell.x;
    for (var i = 0; i < 260; i++) {
      if (t >= shell.y) { break; }
      let p = o + d * t; let r = length(p); let n = p / r; if (r < 1.0 - 3.0 * lump - 6.0 * H) { hit = 1.0; break; }
      let first = select(1.0, jit + 0.05, i == 0); let R0 = 1.0 + lump * 0.9 * sn_noise(n * (0.75 / giant.cell) + vec3f(0.0, giant.t / giant.life * 0.3, 0.0), s + 5u); let clear = (r - R0 - 0.54 * lump) / H;
      if (clear > 5.5) { t += max(0.3 * (clear - 5.0), 0.3) * H * first; continue; }      // still transparent: no pattern needed
      let fl = gi_flux(p, t * pix); let x = (r - R0 - lump * 0.45 * clamp(fl, -1.0, 1.2)) / H; let ds = H * clamp(0.45 + 0.32 * max(x, 0.0), 0.3, 3.0) * first; if (x > 9.0) { t += ds; continue; }
      let g = clamp(-dot(n, d) * ds / H, -4.0, 4.0); var mean = 1.0 + 0.5 * g; if (abs(g) > 0.02) { mean = (exp(g) - 1.0) / g; } let tau = exp(-x) * mean; let dt = min(tau / H * ds, 6.0);      // mean depth over the step, closed form
      let T = giant.kelvin * pow(max(1.0 + giant.contrast * fl, 0.10) * 0.75 * (min(tau, 4.0) + 0.60), 0.25); let low = sn_smooth(3150.0, 2500.0, T);
      gi_add(vec3f(dt), giant_glow(T) * vec3f(1.0 - 0.15 * low, 1.0 - 0.35 * low, 1.0 - 0.55 * low)); hit = 1.0 - gi_through.y; if (gi_through.y < 0.004) { break; } t += ds;
    }
    if (gi_through.y > 0.004 && shell.y < far.y && hit < 0.5) { gi_veil(o, d, shell.y, far.y, jit); }
  }
  return GiantRay(gi_light, hit, gi_through);
}
