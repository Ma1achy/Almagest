// The space round a living pulsar out to a dozen of its light cylinders: the last closed lines of its field, and outside the wavy sheet of current where the field changes sign, riding out at nearly the speed of light. Line by line from
// cloud/compact-look-4 (compact-look/wind.py, `plasma`). Lengths in light cylinders, on the star's own turning axes; thin gas, it hides nothing. Needs neutron-star.wgsl. Exact: a dipole inside, an oblique split monopole outside. Not exact: the join, the
// sheet's thickness, where the light is made; the gas goes at .88 of the speed of light, real pairs go faster.
const PW_ROWS = 176u;                                                       // axes' eye and light, lean and turns (neutron.ts)
fn pw_gas(p: vec3f, r: f32, k: vec3f, t: f32, lag: f32, lean: vec3f) -> vec3f {   // light; way to the nearest bright layer; its width. t: turns done, radians; lag: how much earlier the gas is seen. lean: sine and cosine of the field's lean, its longitude
  let n = p / r; let a = lean.z - lag - r * sn_smooth(0.0, 0.8, r); let mu = lean.x * (cos(a) * n.x + sin(a) * n.y) + lean.y * n.z; let s2 = max(1.0 - mu * mu, 1e-5);
  var j = 0.0; var far = 9.0; var wide = 0.1;
  if (r < 1.15) {
    let L = r / s2; let X = cos(a) * n.x + sin(a) * n.y; let Y = cos(a) * n.y - sin(a) * n.x; let ph = atan2(Y, lean.y * X - lean.x * n.z); let f = vec2f(cos(ph), sin(ph)); let w = 0.035 + 0.03 * r; let d = (L - 1.0) * s2; let b = sn_fbm(vec3f(f * 7.0, 1.2 * r), 501u, 6u, 0.68);
    j = 0.22 * exp(-min(sn_sq(d / w), 80.0) + b) * pow(r + 0.06, -1.1);
    if (L < 1.0) { j += 0.030 * exp(1.1 * sn_fbm(vec3f(f * 9.0, L * 7.0), 503u, 5u, 0.7)) * pow(r + 0.1, -1.6); } else { j += 0.10 * exp(-min(sn_sq((L - 1.0) / 1.6), 80.0) + 1.2 * b) * pow(r + 0.05, -1.4); }
    j *= 1.0 - sn_smooth(0.95, 1.15, r); far = abs(d); wide = w;
  }
  if (r > 0.85) {
    let u = r - t + lag; let q = 0.035 * sn_noise(vec3f(n.xy * 6.0, u * 2.2 + 9.0), 511u) + 0.015 * sn_noise(vec3f(n.xy * 15.0, u * 6.0), 512u); let ds = (mu + q * sn_smooth(1.0, 1.8, r)) * r; let ws = 0.030 + 0.016 * r;
    let rope = sn_fbm(vec3f(n.xy * 4.0, n.z * 11.0 + u * 6.0), 513u, 6u, 0.62); let knot = sn_ridge(vec3f(n.xy * 7.0, n.z * 7.0 + u * 5.0), 517u, 4u, 0.6, 0.9);
    j += exp(-min(sn_sq(ds / ws), 80.0)) * (0.30 * exp(1.05 * rope) + 1.9 * knot * knot) * sn_smooth(0.85, 1.1, r) * 6.5 * pow(r, -1.6) + 0.16 * exp(-abs(ds) / (0.22 + 0.1 * r) + 0.8 * rope) * pow(r, -2.1) * sn_smooth(0.85, 1.2, r);
    far = min(far, max(abs(ds) - 1.5 * ws, 0.0) / (1.0 + r * 0.9)); wide = min(wide, ws);
  }
  // Light is thrown forward by gas that flies toward the eye.
  let v = 0.88 * sn_smooth(0.5, 1.6, r); let c = min(length(p.xy), 0.9) * (1.0 - sn_smooth(0.7, 1.5, r)) / (length(p.xy) + 1e-6); let go = v * n + c * vec3f(-p.y, p.x, 0.0); let D = sqrt(1.0 - min(dot(go, go), 0.8)) / (1.0 - dot(go, k)); return vec3f(j * D * D * D, far, wide);
}
// d: way of the ray, view axes.
fn pw_look(d: vec3f, id: vec2u) -> vec3f {
  let e = ns_row(PW_ROWS); let g = ns_row(PW_ROWS + 1u); if (ns_row(0u).w < 0.0 || e.w <= 0.0) { return vec3f(0.0); }
  let w = ns_own(d); let away = length(e.xyz); let B = dot(e.xyz, w); let D = B * B - away * away + 196.0; if (D <= 0.0) { return vec3f(0.0); } let ball = g.w;
  var s = max(-B - sqrt(D), 0.05); var end = -B + sqrt(D); if (B * B - away * away + ball * ball > 0.0 && B < 0.0) { end = -B; } let t = ns_row(PW_ROWS + 2u).x + ns_row(4u).y * 6.2831853 * ns_rnd(id, 0u, 91u); s += 0.05 * ns_rnd(id, 0u, 92u); var sum = 0.0;
  for (var k = 0u; k < 500u && s < end; k++) {
    let p = e.xyz + w * s; let r = max(length(p), ball); let q = pw_gas(p, r, -w, t, s - away, g.xyz); let h = min(min(max(0.55 * q.y, 0.45 * q.z), 0.05 + 0.10 * r), 0.25 * r + 0.004);
    sum += h * q.x * (1.0 - sn_smooth(min(9.0, 0.55 * away), min(14.0, 0.85 * away), r)); s += h;      // the drawn wind ends short of the eye
  }
  return vec3f(sum * e.w);
}
