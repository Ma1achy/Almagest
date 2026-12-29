// The disc as a marched body, on the GPU: bent ray, leaping with the top map, the stored pattern of the present moment.
// Same steps as march.py (`disc_march`, `density`, `stored`) and gas.py; names are kept so the two can be read side by side.
// The ray is stepped here (Nystrom fourth order, as metrics.py `kerr_step`) and each step is one cubic piece for the march.
// First version: no companion, no wind; the pixel size ignores squeezing by the lens.
struct Params {
  eye: vec4f, bx: vec4f, by: vec4f, bz: vec4f,      // camera; eye.w = pixel size (tan), bx.w = distance, by.w = width, bz.w = height
  size: vec4u,                                       // first row, block x, block y, place of the ray in the block (x + y * block x)
  g0: vec4f,                                         // lr0, dlr, r0, r1 (ln r of the tables, of the grids)
  g1: vec4f,                                         // rin, rout, a, ri
  g2: vec4f,                                         // Q, hm, j0, j1
  s0: vec4f,                                         // step, dtau, skin, share of its light a ray may miss when it ends
  m0: vec4f,                                         // map: ln r first, last, shear, reach (of H)
  m1: vec4f,                                         // likeness of neighbouring heights for o0, o1, o2; 1 = bend the ray only, no gas (for timing)
  f0: vec4f,                                         // F: 5 warp, 6 rise, 7 height of a strand over its width, 8 ridge
  f1: vec4f,                                         // F: 10 sig0, 11 irr, 12 wisps, 13 fold
  f2: vec4f,                                         // F: 14 born, 15 rough, 16 hump, 17 haze
  f3: vec4f,                                         // F: 18 ln rout, 19 rim, 20 tear, 21 slope of the ridge field
  f4: vec4f,                                         // F: 2 cells, 3 octaves, 4 slope, 22 first fine octave
  x0: vec4f,                                         // -, 1 = every octave live, nothing stored (the truth to compare with; needs disc-bake.wgsl), time since the volume was baked, softness of the rim (F 25)
  x1: vec4f,                                         // F: 26, 27 what lumps would add to the mass, 28 floor: gas spread evenly between lumps, 29 lean of the sheets
  x2: vec4f,                                         // F: 30 how much shorter in radius a cell is before shearing, 31 smallest cell that lasts over r; the brightest light that can lie behind, all channels (march.py `brightest`); F 32 strength of the first octave
};
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> R: array<vec4f>;      // by radius: ln T, ln H, ln tau, contrast | heat contrast, skin, what keeps the mean of T^4
@group(0) @binding(2) var<storage, read> C: array<vec4f>;      // ln colour by ln T
@group(0) @binding(4) var<storage, read> JT: array<vec4f>;     // light of the centre
@group(0) @binding(5) var<storage, read> bands: array<vec4f>;  // clocks of the patches
@group(0) @binding(6) var<storage, read_write> img: array<vec4f>;
@group(0) @binding(7) var pat: texture_2d_array<f32>;          // stored pattern, layers = heights
@group(0) @binding(8) var light: texture_3d<f32>;              // 1/(1+shadow), and the same blurred
@group(0) @binding(9) var top: texture_2d_array<f32>;          // highest gas, one layer a face
@group(0) @binding(10) var rep: sampler;                       // repeat in azimuth, clamp in radius, linear
@group(0) @binding(11) var repl: sampler;                     // the same for the light grid, whose azimuth is its second axis

const PI = 3.14159265358979;
const TP = 6.28318530717959;
const NR = 512; const NCOL = 2048; const LIMB = 0.6;      // darkening towards the edge of a deep grey layer
const LT0 = 5.703782474656201; const LT1 = 19.519293032620475; const LID = 9.0; const BAND = 0.75; const BANDLO = -2;
const SCALE = 3.72;

fn sq(x: f32) -> f32 { return x * x; }

