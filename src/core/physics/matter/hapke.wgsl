// source: Hapke 1981, 2002 bidirectional reflectance and two-lobed phase function.
fn hapkeLobes(cg: f32, b: f32, c: f32) -> f32 {
  let b2 = b * b;
  return (1.0 + c) / 2.0 * (1.0 - b2) / pow(1.0 - 2.0 * b * cg + b2, 1.5)
       + (1.0 - c) / 2.0 * (1.0 - b2) / pow(1.0 + 2.0 * b * cg + b2, 1.5);
}
fn hapkePhase(g: f32, surge: f32, width: f32, b: f32, c: f32) -> f32 {
  return (1.0 + surge / (1.0 + tan(min(g, 3.1) / 2.0) / width)) * hapkeLobes(cos(g), b, c);
}
fn hapkeTerm(w: f32, mu0: f32, mu: f32, phase: f32) -> f32 {
  let gamma = sqrt(1.0 - w);
  let h0 = (1.0 + 2.0 * mu0) / (1.0 + 2.0 * mu0 * gamma);
  let h1 = (1.0 + 2.0 * mu) / (1.0 + 2.0 * mu * gamma);
  return w / 4.0 * (phase + h0 * h1 - 1.0);
}
fn isotropicShare(w: f32) -> f32 {
  let mu0 = sqrt(0.75);
  return hapkeTerm(w, mu0, 1.0, 1.0) / (mu0 + 1.0);
}
fn hapkePart(w: f32, mu0: f32, mu: f32, phase: f32) -> f32 {
  return hapkeTerm(w, mu0, mu, phase) * mu0 / (mu0 + mu + 1e-6);
}
fn hapke(w: f32, mu0: f32, mu: f32, g: f32, surge: f32, width: f32, b: f32, c: f32) -> f32 {
  return hapkePart(w, mu0, mu, hapkePhase(g, surge, width, b, c));
}
// source: reference geometry and grain phase parameters from planet-surfaces.
fn hapkeW(r: f32) -> f32 {
  let phase = hapkePhase(0.5236, 1.6, 0.06, 0.24, 0.45);
  var lo = 0.0;
  var hi = 0.9999;
  for (var i = 0; i < 22; i++) {
    let mid = (lo + hi) / 2.0;
    if (hapkePart(mid, 0.866, 1.0, phase) / 0.866 < r) { lo = mid; } else { hi = mid; }
  }
  return (lo + hi) / 2.0;
}
// source: Smith shadowing, Walter et al. 2007 rational approximation.
fn slopesHide(mu: f32, sigma: f32) -> f32 {
  if (mu >= 0.9999 || sigma < 1e-4) { return 0.0; }
  let a = max(mu, 1e-4) / (sigma * sqrt(2.0) * sqrt(1.0 - min(mu * mu, 0.99999)));
  if (a > 1.6) { return 0.0; }
  return (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
}
