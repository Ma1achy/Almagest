// source: Hapke 1981, 2002 bidirectional reflectance and two-lobed phase function.
fn hapkeLobes(cg: f32, b: f32, c: f32) -> f32 {
  let b2 = b * b;
  return (1.0 + c) / 2.0 * (1.0 - b2) / pow(1.0 - 2.0 * b * cg + b2, 1.5)
       + (1.0 - c) / 2.0 * (1.0 - b2) / pow(1.0 + 2.0 * b * cg + b2, 1.5);
}
fn hapkeBare(g: f32, width: f32) -> f32 { return 1.0 / (1.0 + tan(min(g, 3.1) / 2.0) / width); }
fn hapkePhase(g: f32, surge: f32, width: f32, b: f32, c: f32) -> f32 {
  return (1.0 + surge * hapkeBare(g, width)) * hapkeLobes(cos(g), b, c);
}
fn hapkeTerm(w: vec3f, mu0: f32, mu: f32, phase: vec3f) -> vec3f {
  let gamma = sqrt(1.0 - w);
  let h0 = (1.0 + 2.0 * mu0) / (1.0 + 2.0 * mu0 * gamma);
  let h1 = (1.0 + 2.0 * mu) / (1.0 + 2.0 * mu * gamma);
  return w / 4.0 * (phase + h0 * h1 - 1.0);
}
fn isotropicShare(w: vec3f) -> vec3f {
  let mu0 = sqrt(0.75);
  return hapkeTerm(w, mu0, 1.0, vec3f(1.0)) / (mu0 + 1.0);
}
fn hapkePart(w: vec3f, mu0: f32, mu: f32, phase: vec3f) -> vec3f {
  return hapkeTerm(w, mu0, mu, phase) * mu0 / (mu0 + mu + 1e-6);
}
fn hapke(w: vec3f, mu0: f32, mu: f32, g: f32, surge: f32, width: f32, b: f32, c: f32) -> vec3f {
  return hapkePart(w, mu0, mu, vec3f(hapkePhase(g, surge, width, b, c)));
}
// source: reference geometry and grain phase parameters from planet-surfaces.
fn hapkeW(r: vec3f) -> vec3f {
  let phase = vec3f(hapkePhase(0.5236, 1.6, 0.06, 0.24, 0.45));
  var lo = vec3f(0.0);
  var hi = vec3f(0.9999);
  for (var i = 0; i < 22; i++) {
    let mid = (lo + hi) / 2.0;
    let over = hapkePart(mid, 0.866, 1.0, phase) / 0.866 - r;
    lo = select(lo, mid, over < vec3f(0.0));
    hi = select(mid, hi, over < vec3f(0.0));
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
// source: fit, the grain whose loose soil sends back r at 30 degrees, seen from above, by soilLight; within 4 % of r
fn soilGrain(r: vec3f) -> vec3f {
  let s = min(max(r, vec3f(0.0)) / 0.9055, vec3f(1.0));
  let gamma = (1.0 - s) * (1.0 + 1.06934 * s) / (1.0 + 1.78518 * s + 3.45576 * s * s);
  return 1.0 - gamma * gamma;
}
// source: Hapke 1984, macroscopic roughness; LROC WAC Hapke parameter maps (Sato et al. 2014), the mean slope of the lunar soil is 23.657 degrees, this its tangent, and the last factor below is 1 / sqrt(1 + pi t^2)
const SOIL_SLOPE = 0.438074;
fn slopesSide(c: f32) -> f32 { return exp(-0.636620 / SOIL_SLOPE * c / sqrt(1.0 - c * c)); }
fn slopesSeen(c: f32) -> f32 { return exp(-0.318310 / (SOIL_SLOPE * SOIL_SLOPE) * c * c / (1.0 - c * c)); }
fn slopesLift(c: f32, seen: f32, d: f32) -> f32 { return c + sqrt(1.0 - c * c) * SOIL_SLOPE * seen / d; }
// source: Hapke 1986, the surge is the light from the near face of a grain over all it scatters; ESTIMATE 0.5 of a white grain's, which gives
// the 0.5 of Europa (Belgacem et al. 2020, mean grain 0.93) and the 1.6 of the Moon
fn soilLight(r: vec3f, mu0: f32, mu: f32, g: f32) -> vec3f {
  let w = soilGrain(r);
  let surge = min(vec3f(1.6), 0.5 / max(w, vec3f(1e-3)));
  let high = min(max(max(mu0, mu), 0.001), 0.99999); let low = min(max(min(mu0, mu), 0.001), 0.99999);
  let turn = min(max((cos(g) - mu0 * mu) / sqrt((1.0 - high * high) * (1.0 - low * low)), -1.0), 1.0); let angle = acos(clamp(turn, -1.0, 1.0));
  let hidden = exp(-2.0 * tan(min(angle, 3.1) / 2.0));
  let farLow = slopesSeen(low); let back = 0.5 * (1.0 - turn) * slopesSeen(high);
  let d = 2.0 - slopesSide(low) - angle / 3.14159265 * slopesSide(high);
  let upHigh = slopesLift(high, turn * farLow + back, d); let upLow = slopesLift(low, farLow - back, d);
  let eye = select(upHigh, upLow, mu0 >= mu);
  let whole = slopesLift(high, slopesSeen(high), 2.0 - slopesSide(high));
  let share = mu0 * eye / (whole * slopesLift(low, farLow, 2.0 - slopesSide(low)) * (1.0 - hidden + hidden * high / whole));
  return share * hapkePart(w, 0.789854 * (upLow + upHigh - eye), 0.789854 * eye,
    (1.0 + surge * hapkeBare(g, 0.06)) * hapkeLobes(cos(g), 0.24, 0.45));
}