// ---- spacetime (gas.py, metrics.py) ----
struct Knot { u: f32, v: f32, n: vec3f, m: vec3f, psi: f32, dpsi: f32 };
struct Ray { k: Knot, lam: f32, eta: f32, E: f32 };

fn kerr_rate(u: f32, a: f32, lam: f32) -> f32 { return a * u * (2.0 - a * lam * u) / (1.0 - 2.0 * u + a * a * u * u); }

fn kerr_start(x: vec3f, d: vec3f, a: f32) -> Ray {
  let r = length(x); let n = x / r; let ct = n.z; let st2 = max(1.0 - ct * ct, 1e-14); let st = sqrt(st2);
  let ph = vec3f(-n.y / st, n.x / st, 0.0); let th = vec3f(ph.y * ct, -ph.x * ct, -st);
  let dr = dot(d, n); let dth = dot(d, th); let dph = dot(d, ph);
  let Sg = r * r + a * a * ct * ct; let D = r * r - 2.0 * r + a * a; let A = sq(r * r + a * a) - D * a * a * st2; let om = 2.0 * a * r / A;
  let gph = sqrt(A / Sg); let E = sqrt(Sg * D / A) + om * gph * st * dph; let lam = gph * dph / E * st;
  let w = th * (sqrt(Sg) * dth / E) + ph * (gph * dph / E); let eta = dot(w, w) - a * a * ct * ct - lam * lam;
  var y: Ray; y.k = Knot(1.0 / r, -sqrt(Sg * D) * dr / E / (r * r), n, w, 0.0, 0.0); y.k.dpsi = kerr_rate(y.k.u, a, lam); y.lam = lam; y.eta = eta; y.E = E;
  return y;
}

fn kerr_step(y: Knot, a: f32, lam: f32, eta: f32, h: f32) -> Knot {
  let k = 3.0 * (eta + sq(lam - a)); let q = eta + lam * lam; let aa = a * a; let c1 = aa - lam * lam - eta; let c3 = -2.0 * aa * eta;
  let f0 = y.u * (c1 + y.u * (k + c3 * y.u)); let a0 = -(q + 2.0 * aa * y.n.z * y.n.z) * y.n + vec3f(0, 0, aa * y.n.z);
  let h2 = 0.5 * h; let h8 = h * h * 0.125; let hh = 0.5 * h * h; let s6 = h * h / 6.0; let h6 = h / 6.0;
  let ub = y.u + h2 * y.v + h8 * f0; let b = y.n + h2 * y.m + h8 * a0;
  let f1 = ub * (c1 + ub * (k + c3 * ub)); let e = -(q + 2.0 * aa * b.z * b.z) * b + vec3f(0, 0, aa * b.z);
  let uc = y.u + h * y.v + hh * f1; let c = y.n + h * y.m + hh * e;
  let f2 = uc * (c1 + uc * (k + c3 * uc)); let d = -(q + 2.0 * aa * c.z * c.z) * c + vec3f(0, 0, aa * c.z);
  var o: Knot; o.u = y.u + h * y.v + s6 * (f0 + 2.0 * f1); o.v = y.v + h6 * (f0 + 4.0 * f1 + f2); o.n = y.n + h * y.m + s6 * (a0 + 2.0 * e); o.m = y.m + h6 * (a0 + 4.0 * e + d);
  let um = 0.999 / (1.0 + sqrt(1.0 - aa)); o.dpsi = kerr_rate(min(o.u, um), a, lam); o.psi = y.psi + h6 * (y.dpsi + 4.0 * kerr_rate(min(ub, um), a, lam) + o.dpsi);
  return o;
}

struct Met { tt: f32, tp: f32, pp: f32, rr: f32 };
fn metric(r: f32, c2: f32, a: f32) -> Met {
  let s2 = max(1.0 - c2, 1e-12); let Sg = r * r + a * a * c2; let D = r * r - 2.0 * r + a * a;
  return Met(2.0 * r / Sg - 1.0, -2.0 * a * r * s2 / Sg, (r * r + a * a + 2.0 * a * a * r * s2 / Sg) * s2, Sg / D);
}

