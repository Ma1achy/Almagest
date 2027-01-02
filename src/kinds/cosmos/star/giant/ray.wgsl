// source: cloud/stars-look-3 others.h (giant_flux, giant_ray)
// Lengths in radii. Needs star-noise.wgsl and star-cells.wgsl. Whoever takes this in gives `giant: GiantRow` and `giant_glow(kelvin) -> vec3f`, the light of a surface at a temperature. Nothing is chosen here.
struct GiantRow {
  kelvin: f32, high: f32, cell: f32, contrast: f32,
  lump: f32, env: f32, rin: f32, dust: f32,
  life: f32, t: f32, mol: f32, seed: f32,
  ext: vec3f, albedo: vec3f, cool: vec3f,
}
struct GiantRay { light: vec3f, hit: f32, through: vec3f }
var<private> gi_light: vec3f;
var<private> gi_through: vec3f;
fn gi_add(depth: vec3f, source: vec3f) { let e = exp(-depth); gi_light += gi_through * (vec3f(1.0) - e) * source; gi_through *= e; }
fn gi_sphere(o: vec3f, d: vec3f, r: f32) -> vec2f {
  let b = dot(o, d); let c = o - d * b; let h2 = r * r - dot(c, c); if (h2 <= 0.0) { return vec2f(1.0, 0.0); }
  let s = sqrt(h2); if (s - b <= 0.0) { return vec2f(1.0, 0.0); } return vec2f(-b - s, s - b);
}
fn gi_veil(o: vec3f, d: vec3f, start: f32, end: f32, jit: f32) {
  if (end <= start) { return; }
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
    let ex = giant.ext * (mol + du) + vec3f(0.25 * gas); let em = core * (W * ph * 0.9 * (gas + mol * 0.55)) + core * giant.albedo * (W * hg * 1.6 * du);
    gi_add(ex * ds, em / max(ex, vec3f(1e-6)));
  }
}
fn giant_ray(o: vec3f, d: vec3f, jit: f32, pix: f32) -> GiantRay {
  gi_light = vec3f(0.0); gi_through = vec3f(1.0); let far = gi_sphere(o, d, giant.env); if (far.x > far.y) { return GiantRay(vec3f(0.0), 0.0, vec3f(1.0)); }
  let H = giant.high; let lump = giant.lump; let s = u32(giant.seed); let shell = gi_sphere(o, d, 1.0 + lump * 2.2 + 9.0 * H); let inside = shell.x <= shell.y; let a0 = max(far.x, 0.0); var hit = 0.0;
  if (inside) {
    var phLight = vec3f(0.0); var phThrough = vec3f(1.0); var t = max(shell.x, 0.0); var tSum = 0.0; var wSum = 0.0;
    for (var i = 0; i < 260; i++) {
      if (t >= shell.y) { break; }
      let p = o + d * t; let r = length(p); let n = p / r; if (r < 1.0 - 3.0 * lump - 6.0 * H) { hit = 1.0; tSum += t * phThrough.y; wSum += phThrough.y; phThrough = vec3f(0.0); break; }
      let first = select(1.0, jit + 0.05, i == 0); let R0 = 1.0 + lump * 0.9 * sn_noise(n * (0.75 / giant.cell) + vec3f(0.0, giant.t / giant.life * 0.3, 0.0), s + 5u); let clear = (r - R0 - 0.54 * lump) / H;
      if (clear > 5.5) { t += ray_step(t, max(0.3 * (clear - 5.0), 0.3) * H * first, 0.0); continue; }
      let fl = huge_flux(p, giant.cell, giant.t / giant.life, u32(giant.seed), t * pix); let x = (r - R0 - lump * 0.45 * clamp(fl, -1.0, 1.2)) / H; let ds = H * clamp(0.45 + 0.32 * max(x, 0.0), 0.3, 3.0) * first; if (x > 9.0) { t += ray_step(t, ds, 0.0); continue; }
      let g = clamp(-dot(n, d) * ds / H, -4.0, 4.0); var mean = 1.0 + 0.5 * g; if (abs(g) > 0.02) { mean = (exp(g) - 1.0) / g; } let tau = exp(-x) * mean; let dt = min(tau / H * ds, 6.0);
      let T = giant.kelvin * pow(max(1.0 + giant.contrast * fl, 0.10) * 0.75 * (min(tau, 4.0) + 0.60), 0.25); let low = sn_smooth(3150.0, 2500.0, T);
      let e = exp(-dt); let contrib = phThrough.y * (1.0 - e); tSum += t * contrib; wSum += contrib;
      phLight += phThrough * (1.0 - e) * giant_glow(T) * mix(vec3f(1.0), giant.cool, low); phThrough *= e; hit = 1.0 - phThrough.y; if (phThrough.y < 0.004) { break; } t += ray_step(t, ds, 0.0);
    }
    let tMid = select(0.5 * (max(shell.x, 0.0) + shell.y), tSum / wSum, wSum > 1e-4);
    gi_veil(o, d, a0, tMid, jit);
    gi_light += gi_through * phLight;
    gi_through *= phThrough;
    if (gi_through.y > 0.004 && tMid < far.y) { gi_veil(o, d, tMid, far.y, jit); }
  } else {
    gi_veil(o, d, a0, far.y, jit);
  }
  return GiantRay(gi_light, hit, gi_through);
}
