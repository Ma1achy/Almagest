fn galSech2(d: f32, h: f32) -> f32 {
  let rate = 1.813799364 / max(h, 1e-6);
  let e = exp(-min(abs(d) * rate, 60.0));
  return rate * e / ((1.0 + e) * (1.0 + e));
}

fn galGauss(d: f32, h: f32) -> f32 {
  let hh = max(h, 1e-6);
  let q = d / hh;
  return exp(-min(0.5 * q * q, 60.0)) / (2.506628275 * hh);
}

fn galExpP(d: f32, h: f32) -> f32 {
  let hh = max(h, 1e-6);
  return exp(-min(abs(d) / hh, 60.0)) / (2.0 * hh);
}

// source: good-march vt-sample.wgsl cancellation-free sech^2, exp, and Gaussian CDFs.
fn galSech2CdfDiff(da: f32, db: f32, h: f32) -> f32 {
  let hh = max(h, 1e-6);
  let a = clamp(0.906899682 * da / hh, -20.0, 20.0);
  let b = clamp(0.906899682 * db / hh, -20.0, 20.0);
  return (exp(b - a) - exp(a - b)) / ((exp(a) + exp(-a)) * (exp(b) + exp(-b)));
}

fn galExpCdf(d: f32, h: f32) -> f32 {
  let hh = max(h, 1e-6);
  return 0.5 * sign(d) * (1.0 - exp(-min(abs(d) / hh, 60.0)));
}

fn galExpCdfDiff(da: f32, db: f32, h: f32) -> f32 {
  let hh = max(h, 1e-6);
  if (da * db > 0.0) {
    return 0.5 * sign(da) * (exp(-min(abs(da) / hh, 60.0)) - exp(-min(abs(db) / hh, 60.0)));
  }
  return galExpCdf(db, hh) - galExpCdf(da, hh);
}

// source: Abramowitz & Stegun 7.1.26 erf approximation (|err| < 1.5e-7).
fn galErf(x: f32) -> f32 {
  let t = 1.0 / (1.0 + 0.3275911 * abs(x));
  let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-min(x * x, 60.0));
  return select(-y, y, x >= 0.0);
}

fn galGaussCdf(d: f32, h: f32) -> f32 {
  let hh = max(h, 1e-6);
  return 0.5 * galErf(d / (1.414213562 * hh));
}

// source: good-march vt-sample.wgsl vt_profile_at inverse CDF of exp(-|x|) over [a, b].
fn galProfileAt(a: f32, b: f32, j: f32) -> f32 {
  let x = abs(b - a);
  if (x < 1e-3) { return j; }
  if (a * b >= 0.0) {
    let fromA = abs(a) <= abs(b);
    let k = select(1.0 - j, j, fromA);
    let u = clamp(-log(max(1.0 - k * (1.0 - exp(-min(x, 60.0))), 1e-30)) / x, 0.0, 1.0);
    return select(1.0 - u, u, fromA);
  }
  let wa = 1.0 - exp(-min(abs(a), 60.0));
  let y = j * (wa + 1.0 - exp(-min(abs(b), 60.0))) - wa;
  return clamp((abs(a) - sign(y) * log(max(1.0 - abs(y), 1e-30))) / x, 0.0, 1.0);
}

fn galHaloPhi1(x: f32) -> f32 {
  if (x < 1e-3) { return 1.0 - x * (0.5 - x * (0.16666667 - 0.04166667 * x)); }
  return (1.0 - exp(-min(x, 60.0))) / x;
}