// four-velocity t, r, phi; circular outside the last stable orbit, free fall inside
fn velocity(r: f32, nz: f32) -> vec3f {
  let a = P.g1.z; let ri = P.g1.w; let g = metric(r, nz * nz, a); let Rc = r * sqrt(max(1.0 - nz * nz, 1e-12));
  if (Rc >= ri) { let Om = 1.0 / (Rc * sqrt(Rc) + a); let n = -(g.tt + 2.0 * g.tp * Om + g.pp * Om * Om); if (n > 1e-3) { let ut = inverseSqrt(n); return vec3f(ut, 0.0, ut * Om); } }
  let s = ri * sqrt(ri); let d = sqrt(1.0 - 3.0 / ri + 2.0 * a / s); let E = (1.0 - 2.0 / ri + a / s) / d; let L = sqrt(ri) * (1.0 - 2.0 * a / s + a * a / (ri * ri)) / d;
  let q = g.tt * g.pp - g.tp * g.tp; let ut = (-E * g.pp - L * g.tp) / q; let up = (E * g.tp + L * g.tt) / q;
  let e = -(g.tt * ut * ut + 2.0 * g.tp * ut * up + g.pp * up * up) - 1.0;
  if (e < 0.0) { let Om = up / ut; let u = inverseSqrt(max(-(g.tt + 2.0 * g.tp * Om + g.pp * Om * Om), 1e-6)); return vec3f(u, 0.0, u * Om); }
  return vec3f(ut, -sqrt(e / g.rr), up);
}

fn dt_dtau(r: f32, nz: f32, lamb: f32, a: f32) -> f32 {
  let L = -lamb; let q = r * r + a * a; return q * (q - a * L) / max(q - 2.0 * r, 1e-9) + a * (L - a * (1.0 - nz * nz));
}

// ---- pattern (swirl.py) ----
fn hash(i: u32, j: u32, k: u32, s: u32) -> u32 {
  var h = i * 374761393u + j * 668265263u + k * 1440662683u + s * 1274126177u;
  h = (h ^ (h >> 15u)) * 2246822519u; h = (h ^ (h >> 13u)) * 3266489917u; return h ^ (h >> 16u);
}
fn grad(h: u32, x: f32, y: f32, z: f32) -> f32 {
  let q = h & 15u; let u = select(y, x, q < 8u); let v = select(select(z, x, q == 12u || q == 14u), y, q < 4u);
  return select(-u, u, (q & 1u) == 0u) + select(-v, v, (q & 2u) == 0u);
}
fn noise(p: vec3f, ny: u32, s: u32) -> f32 {
  let f = floor(p); let i = vec3i(f); let x = p - f; let w = x * x * x * (x * (x * 6.0 - 15.0) + 10.0); let jy = i.y - i32(ny) * i32(floor(f.y / f32(ny))); let j0 = u32(jy); let j1 = (j0 + 1u) % ny; var o = 0.0;
  for (var di = 0u; di < 2u; di++) { let wa = select(1.0 - w.x, w.x, di == 1u); let X = u32(i.x) + di; let dx = x.x - f32(di);
    for (var dk = 0u; dk < 2u; dk++) { let wc = wa * select(1.0 - w.z, w.z, dk == 1u); let Z = u32(i.z) + dk; let dz = x.z - f32(dk);
      o += wc * mix(grad(hash(X, j0, Z, s), dx, x.y, dz), grad(hash(X, j1, Z, s), dx, x.y - 1.0, dz), w.y); } }
  return o * SCALE;
}

