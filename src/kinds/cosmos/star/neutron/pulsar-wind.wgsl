// source: Kirk, Skjæraasen & Gallant, A&A 388, L29 (2002); Rybicki & Lightman (1979) Ch. 4 & 6; light cylinders
const PW_ROWS = 176u;
const PW_SYNC_P = 2.2;
const PW_SYNC_ALPHA = 0.6;
const PW_SYNC_BEXP = 1.6;
// source: Sari, Piran and Narayan (1998), pairs that cool at once give what they are given however strong the field; about half a light cylinder from the star, and as the near law of cloud/compact-look-4 wind.py `plasma`, which holds no field
const PW_COOLED = 2.0;
fn pw_gas(p: vec3f, r: f32, k: vec3f, t: f32, lag: f32, lean: vec3f) -> vec3f {
  let n = p / r; let a = lean.z - lag - r * sn_smooth(0.0, 0.8, r); let ca = cos(a); let sa = sin(a);
  let mHat = vec3f(lean.x * ca, lean.x * sa, lean.y);
  let mu = dot(mHat, n); let s2 = max(1.0 - mu * mu, 1e-5);
  let rho = length(p.xy); let sinTh = max(rho / r, 1e-3);
  let ePhi = select(vec3f(1.0, 0.0, 0.0), vec3f(-p.y, p.x, 0.0) / rho, rho > 1e-5);
  let fadeOut = sn_smooth(0.5, 1.6, r);
  let fadeCorot = 1.0 - sn_smooth(0.7, 1.5, r);
  // source: Rybicki & Lightman (1979) Eq. 4.8 & 4.97
  let uR = 1.85 * fadeOut;
  let uPhi = min(rho, 4.0) * fadeCorot;
  let gamma = sqrt(1.0 + uR * uR + uPhi * uPhi);
  let beta = (uR * n + uPhi * ePhi) / gamma;
  let beta2 = dot(beta, beta);
  let bk = dot(beta, k);
  let D = 1.0 / max(gamma * (1.0 - bk), 1e-4);
  let kPrime = normalize(k + ((gamma - 1.0) * bk / max(beta2, 1e-8) - gamma) * beta);
  var jPrime = 0.0; var far = 9.0; var wide = 0.1;
  if (r < 1.15) {
    let L = r / s2; let X = ca * n.x + sa * n.y; let Y = ca * n.y - sa * n.x; let ph = atan2(Y, lean.y * X - lean.x * n.z); let f = vec2f(cos(ph), sin(ph));
    let w = 0.035 + 0.03 * r; let d = (L - 1.0) * s2; let b = sn_fbm(vec3f(f * 7.0, 1.2 * r), 501u, 6u, 0.68);
    let bDip = sqrt(1.0 + 3.0 * mu * mu) / pow(max(r, 0.12), 1.5);
    let bDipHat = normalize(n * (3.0 * mu) - mHat);
    let sinChiDip = sqrt(max(1.0 - sn_sq(dot(kPrime, bDipHat)), 0.06));
    let sechSep = 1.0 / cosh(clamp(d / w, -12.0, 12.0));
    var uPair = 0.24 * sechSep * sechSep * exp(b - 0.35) / (r + 0.08);
    if (L < 1.0) { uPair += 0.028 * exp(1.0 * sn_fbm(vec3f(f * 9.0, L * 7.0), 503u, 5u, 0.7) - 0.35) / pow(r + 0.12, 1.4); }
    else { uPair += 0.10 * exp(-min(sn_sq((L - 1.0) / 1.6), 80.0) + 1.0 * b - 0.35) / pow(r + 0.06, 1.2); }
    jPrime += uPair * pow(min(bDip * sinChiDip, PW_COOLED), PW_SYNC_BEXP) * (1.0 - sn_smooth(0.95, 1.15, r));
    far = abs(d); wide = w;
  }
  if (r > 0.85) {
    let u = r - t + lag; let q = 0.035 * sn_noise(vec3f(n.xy * 6.0, u * 2.2 + 9.0), 511u) + 0.015 * sn_noise(vec3f(n.xy * 15.0, u * 6.0), 512u);
    let ds = (mu + q * sn_smooth(1.0, 1.8, r)) * r; let ws = 0.030 + 0.016 * r;
    let xi = clamp(ds / ws, -12.0, 12.0);
    let sech = 1.0 / cosh(xi); let sech2 = sech * sech; let thXi = tanh(xi);
    let rope = sn_fbm(vec3f(n.xy * 4.0, n.z * 11.0 + u * 6.0), 513u, 6u, 0.62);
    let knot = sn_ridge(vec3f(n.xy * 7.0, n.z * 7.0 + u * 5.0), 517u, 4u, 0.6, 0.9);
    let b0 = sinTh / max(r, 0.25);
    let uB = b0 * b0;
    let plasmoid = 0.35 * exp(0.95 * rope - 0.45) + 1.6 * knot * knot;
    let bEff = b0 * sqrt(thXi * thXi + 0.18 + 0.35 * plasmoid);
    let sinChi = sqrt(max(1.0 - sn_sq(dot(kPrime, ePhi)), 0.08));
    let heatFactor = pow(max(r, 0.5), 0.65 * (PW_SYNC_P - 1.0));
    let uSheet = 5.2 * uB * sech2 * plasmoid * heatFactor * sn_smooth(0.85, 1.1, r);
    let uHalo = 0.18 * uB * exp(-abs(ds) / (0.22 + 0.1 * r) + 0.75 * rope - 0.28) * heatFactor * sn_smooth(0.85, 1.2, r);
    jPrime += (uSheet + uHalo) * pow(bEff * sinChi, PW_SYNC_BEXP);
    far = min(far, max(abs(ds) - 1.5 * ws, 0.0) / (1.0 + r * 0.9)); wide = min(wide, ws);
  }
  let jObs = jPrime * pow(D, 2.0 + PW_SYNC_ALPHA);
  return vec3f(jObs, far, wide);
}
fn pw_look(d: vec3f, id: vec2u) -> vec3f {
  let e = ns_row(PW_ROWS); let g = ns_row(PW_ROWS + 1u); if (ns_row(0u).w < 0.0 || e.w <= 0.0) { return vec3f(0.0); }
  let w = ns_own(d); let away = length(e.xyz); let B = dot(e.xyz, w); let D = B * B - away * away + 196.0; if (D <= 0.0) { return vec3f(0.0); } let ball = g.w;
  var s = max(-B - sqrt(D), 0.05); var end = -B + sqrt(D); if (B * B - away * away + ball * ball > 0.0 && B < 0.0) { end = -B; } let t = ns_row(PW_ROWS + 2u).x + ns_row(4u).y * 6.2831853 * ns_rnd(id, 0u, 91u); s += 0.05 * ns_rnd(id, 0u, 92u); var sum = 0.0;
  for (var k = 0u; k < 500u && s < end; k++) {
    let p = e.xyz + w * s; let r = max(length(p), ball); let q = pw_gas(p, r, -w, t, s - away, g.xyz); let h = min(min(max(0.55 * q.y, 0.45 * q.z), 0.05 + 0.10 * r), 0.25 * r + 0.004);
    sum += h * q.x * (1.0 - sn_smooth(min(9.0, 0.55 * away), min(14.0, 0.85 * away), r)); s += ray_step(s, h, 0.0);
  }
  return vec3f(sum * e.w);
}