// source: good-march vt-sample.wgsl vt_halo_mean_exp exact vertical mean of exp(-|z - z0| / h).
fn galHaloMeanExp(base: u32, za: f32, zb: f32) -> f32 {
  let haloDust = galHead(base, GALAXY_HEAD_HALO_DUST);
  let shadowExt = galHead(base, GALAXY_HEAD_SHADOW_EXT);
  if (haloDust.x <= 0.0) { return 1.0; }
  let h = max(haloDust.x, 1e-6);
  let a = (za - shadowExt.w) / h;
  let b = (zb - shadowExt.w) / h;
  let dz = abs(b - a);
  if (dz < 1e-5) { return exp(-min(0.5 * abs(a + b), 60.0)); }
  if (a * b < 0.0) {
    let aa = abs(a);
    let bb = abs(b);
    return (aa * galHaloPhi1(aa) + bb * galHaloPhi1(bb)) / dz;
  }
  return exp(-min(min(abs(a), abs(b)), 60.0)) * galHaloPhi1(dz);
}

fn galHaloAt(base: u32, za: f32, zb: f32, jitter: f32) -> f32 {
  let haloDust = galHead(base, GALAXY_HEAD_HALO_DUST);
  let shadowExt = galHead(base, GALAXY_HEAD_SHADOW_EXT);
  if (haloDust.x <= 0.0) { return jitter; }
  return galProfileAt((za - shadowExt.w) / haloDust.x, (zb - shadowExt.w) / haloDust.x, jitter);
}

// source: good-march vt-sample.wgsl vt_halo_chord intersection of local ray with halo ellipsoid.
fn galHaloChord(base: u32, o: vec3f, d: vec3f) -> vec2f {
  let haloDust = galHead(base, GALAXY_HEAD_HALO_DUST);
  let shadowExt = galHead(base, GALAXY_HEAD_SHADOW_EXT);
  if (shadowExt.z <= 0.0) { return vec2f(-1e30, 1e30); }
  let s = vec3f(1.0 / shadowExt.z, 1.0 / shadowExt.z, 1.0 / max(haloDust.y, 1e-6));
  let ro = (o - vec3f(0.0, 0.0, shadowExt.w)) * s;
  let rd = d * s;
  let aa = max(dot(rd, rd), 1e-30);
  let bb = dot(ro, rd);
  let disc = bb * bb - aa * (dot(ro, ro) - 1.0);
  if (disc <= 0.0) { return vec2f(1.0, 0.0); }
  let root = sqrt(disc);
  return vec2f((-bb - root) / aa, (-bb + root) / aa);
}

// source: good-march stellar-field.wgsl cancellation-free sech^2 slab mean.
fn galSheet(z: f32, h: f32, dz: f32) -> f32 {
  let hh = max(h, 1e-6);
  let dzz = max(dz, 1e-5 * hh);
  let invH = 1.0 / hh;
  let az = abs(z);
  let a = (az - 0.5 * dzz) * invH;
  let d = dzz * invH;
  const K: f32 = 2.8853900817779268;
  let ea = exp2(-min(K * abs(a), 80.0));
  let ed = exp2(-min(K * d, 80.0));
  let oneMinusEd = select(1.0 - ed, 2.0 * d * (1.0 - d * (1.0 - 0.6666667 * d)), d < 0.02);
  let eb = select(ed / max(ea, 1e-30), ea * ed, a >= 0.0);
  let num = select(oneMinusEd, ea * oneMinusEd, a >= 0.0);
  return num / ((1.0 + ea) * (1.0 + eb) * dzz);
}

fn galLessThanOne(x: f32) -> f32 {
  return select(1.0 - exp(-min(x, 60.0)), x * (1.0 - x * (0.5 - x / 6.0)), x < 0.02);
}

// source: Bland-Hawthorn & Gerhard 2016 exponential vertical disc slab mean.
fn galSlab(z: f32, h: f32, dz: f32) -> f32 {
  let hh = max(h, 1e-6);
  let d = max(dz, 1e-5 * hh) / hh;
  let low = abs(z) / hh - 0.5 * d;
  let beyond = exp(-min(max(low, 0.0), 60.0)) * galLessThanOne(d);
  return select(galLessThanOne(-low) + galLessThanOne(low + d), beyond, low >= 0.0) / (2.0 * d * hh);
}