// the fine octaves, added to the stored coarse ones: rounded field, ridge field, share of variance kept
fn fine(lr: f32, phi: f32, zr: f32, back: f32, foot: f32) -> vec3f {
  let b = lr / BAND; let j = floor(b); var f = b - j; f = f * f * (3.0 - 2.0 * f); let Om = 1.0 / (exp(1.5 * lr) + P.g1.z); let noct = i32(P.f4.y); let e0 = i32(P.f4.w);
  var tot = 0.0; var tof = 0.0; for (var e = 0; e < noct; e++) { tot += exp2(-2.0 * P.f4.z * f32(e)); tof += exp2(-2.0 * P.f3.w * f32(e)); }
  var s = vec3f(0.0);
  for (var q = 0; q < 2; q++) {
    let wb = select(cos(0.5 * PI * f), sin(0.5 * PI * f), q == 1); if (wb < 1e-3) { continue; }
    for (var l = 0; l < 2; l++) {
      let c = bands[(i32(j) + q - BANDLO) * 2 + l]; var age = c.x - back; var sd = u32(c.z); if (age < 0.0) { age += c.y; sd = u32(c.w); }
      let w = wb * sin(PI * age / c.y); if (w < 1e-3) { continue; }
      let turns = age * Om / TP; let born = P.f2.x * (0.4 + 1.2 * f32((sd * 7919u) & 1023u) / 1023.0); var y0 = (phi - Om * age + born * lr) / TP; y0 -= floor(y0);
      let sh = born + TP * 1.5 * turns; let st = sqrt(1.0 + sh * sh); let x0 = lr / TP; let z0 = (zr - P.f0.y * turns) / (TP * P.f0.z);
      for (var e = e0; e < noct; e++) {
        let N = u32(P.f4.x) << u32(e); let Nf = f32(N); let fd = clamp(1.5 - 2.2 * foot * Nf * st / TP, 0.0, 1.0); if (fd <= 0.0) { break; }
        let v = noise(vec3f(x0 * Nf + 17.3 * f32(e), y0 * Nf, z0 * Nf + 5.1 * f32(e)), N, sd + 131u * u32(e)); let am = exp2(-P.f4.z * f32(e));
        s += w * fd * vec3f(am * v, exp2(-P.f3.w * f32(e)) * (0.815 - abs(v)) * 1.725, w * am * am * fd);
      }
    }
  }
  return vec3f(s.x / sqrt(tot), s.y / sqrt(tof), s.z / tot);
}

fn stored(lr: f32, phi: f32, q: f32, zr: f32, back: f32, foot: f32) -> vec4f {
  let n = vec3f(vec2f(textureDimensions(pat)), f32(textureNumLayers(pat))); let ph = phi + (back - P.bx.w) / (exp(1.5 * lr) + P.g1.z) + P.m0.z * (lr - P.m0.x);
  let dr = (P.m0.y - P.m0.x) / n.y; let lv = clamp(log2(max(foot * 2.2 / dr, 1.0)), 0.0, f32(textureNumLevels(pat)) - 1.001);
  let zz = clamp((q / P.m0.w + 1.0) * 0.5 * (n.z - 1.0), 0.0, n.z - 1.001); let k = i32(zz); let fz = zz - f32(k); let uv = vec2f(ph / TP, (lr - P.m0.x) / (P.m0.y - P.m0.x));
  var o = mix(textureSampleLevel(pat, rep, uv, k, lv), textureSampleLevel(pat, rep, uv, k + 1, lv), fz);
  o = vec4f(o.xyz / sqrt(1.0 - 2.0 * fz * (1.0 - fz) * (1.0 - P.m1.xyz)), o.w);
  if (P.f4.w > 0.0) { let f = fine(lr, phi, zr, back - P.bx.w, foot); let g = exp(P.f2.y * o.z - P.f2.y * P.f2.y); o = vec4f(o.x + g * f.x, o.y + g * f.y, o.z, max(o.w - f.z, 0.0)); }
  return o;
}

