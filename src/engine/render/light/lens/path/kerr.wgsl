// Rays round one hole, spinning or not, in Mino time: the twin of src/engine/simulate/light/lens/path/kerr.ts, ported from the lensing study. Lengths in GM/c^2. A backward ray sees the opposite spin.
struct KerrRay { u: f32, v: f32, n: vec3f, m: vec3f, psi: f32, lam: f32, eta: f32, energy: f32 }
struct KerrOut { x: vec3f, d: vec3f }
fn kerr_start(x: vec3f, d: vec3f, a: f32) -> KerrRay {
  let r = length(x); let n = x / r; let ct = n.z; let st2 = max(1.0 - ct * ct, 1e-14); let st = sqrt(st2);
  let ph = select(vec3f(0.0, 1.0, 0.0), vec3f(-n.y / st, n.x / st, 0.0), st > 1e-6); let th = vec3f(ph.y * ct, -ph.x * ct, -st);
  let dr = dot(d, n); let dth = dot(d, th); let dph = dot(d, ph); let S = r * r + a * a * ct * ct; let D = r * r - 2.0 * r + a * a;
  let q = 1.0 + a * a / (r * r); let ra = r * r * sqrt(q * q - D / (r * r) * a * a / (r * r) * st2); let rs = sqrt(S);
  let alp = rs * sqrt(D) / ra; let gph = ra / rs; let om = 2.0 * a * r / ra / ra; let E = alp + om * gph * st * dph;
  let lam = gph * dph / E * st; let w = th * (rs * dth / E) + ph * (gph * dph / E);
  return KerrRay(1.0 / r, -rs * sqrt(D) * dr / E / (r * r), n, w, 0.0, lam, dot(w, w) - a * a * ct * ct - lam * lam, E);
}
fn kerr_rate(u: f32, a: f32, lam: f32) -> f32 { return a * u * (2.0 - a * lam * u) / (1.0 - 2.0 * u + a * a * u * u); }
fn kerr_h(p: KerrRay, a: f32, N: f32) -> f32 { let l = p.lam - a; return 2.0 / N / sqrt(1.0 + 0.25 * abs(p.eta + p.lam * p.lam) + 4.5 * (p.eta + l * l) * p.u); }
fn kerr_step(p: KerrRay, a: f32, h: f32) -> KerrRay {
  let l = p.lam - a; let k = 3.0 * (p.eta + l * l); let q = p.eta + p.lam * p.lam; let c1 = a * a - q; let aa = a * a; let c3 = -2.0 * aa * p.eta; let zh = vec3f(0.0, 0.0, aa);
  let f0 = p.u * (c1 + p.u * (k + c3 * p.u)); let g0 = -(q + 2.0 * aa * p.n.z * p.n.z) * p.n + zh * p.n.z;
  let ub = p.u + 0.5 * h * (p.v + 0.25 * h * f0); let nb = p.n + 0.5 * h * (p.m + 0.25 * h * g0);
  let f1 = ub * (c1 + ub * (k + c3 * ub)); let g1 = -(q + 2.0 * aa * nb.z * nb.z) * nb + zh * nb.z;
  let uc = p.u + h * (p.v + 0.5 * h * f1); let nc = p.n + h * (p.m + 0.5 * h * g1);
  let f2 = uc * (c1 + uc * (k + c3 * uc)); let g2 = -(q + 2.0 * aa * nc.z * nc.z) * nc + zh * nc.z;
  var o = p; o.u = p.u + h * (p.v + h / 6.0 * (f0 + 2.0 * f1)); o.v = p.v + h / 6.0 * (f0 + 4.0 * f1 + f2); o.n = p.n + h * (p.m + h / 6.0 * (g0 + 2.0 * g1)); o.m = p.m + h / 6.0 * (g0 + 4.0 * g1 + g2);
  if (a != 0.0 && o.u < kerr_horizon_u(a)) { o.psi = p.psi + h / 6.0 * (kerr_rate(p.u, a, p.lam) + 4.0 * kerr_rate(ub, a, p.lam) + kerr_rate(o.u, a, p.lam)); }
  return o;
}
fn kerr_place(p: KerrRay, a: f32, least: f32) -> KerrOut {
  let r = 1.0 / max(p.u, least); let c = cos(p.psi); let s = sin(p.psi); let n = normalize(vec3f(c * p.n.x - s * p.n.y, s * p.n.x + c * p.n.y, p.n.z)); let w = vec3f(c * p.m.x - s * p.m.y, s * p.m.x + c * p.m.y, p.m.z);
  let st2 = max(1.0 - n.z * n.z, 1e-14); let S = r * r + a * a * n.z * n.z; let D = max(r * r - 2.0 * r + a * a, 1e-6); let rs = 1.0 / sqrt(S); let q = 1.0 + a * a / (r * r); let ra = r * r * sqrt(q * q - D / (r * r) * a * a / (r * r) * st2);
  var d = w * rs; if (st2 > 1e-10) { let f = p.lam / st2 * (sqrt(S) / ra - rs); d += f * vec3f(-n.y, n.x, 0.0); }
  return KerrOut(n * r, normalize(d - n * (p.v * r * r * rs / sqrt(D))));
}
fn bl_from_iso(rho: f32, a: f32) -> f32 { return rho + 1.0 + (1.0 - a * a) / (4.0 * rho); }
fn iso_from_bl(r: f32, a: f32) -> f32 { let b = r - 1.0; return 0.5 * (b + sqrt(max(b * b - (1.0 - a * a), 0.0))); }

// source: Kerr outer horizon r+ = M (1 + sqrt(1 - a²)) in Boyer–Lindquist coordinates.
fn kerr_horizon_u(spin: f32) -> f32 {
  return 1.0 / (1.0 + sqrt(1.0 - spin * spin));
}