// ---- the gas (march.py density) ----
struct Row { a: vec4f, b: vec4f };
fn row(lr: f32) -> Row { let x = clamp((lr - P.g0.x) / P.g0.y, 0.0, f32(NR) - 1.001); let i = u32(x); let f = x - f32(i); return Row(mix(R[2u * i], R[2u * i + 2u], f), mix(R[2u * i + 1u], R[2u * i + 3u], f)); }
fn lnH(lr: f32) -> f32 { let x = clamp((lr - P.g0.x) / P.g0.y, 0.0, f32(NR) - 1.001); let i = u32(x); return mix(R[2u * i].y, R[2u * i + 2u].y, x - f32(i)); }

struct Gas { rho: f32, above: f32, o: vec4f };
fn density(lr: f32, phi: f32, z: f32, back: f32, foot: f32, w: Row) -> Gas {
  let q = z / exp(w.a.y); if (abs(q) > LID) { return Gas(0.0, 0.0, vec4f(0.0)); } var o: vec4f; if (P.x0.y > 0.0) { o = fields(lr, phi, z * exp(-lr), back - P.bx.w, foot, 0.0, 0.0); } else { o = stored(lr, phi, q, z * exp(-lr), back, foot); } return gas_at(lr, z, w, o);
}
// gas above height p over the density at p (march.py, over)
fn over(p: f32, sk: f32) -> f32 {
  let g = 1.0 / (1.0 / sk + 0.2 + 0.5 * sk + 1.1 * max(p - 2.0, 0.0)); if (p >= 2.0) { return g; } let t = sk - (sk - g) * exp(-(2.0 - max(p, 1.0)) / sk); if (p >= 1.0) { return t; }
  let q = p * p; return (0.7468 - p * (1.0 - q * (1.0 / 3.0 - q * (0.1 - q * 0.0199))) + 0.3679 * t) * exp(q);
}
// gas here over that of the smooth disc, mean 1; s: contrast (march.py, amount)
fn amount(o: vec4f, s: f32) -> f32 { return P.x1.z + (1.0 - P.x1.z) * exp(s * (o.x * sqrt(1.0 - P.f0.w) - o.y * sqrt(P.f0.w)) - s * s * (P.x1.x + P.x1.y * s) * (1.0 - o.w)); }
fn gas_at(lr: f32, z: f32, w: Row, o: vec4f) -> Gas {
  let H = exp(w.a.y); let q = z / H; let a = abs(q); var g = Gas(0.0, 0.0, o); let top_ = w.a.w; let sk = w.b.y;
  let x = (P.f3.x - lr) / P.f3.y + P.f3.z * (o.z + 0.6 * o.x) - 0.25 * max(a - 0.8, 0.0); if (x <= 1.0 - sqrt(21.9 / P.x0.w)) { return g; }
  let k = select(1.0, exp(-P.x0.w * sq(1.0 - x)), x < 1.0);
  let h = exp(P.f2.z * (1.8 - 0.8 * k) * o.z + 0.07 * o.x) * (0.55 + 0.45 * k); let s = P.f1.x + (top_ * (1.6 - 0.6 * k) - P.f1.x) * clamp(a / h / 0.9 - 0.2 + (1.0 - k), 0.0, 1.0);
  let am = amount(o, s); let p = a / h; if (p >= 5.0) { return g; }
  let ln = select(-1.0 - (p - 1.0) / sk - select(0.0, 0.6 * sq(p - 2.0), p > 2.0), -p * p, p < 1.0);
  let body = exp(ln) * am / h; var above = body * h * over(p, sk); var e = 0.0;
  if (P.f2.w > 0.0 && p > 0.8) {
    let w2 = P.f1.w * P.f1.w; let m = (1.0 - P.f1.z) + P.f1.z * exp(-o.x * o.x / w2) * sqrt(1.0 + 2.0 / w2);
    e = P.f2.w * exp(-3.0 * (p - 1.0) - select(0.0, 1.5 * sq(p - 2.0), p > 2.0)) * m * min((p - 0.8) * 5.0, 1.0) * sq(max(1.0 - sq(p / 4.0), 0.0)); above += e / 3.0;
  }
  let base = exp(w.a.z) / (H * over(0.0, sk)) * k; g.above = above * base * H; g.rho = base * (body + e); return g;
}

fn spent(Tr: f32, I: vec3f) -> bool { return Tr * P.x2.z < P.s0.w * (I.x + I.y + I.z) || Tr < 1e-26; }        // nothing behind can still change this ray by more than the share asked for
fn lut(lt: f32) -> vec3f { let x = clamp((lt - LT0) / (LT1 - LT0) * f32(NCOL - 1), 0.0, f32(NCOL) - 1.001); let i = u32(x); return exp(mix(C[i].xyz, C[i + 1u].xyz, x - f32(i))); }
fn slope(lt: f32) -> f32 { let dx = (LT1 - LT0) / f32(NCOL - 1); let i = u32(clamp((lt - LT0) / dx, 4.0, f32(NCOL) - 6.0)); return (C[i + 4u].y - C[i - 4u].y) / (8.0 * dx); }
// what the gas sends out: ln T of the surface, limb darkening, share and ln T of scattered light. Only place matters, but for a small term in gg
fn source(lR: f32, phi: f32, q: f32, nz: f32, gg: f32, w: Row, g: Gas) -> vec4f {
  let tmid = exp(w.a.z); let tu = min(g.above, tmid); let sT = w.b.x; let hn = w.b.z; let n = 0.55 * g.o.z - 0.45 * g.o.x + 0.70 * g.o.y;
  var lT = w.a.x + sT * n - hn; lT += 0.25 * min(slope(lT + log(gg)), 6.0) * hn * g.o.w; let lT0 = lT; var wi = 0.0; var tc = 0.0;
  if (P.f1.y > 0.0 && lR > P.g2.z) {
    let na = 14u; let nj = arrayLength(&JT) / na; let lj = min((lR - P.g2.z) / (P.g2.w - P.g2.z) * f32(nj - 1u), f32(nj) - 1.001); let an = min(abs(nz) / 0.8 * f32(na - 1u), f32(na) - 1.001); let i = u32(lj); let j = u32(an); let b = i * na + j;
    let J = mix(mix(JT[b].xyz, JT[b + na].xyz, lj - f32(i)), mix(JT[b + 1u].xyz, JT[b + na + 1u].xyz, lj - f32(i)), an - f32(j));
    let sh2 = 1.0 / textureSampleLevel(light, repl, vec3f((q / P.g2.x + 1.0) * 0.5, phi / TP, (lR - P.g0.z) / (P.g0.w - P.g0.z)), 0.0).xy - 1.0;
    let m0 = clamp(tu / max(sh2.x, 1e-4), 0.02, 1.0); let ex = exp(-sh2.x); tc = J.y; let al = P.f1.y / (1.0 + exp(8.0 * (8.85 - lT)));
    lT = 0.25 * log(exp(4.0 * lT) + (1.0 - al) * 4.0 * m0 * exp(J.z) * (0.5 * ex + 0.5 * exp(-sh2.y) + 0.5 * m0)); wi = exp(J.x) * al * (ex + 2.0 * m0 + 3.0 * m0 * m0 * (1.0 - ex));
  }
  lT += (0.35 * sT * n - 0.1225 * hn) * clamp((lT - lT0) * 4.0, 0.0, 1.0); 
  return vec4f(lT, LIMB, wi, tc);
}
// heat balance of a grey layer shining from both faces: ln T of the gas over that of its surface. Deep gas and thin gas are hotter, not brighter or dimmer: all of it is a black body (march.py, grey)
fn grey(tu: f32, tm: f32, u: f32, ext: f32) -> f32 { let t = min(tu, min(tm, 6.0)); let b = ((1.0 - u) + u * t * (1.0 - 0.5 * t / max(tm, 1e-9))) / (1.0 - 0.5 * u); return 0.25 * log(b + ext * (1.0 - u / 3.0) / (1.0 - 0.5 * u)); }
fn glow(lR: f32, phi: f32, q: f32, nz: f32, gg: f32, w: Row, g: Gas) -> vec3f { let s = source(lR, phi, q, nz, gg, w, g); let e = grey(g.above, exp(w.a.z), s.y, w.b.w); var c = lut(s.x + e + log(gg)); if (s.z > 1e-12) { c += s.z * lut(s.w + log(gg)); } return c; }

// one cubic piece: value of u, n, psi at x in 0..1, and slopes of u and nz
struct Pt { r: f32, n: vec3f, psi: f32, du: f32, dnz: f32 };
fn herm(a: Knot, b: Knot, h: f32, x: f32) -> Pt {
  let m = 1.0 - x; let A = (1.0 + 2.0 * x) * m * m; let B = x * m * m * h; let Cc = x * x * (3.0 - 2.0 * x); let D = -x * x * m * h; let e = -6.0 * x * m / h; let f = m * (1.0 - 3.0 * x); let g = x * (3.0 * x - 2.0);
  return Pt(1.0 / max(A * a.u + B * a.v + Cc * b.u + D * b.v, 1e-9), A * a.n + B * a.m + Cc * b.n + D * b.m, A * a.psi + B * a.dpsi + Cc * b.psi + D * b.dpsi, e * (a.u - b.u) + f * a.v + g * b.v, e * (a.n.z - b.n.z) + f * a.m.z + g * b.m.z);
}
fn chord(k: Knot, r: f32, n: vec3f) -> f32 { let q = 1.0 / max(k.u, 1e-9); let d = n - k.n; return sqrt(max(sq(r - q) + r * q * dot(d, d), 0.0)); }

fn shoot(px: vec2f, id: vec2u) -> vec4f {
  let pix = P.eye.w; let d = normalize(P.bz.xyz + P.bx.xyz * ((px.x - 0.5 * P.by.w) * pix) - P.by.xyz * ((px.y - 0.5 * P.bz.w) * pix)); let a = P.g1.z; let ab = -a;     // the ray runs backwards, so it feels the opposite spin
  let rho = length(P.eye.xyz); let r0 = rho * (1.0 + 1.0 / rho + (1.0 - a * a) / (4.0 * rho * rho)); let ray = kerr_start(P.eye.xyz * (r0 / rho), d, ab); let lam = ray.lam; let eta = ray.eta; let ef = 1.0 / ray.E;
  let uh = 1.0 / (1.0 + sqrt(1.0 - a * a)); let uo = 1.0 / P.g1.y; let kk = eta + sq(lam - ab); var k0 = ray.k; var I = vec3f(0.0); var Tr = 1.0; var run = 0.0; var del = 0.0; var tau = 0.0; var first = true; var count = 0.0;
  let jt = f32(hash(id.x, id.y, 1u, 9u) & 0xffffu) / 65536.0; let jit = 0.2 + 0.8 * jt; var seed = u32(jit * 1e9);
  for (var step = 0; step < 90; step++) {
    let h = 0.2 / sqrt(1.0 + 0.25 * abs(eta + lam * lam) + 4.5 * kk * k0.u); let k1 = kerr_step(k0, ab, lam, eta, h); if (k1.u >= uh * 0.985 || k1.u <= 0.0) { break; }
    if (k1.u < uo && k1.v < 0.0 && k0.u < uo) { break; }
    let seg = chord(k0, 1.0 / k1.u, k1.n); let f0 = dt_dtau(1.0 / k0.u, k0.n.z, lam, a) * k0.u * k0.u; let f1 = min(dt_dtau(1.0 / k1.u, k1.n.z, lam, a) * k1.u * k1.u, 50.0); let dtm = seg * 0.5 * (f0 + f1); let hm = P.g2.y;
    if (P.m1.w > 0.0) { I += vec3f(seg * 1e-6); } else if (max(k0.u, k1.u) >= uo && !((k0.n.z > hm && k1.n.z > hm) || (k0.n.z < -hm && k1.n.z < -hm))) {
      var x = 0.0;
      for (var guard_ = 0; guard_ < 400 && x < 1.0 - 1e-6; guard_++) {
        var s = herm(k0, k1, h, x); let H = exp(lnH(log(s.r))); let q0 = abs(s.r * s.n.z) / H; let per = 1.0 / (s.r * s.r * h);
        var st = P.s0.x * H * select(P.s0.z, 0.25, q0 < 1.2 || q0 > 4.5 || tau > 1.0) * per; let lim = max(0.06 * s.r * per, 1e-3); if (q0 > P.g2.x) { st = max((q0 - P.g2.x) * H * 0.7, 0.1 * H) * per; }
        if (q0 > 1.0) {
          let lt = (log(s.r * sqrt(max(1.0 - s.n.z * s.n.z, 1e-9))) - P.g0.z) / (P.g0.w - P.g0.z);
          if (lt >= 0.0 && lt < 1.0) { let dim = vec2f(textureDimensions(top)); let tp = textureLoad(top, vec2i(vec2f(fract((atan2(s.n.y, s.n.x) + s.psi) / TP), lt) * dim), select(1, 0, s.n.z > 0.0), 0).x; if (q0 > tp) { st = max(st, min((q0 - tp) * H * 0.8, 0.06 * s.r) * per); } }
        }
        st = min(st, min(lim, 1.0 - x)); if (first) { st *= jit; first = false; }
        if (s.r > P.g1.y || s.r < P.g1.x) { x += min(lim, 1.0 - x); continue; }
        var dd = 0.0; seed = seed * 1664525u + 1013904223u; let u = f32((seed >> 8u) & 0xffffu) / 65536.0; var g: Gas; var w: Row; var lR = 0.0; var phi = 0.0; var gg = 1.0;
        for (var tries = 0; tries < 9; tries++) {
          let y = x + st * (0.1 + 0.8 * u); s = herm(k0, k1, h, y); if (s.r < P.g1.x) { dd = 0.0; break; } let pl = chord(k0, s.r, s.n); let ty = del + pl * (f0 + 0.5 * (f1 - f0) * pl / max(seg, 1e-12));
          lR = log(max(s.r * sqrt(max(1.0 - s.n.z * s.n.z, 1e-9)), P.g1.x)); phi = atan2(s.n.y, s.n.x) + s.psi; w = row(lR); g = density(lR, phi, s.r * s.n.z, ty, max(pix * (run + pl), 0.28 * st / per) / s.r, w); count += 1.0;
          if (g.rho < 1.4e-11) { dd = 0.0; break; }
          let V = velocity(s.r, s.n.z); let kr = s.du * s.r * s.r / max(s.r * s.r - 2.0 * s.r + a * a, 1e-12); let nu = max(V.x + lam * V.z - kr * V.y, 1e-3); gg = ef / nu;
          dd = g.rho * nu * (s.r * s.r + a * a * s.n.z * s.n.z) * h * st; let cap = min(P.s0.y, 0.05 + 0.4 * tau); if (dd <= cap || tau > 4.0) { break; } st *= max(0.7 * cap / dd, 0.3);
        }
        x += st; if (dd <= 1e-7) { continue; }
        let ex = exp(-dd); I += Tr * (1.0 - ex) * glow(lR, phi, s.r * s.n.z / exp(w.a.y), s.n.z, gg, w, g); Tr *= ex; tau += dd; if (spent(Tr, I)) { return vec4f(I, count); }
      }
    }
    run += seg; del += dtm; k0 = k1;
  }
  return vec4f(I, count);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let w = u32(P.by.w); let id = vec2u(g.x, g.y + P.size.x) * P.size.yz + vec2u(P.size.w % P.size.y, P.size.w / P.size.y); if (id.x >= w || id.y >= u32(P.bz.w)) { return; }
  img[id.y * w + id.x] = shoot(vec2f(id) + 0.5, id);
}
