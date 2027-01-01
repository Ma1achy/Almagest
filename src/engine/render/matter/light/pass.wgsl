struct Skin {
  n: vec3f, rough: f32,
  sent: vec3f, front: f32,
  mirror: vec3f, open: f32,
  warm: vec3f, clear: f32,
  through: vec3f,
  told: vec2f,
  told_front: vec3f,
  coat: f32, coat_rough: f32,
  coat_n: vec3f, wrap: f32,
  subsurface: vec3f, glint: f32,
  glint_n: vec3f, glint_rough: f32,
  eon: f32,
}

var<private> maker_through: vec3f;
var<private> maker_glow: vec3f;
var<private> maker_mirror: vec3f;
var<private> maker_told: vec4f;
var<private> maker_front: vec3f;
var<private> maker_way: vec3f;
var<private> maker_airless: bool;

struct SurfaceOptics {
  coat: f32,
  coatRough: f32,
  coatN: vec3f,
  wrap: f32,
  thinM: f32,
  glint: f32,
  glintRough: f32,
  glintN: vec3f,
  macroN: vec3f,
  enabled: f32,
  thinShare: f32,
}
var<private> surfaceOptics: SurfaceOptics;

// rows of OPTICS: written by tools/build/rows/write.mjs, do not edit
const WATER_INDEX = 1.33;
const WATER_FRONT = 0.020059317350387573;
const LEAST_ROUGH = 0.02;
// end of the rows of OPTICS

// source: Kubelka and Munk (1931) two-stream layer transmittance and reflectance
struct Layer { back: vec3f, through: vec3f }
fn thin_layer(s: SubstanceRow, thick: f32) -> Layer {
  if (s.metal > 0.5 || (s.scatter <= 0.0 && all(s.loss <= vec3f(0.0)))) { return Layer(s.sent, vec3f(0.0)); }
  if (s.scatter == 0.0) { return Layer(vec3f(0.0), exp(-s.loss * thick)); }
  let turned = max(vec3f(s.scatter), max(1e-3 * s.loss, vec3f(1e-6)));
  let a = s.loss + turned;
  let b = sqrt(s.loss * (s.loss + 2.0 * turned));
  let x = b * thick;
  let e = exp(-x);
  var lengthM: vec3f;
  for (var i = 0u; i < 3u; i++) {
    if (x[i] < 0.001) {
      lengthM[i] = 2.0 * thick * (1.0 - x[i] + (2.0 / 3.0) * x[i] * x[i]);
    } else {
      lengthM[i] = (1.0 - e[i] * e[i]) / b[i];
    }
  }
  let under = a * lengthM + 1.0 + e * e;
  return Layer(turned * lengthM / under, 2.0 * e / under);
}

// source: Kubelka and Munk (1931) diffusion depth 1 / sqrt(K * (K + 2 * S))
fn diffusion_depth_m(s: SubstanceRow) -> vec3f {
  if (s.metal > 0.5) { return vec3f(0.0); }
  let scatter = s.scatter;
  if (scatter <= 0.0) { return vec3f(0.0); }
  let r = clamp(s.sent, vec3f(1e-3), vec3f(0.995));
  var loss = s.loss;
  if (all(loss <= vec3f(0.0))) { loss = scatter * (1.0 - r) * (1.0 - r) / (2.0 * r); }
  let kappa = sqrt(max(loss * (loss + 2.0 * scatter), vec3f(1e-6)));
  return vec3f(1.0) / kappa;
}

// source: cloud/space-builders trace.rs (bsdf)
fn told_skin(m: Matter) -> Skin {
  let metal = maker_way.x;
  let sent = maker_told.xyz * (1.0 - metal);
  let front = (maker_front.x + maker_front.y + maker_front.z) / 3.0;
  return Skin(m.n, clamp(m.rough, LEAST_ROUGH, 1.0), sent * (1.0 - maker_way.y), front * (1.0 - metal), maker_told.xyz * metal, clamp(m.open, 0.0, 1.0),
    clamp(vec3f(1.0) - maker_told.xyz, vec3f(0.0), vec3f(1.0)),
    1.0 - metal, sent * maker_way.y, vec2f(1.0, maker_way.z), mix(maker_front, maker_told.xyz, metal),
    0.0, 0.0, m.n, 0.0, vec3f(0.0), 0.0, m.n, 0.0, 0.0);
}
fn told_grow(s: Skin, c: f32) -> vec3f { return s.told_front + (vec3f(1.0) - s.told_front) * (pow(max(1.0 - c, 0.0), 5.0) * (1.0 - s.rough * 0.7)); }
fn told_hidden(a2: f32, c: f32) -> f32 { return 2.0 * c / (c + sqrt(a2 + (1.0 - a2) * c * c)); }
fn told_sun(s: Skin, to: vec3f, width: f32, towardsViewer: vec3f) -> vec3f {
  let nl = dot(s.n, to);
  let nv = max(dot(s.n, towardsViewer), 0.01);
  let kd = s.clear * (vec3f(1.0) - told_grow(s, nv));
  if (nl <= 0.0) { return s.through * kd * -nl / 3.14159265; }
  let a = min(max(s.rough * s.rough, 0.0012) + 0.5 * width, 1.0);
  let a2 = a * a;
  var o = s.sent * kd * nl / 3.14159265;
  if (s.told.y > 0.5) {
    let al = acos(clamp(dot(towardsViewer, to), -1.0, 1.0));
    o = s.sent * ((0.5 * nl + nl / (nl + nv) * 1.1) / 3.14159265 * (0.75 + 0.75 * exp(-al / 0.35)));
  }
  let hv = normalize(to + towardsViewer);
  let nh = max(dot(s.n, hv), 0.0);
  let q = nh * nh * (a2 - 1.0) + 1.0;
  if (max(s.told_front.x, max(s.told_front.y, s.told_front.z)) > 0.0) {
    o += told_grow(s, max(dot(hv, to), 0.0)) * (a2 / max(3.14159265 * q * q, 1e-30) * told_hidden(a2, nl) * told_hidden(a2, nv) / (4.0 * nv));
  }
  return o;
}

// source: Chiang et al. (2016), pbrt HairBxDF absorption from diffuse reflectance
fn fibreAbsorption(c: vec3f, b: f32) -> vec3f {
  let q = 5.969 - 0.215 * b + 2.532 * b * b - 10.73 * b * b * b + 5.574 * b * b * b * b + 0.245 * b * b * b * b * b;
  let soak = log(max(c, vec3f(1e-6))) / q;
  return soak * soak;
}

fn tissue_strand(s: Skin, to: vec3f, towardsViewer: vec3f) -> vec3f {
  var strand: TissueLight;
  strand.strand = tissue.strand;
  strand.spread = vec4f(s.rough, s.rough, 0.0, 0.0);
  strand.takes = fibreAbsorption(s.sent, s.rough);
  let across = cross(strand.strand, towardsViewer);
  strand.film.z = dot(s.n, across) / max(length(across), 1e-6);
  return fur_light(strand, to, towardsViewer);
}

// source: makers/life/fauna/cast/rust/posed-animals/light/hair.rs (Marschner, d'Eon, Chiang, Yan)
fn fur_log_i0(x: f32) -> f32 {
  if (x > 12.0) { return x + 0.5 * (-1.837877 + log(1.0 / x) + 1.0 / (8.0 * x)); }
  let q = x * x;
  var v = 1.0;
  var t = 1.0;
  for (var i = 1; i < 10; i++) { t *= q / (4.0 * f32(i * i)); v += t; }
  return log(v);
}
fn fur_along(ci: f32, co: f32, si: f32, so: f32, v: f32) -> f32 {
  let a = ci * co / v;
  let b = si * so / v;
  if (v <= 0.1) { return exp(fur_log_i0(a) - b - 1.0 / v + 0.6931 + log(1.0 / (2.0 * v))); }
  return exp(fur_log_i0(a) - b) / (sinh(1.0 / v) * 2.0 * v);
}
fn fur_logistic(x: f32, s: f32) -> f32 { return 1.0 / (1.0 + exp(-x / s)); }
fn fur_round(phi: f32, p: f32, s: f32, go: f32, gt: f32) -> f32 {
  var d = phi - (2.0 * p * gt - 2.0 * go + p * 3.14159265);
  d -= 6.2831853 * floor((d + 3.14159265) / 6.2831853);
  let e = exp(-abs(d) / s);
  return e / (s * (1.0 + e) * (1.0 + e)) / (fur_logistic(3.14159265, s) - fur_logistic(-3.14159265, s));
}
fn fur_front(c: f32) -> f32 {
  let s2 = (1.0 - c * c) / 2.4025;
  let t = sqrt(max(1.0 - s2, 0.0));
  let a = (c - 1.55 * t) / (c + 1.55 * t);
  let b = (1.55 * c - t) / (1.55 * c + t);
  return 0.5 * (a * a + b * b);
}
fn fur_light(fibre: TissueLight, to: vec3f, towardsViewer: vec3f) -> vec3f {
  let x = fibre.strand;
  let y0 = towardsViewer - x * dot(towardsViewer, x);
  let y = y0 / max(length(y0), 1e-4);
  let z = cross(x, y);
  let i = vec3f(dot(to, x), dot(to, y), dot(to, z));
  let bm = fibre.spread.x;
  let bn = fibre.spread.y;
  let wet = fibre.film.y;
  let so = clamp(dot(towardsViewer, x), -0.999, 0.999);
  let co = sqrt(1.0 - so * so);
  let go = asin(clamp(fibre.film.z, -0.999, 0.999));
  let st = so / 1.55;
  let ct = sqrt(1.0 - st * st);
  let bent = sqrt(2.4025 - so * so) / co;
  let sg = clamp(fibre.film.z / bent, -1.0, 1.0);
  let gt = asin(sg);
  let f0 = fur_front(co * cos(go));
  let f = f0 + (1.0 - f0) * 0.12 * wet;
  let k = min(fibre.spread.z, 0.95);
  let lm = select(0.0, 2.0 * sqrt(max(k * k - sg * sg, 0.0)) / ct, abs(sg) < k);
  let lc = max(2.0 * cos(gt) / ct - lm, 0.0);
  let t = exp(-fibre.takes * lc);
  let u = exp(-fibre.spread.w * lm);
  let a1 = t * ((1.0 - f) * (1.0 - f) * u);
  let a2 = a1 * t * (f * u) / (1.0 - t * f * u);
  let inside = exp(-fibre.takes * (1.35 * max(1.0 - k, 0.05) * 2.0 / ct + 0.35)) * ((1.0 - f) * (1.0 - u));
  let b = bm * (1.0 - 0.45 * wet);
  let w0 = 0.726 * b + 0.812 * b * b + 3.7 * pow(b, 20.0);
  let v0 = w0 * w0;
  let s = max(0.626657 * (0.265 * bn + 1.194 * bn * bn + 5.372 * pow(bn, 22.0)), 0.02);
  let si = clamp(i.x, -0.999, 0.999);
  let ci = sqrt(1.0 - si * si);
  let phi = atan2(i.z, i.y);
  let tilt = fibre.film.x;
  let lean = vec3f(-2.0, 1.0, 4.0) * tilt;
  let cs = cos(lean);
  let sn = sin(lean);
  let so3 = so * cs - co * sn;
  let co3 = abs(co * cs + so * sn);
  var r = vec3f(f) * (fur_along(ci, co3.x, si, so3.x, v0) * fur_round(phi, 0.0, s, go, gt));
  r += a1 * (fur_along(ci, co3.y, si, so3.y, 0.25 * v0) * fur_round(phi, 1.0, s, go, gt));
  r += a2 * (fur_along(ci, co3.z, si, so3.z, 4.0 * v0) * fur_round(phi, 2.0, s, go, gt));
  return r + inside * (fur_along(ci, co, si, so, 0.55) * (1.0 - 0.35 * cos(phi)) / 6.2831853);
}

fn matter_skin(m: Matter) -> Skin {
  if (maker_told.w > 0.5) { return told_skin(m); }
  return surface_skin(m);
}

fn surface_skin(m: Matter) -> Skin {
  var sent = vec3f(0.0);
  var mirror = vec3f(0.0);
  var warm = vec3f(0.0);
  var front = 0.0;
  var metal = 0.0;
  var through = vec3f(0.0);
  var depthM = vec3f(0.0);
  var scatterRatio = 0.0;
  for (var i = 0u; i < 4u; i++) {
    if (m.sub[i] == NO_ROW || m.share[i] <= 0.0) { continue; }
    let s = substance_row(m.sub[i]);
    let w = m.share[i];
    sent += w * s.sent;
    warm += w * s.warm;
    // #place slab-begin
    if (m.thick_m > 0.0) {
      let l = thin_layer(s, m.thick_m);
      sent += w * (l.back - s.sent);
      through += w * l.through;
      warm += w * (s.sent - l.back - l.through);
    }
    // #place slab-end
    mirror += w * s.mirror;
    metal += w * s.metal;
    front += w * (1.0 - s.metal) * s.front;
    depthM += w * diffusion_depth_m(s);
    scatterRatio += w * s.wetScatterRatio;
  }
  if (m.film != NO_ROW && m.film_um > 0.0) {
    let f = substance_row(m.film);
    let past = exp(-2e-6 * m.film_um * (f.loss + f.scatter));
    let bare = (past.x + past.y + past.z) / 3.0;
    sent = mix(f.sent, sent, past);
    mirror *= past;
    through *= past;
    warm = mix(f.warm, warm, past);
    metal *= bare;
    front = mix(f.front, front, bare);
    depthM = mix(diffusion_depth_m(f), depthM, past);
    scatterRatio = mix(f.wetScatterRatio, scatterRatio, bare);
  }
  // #place leaf-begin
  // source: MatterTable.words compact, the table of a ground holds its own stuffs alone, and not the three colours of a screen
  if (leaf_is_marked(leaf_marks)) {
    let unmarked = sent + through;
    let rgb = rgb_columns();
    sent = leaf_sent(sent, leaf_marks, rgb);
    through = leaf_through(through, leaf_marks, rgb);
    warm = max(warm + unmarked - sent - through, vec3f(0.0));
  }
  // #place leaf-end
  // #place maker-begin
  through += maker_through;
  if (any(maker_mirror > vec3f(0.0))) { mirror = maker_mirror; metal = 1.0; front = 0.0; }
  warm = max(warm - maker_through, vec3f(0.0));
  // #place maker-end
  let clear = 1.0 - metal;
  let wet = clamp(m.wet, 0.0, 1.0);
  // #place plain-begin
  let under = sent / (WATER_INDEX * WATER_INDEX * (1.0 - sent) + sent);
  if (surfaceOptics.enabled <= 0.5) {
    let seen = mix(sent, under, wet) * max(m.shade, 0.0);
    warm += sent - seen;
    front = mix(front, clear * WATER_FRONT, wet);
    return Skin(m.n, clamp(m.rough * (1.0 - 0.7 * wet), LEAST_ROUGH, 1.0), clamp(seen, vec3f(0.0), vec3f(1.0)), front,
      clamp(mirror, vec3f(0.0), vec3f(metal)), clamp(m.open, 0.0, 1.0), clamp(warm, vec3f(0.0), vec3f(1.0)), clear, clamp(through, vec3f(0.0), max(vec3f(1.0)
        - seen, vec3f(0.0))), vec2f(0.0), vec3f(0.0), 0.0, 0.0, m.n, 0.0, vec3f(0.0), 0.0, m.n, 0.0, 0.0);
  }
  // #place plain-end
  // source: Fresnel at normal incidence, expressed in terms of the dry and water reflection amplitudes
  let dry = sqrt(clamp(front / max(clear, 1e-6), 0.0, 1.0));
  let boundary = (dry - sqrt(WATER_FRONT)) / (1.0 - dry * sqrt(WATER_FRONT));
  let coat = clamp(surfaceOptics.coat, 0.0, 1.0);
  let coatRough = clamp(surfaceOptics.coatRough, LEAST_ROUGH, 1.0);
  front = mix(front, clear * boundary * boundary, coat);
  // source: Twomey et al. (1986) reduced grain contrast in water. Kubelka-Munk K/S with scattering proportional to interface reflectance.
  var bed = sent;
  if (wet > 0.0 && scatterRatio != 1.0) {
    let lossRatio = (1.0 - sent) * (1.0 - sent) / max(vec3f(1e-6), 2.0 * sent * scatterRatio);
    bed = select(vec3f(0.0), 1.0 / (1.0 + lossRatio + sqrt(lossRatio * (2.0 + lossRatio))), sent > vec3f(0.0));
  }
  // source: Lekner & Dorf (1988), diffuse internal returns under water. Coat Fresnel is applied by the lighting pass.
  let escape = (1.0 - 0.066) / (WATER_INDEX * WATER_INDEX);
  let wetFilm = escape * bed / (1.0 - (1.0 - escape) * bed);
  var seen = clamp(mix(sent, wetFilm, wet) * max(m.shade, 0.0), vec3f(0.0), vec3f(1.0));
  var coatN = vec3f(m.n);
  if (dot(surfaceOptics.coatN, surfaceOptics.coatN) > 0.5) { coatN = normalize(surfaceOptics.coatN); }
  // source: exponential decay over the grain chord in units of the spectral diffusion depth
  let diffuses = any(depthM > vec3f(0.0));
  let wrap = select(0.0, surfaceOptics.wrap, diffuses);
  var transmitted = vec3f(0.0);
  // #place chord-begin
  if (surfaceOptics.thinM > 0.0) {
    transmitted = surfaceOptics.thinShare * select(vec3f(0.0), seen * exp(-surfaceOptics.thinM / max(depthM, vec3f(1e-12))), diffuses);
  }
  // #place chord-end
  // source: OURS, only the pieces of a bed are thin, and behind a piece lies the bed, which sends back what comes through as the piece would were it thick
  let clampedSeen = seen;
  through += transmitted;
  warm += sent - seen;
  let subsurface = select(vec3f(0.0), clampedSeen, diffuses);
  let baseRough = clamp(m.rough, LEAST_ROUGH, 1.0);
  let glint = clamp(surfaceOptics.glint, 0.0, 1.0);
  let glintRough = clamp(surfaceOptics.glintRough, LEAST_ROUGH, 0.4);
  var glintN = vec3f(m.n);
  // #place glint-normal-begin
  if (dot(surfaceOptics.glintN, surfaceOptics.glintN) > 0.5) { glintN = normalize(surfaceOptics.glintN); }
  // #place glint-normal-end
  return Skin(m.n, baseRough, clampedSeen, front,
    clamp(mirror, vec3f(0.0), vec3f(metal)), clamp(m.open, 0.0, 1.0), clamp(warm, vec3f(0.0), vec3f(1.0)), clear, clamp(through, vec3f(0.0), max(vec3f(1.0)
      - clampedSeen, vec3f(0.0))), vec2f(0.0), vec3f(0.0), coat, coatRough, coatN, wrap, subsurface, glint, glintN, glintRough, 1.0);
}

fn mirror_grow(cosine: f32) -> f32 { let q = 1.0 - clamp(cosine, 0.0, 1.0); let q2 = q * q; return q2 * q2 * q; }
fn mirror_glass(s: Skin, cosine: f32) -> f32 { return s.front + (s.clear - s.front) * mirror_grow(cosine); }
fn mirror_metal(s: Skin, cosine: f32) -> vec3f { return s.mirror + (1.0 - s.clear - s.mirror) * mirror_grow(cosine); }
fn past_front(s: Skin, cosine: f32) -> f32 { return 1.0 - mirror_glass(s, cosine) / max(s.clear, 1e-3); }

fn ggx_lobe(normal: vec3f, rough: f32, to: vec3f, width: f32, towardsViewer: vec3f, l: f32, v: f32) -> f32 {
  // source: Trowbridge-Reitz slope density integrated over a uniform disc in half-vector slope space.
  // source: integral of a²/(π(a²+|x|²)²) over a translated disc by the divergence theorem, scaled by cos⁴(theta_h).
  let a2 = rough * rough;
  let nh = clamp(dot(normal, normalize(to + towardsViewer)), 0.0, 1.0);
  let radius = nh * tan(0.5 * width);
  let d = nh * nh * (a2 - 1.0) + 1.0 - radius * radius;
  let q = sqrt(d * d + 4.0 * a2 * nh * nh * radius * radius);
  return (2.0 * a2) / (3.14159265 * q * (q + d)) * 0.5 / (l * sqrt(v * v * (1.0 - a2) + a2) + v * sqrt(l * l * (1.0 - a2) + a2)) * l;
}

fn glint(s: Skin, to: vec3f, width: f32, towardsViewer: vec3f, l: f32, v: f32) -> f32 {
  return ggx_lobe(s.n, s.rough, to, width, towardsViewer, l, v);
}

// source: Portsmouth, Kutz and Hill (JCGT 2025) EON matte reflectance
const EON_C1 = 0.287793427;
const EON_C2 = 0.072488212;
fn eon_e(mu: f32, r: f32) -> f32 {
  let m = 1.0 - clamp(mu, 0.0, 1.0);
  return (1.0 + r * m * (0.0571085289 + m * (0.491881867 + m * (-0.332181442 + m * 0.0714429953)))) / (1.0 + EON_C1 * r);
}
fn eon_matte(rho: vec3f, r: f32, mi: f32, mo: f32, li: f32) -> vec3f {
  let s = li - mi * mo;
  let st = select(s, s / max(max(mi, mo), 1e-6), s > 0.0);
  let a = 1.0 / (1.0 + EON_C1 * r);
  let avg = a * (1.0 + EON_C2 * r);
  let again = rho * rho * avg / max(vec3f(1e-6), vec3f(1.0) - rho * (1.0 - avg));
  let scale = max(1e-7, 1.0 - eon_e(mo, r)) * max(1e-7, 1.0 - eon_e(mi, r)) / max(1e-7, 1.0 - avg);
  return (rho * (a * (1.0 + r * st)) + again * scale) / 3.14159265;
}
fn eon_matte_all(rho: vec3f, r: f32, mo: f32) -> vec3f {
  let a = 1.0 / (1.0 + EON_C1 * r);
  let avg = a * (1.0 + EON_C2 * r);
  let e = eon_e(mo, r);
  return rho * e + rho * rho * avg / max(vec3f(1e-6), vec3f(1.0) - rho * (1.0 - avg)) * (1.0 - e);
}
// source: Kulla and Conty (2017) & Heitz (2018) height-correlated Smith GGX directional albedo table from rock-look/law.ts
const GLOSS_AB = array<u32, 576>(
  0xb2d53873u,0xaa15418bu,0x94e56360u,0x78db837au,0x5f969f10u,0x49b6b5a6u,0x37bec7dcu,0x2960d65au,0x1e18e1b4u,0x1567ea72u,0x0ed6f10bu,0x09fcf5ecu,0x067ef96eu,0x040efbe3u,0x0269fd8bu,0x0159fe9du,0x00b3ff45u,0x0054ffa6u,0x0022ffd9u,0x000cfff0u,0x0003fffau,0x0000fffdu,0x0000fffeu,0x0000ffffu,0xb2d53873u,0xaa15418bu,0x94e56360u,0x78db837au,0x5f969f10u,0x49b6b5a6u,0x37bec7dcu,0x2960d65au,0x1e18e1b4u,0x1567ea72u,0x0ed6f10bu,0x09fcf5ecu,0x067ef96eu,0x040efbe3u,0x0269fd8bu,0x0159fe9du,0x00b3ff45u,0x0054ffa6u,0x0022ffd9u,0x000cfff0u,0x0003fffau,0x0000fffdu,0x0000fffeu,0x0000ffffu,0xb2d53873u,0xaa15418bu,0x94e56360u,0x78db837au,0x5f969f10u,0x49b6b5a6u,0x37bec7dcu,0x2960d65au,0x1e18e1b4u,0x1567ea72u,0x0ed6f10bu,0x09fcf5ecu,0x067ef96eu,0x040efbe3u,0x0269fd8bu,0x0159fe9du,0x00b3ff45u,0x0054ffa6u,0x0022ffd9u,0x000cfff0u,0x0003fffau,0x0000fffdu,0x0000fffeu,0x0000ffffu,0xb2d53873u,0xaa15418bu,0x94e56360u,0x78db837au,0x5f969f10u,0x49b6b5a6u,0x37bec7dcu,0x2960d65au,0x1e18e1b4u,0x1567ea72u,0x0ed6f10bu,0x09fcf5ecu,0x067ef96eu,0x040efbe3u,0x0269fd8bu,0x0159fe9du,0x00b3ff45u,0x0054ffa6u,0x0022ffd9u,0x000cfff0u,0x0003fffau,0x0000fffdu,0x0000fffeu,0x0000ffffu,
  0xa3bc4d05u,0x97a34dcbu,0x88aa6868u,0x725185c7u,0x5b9a9fd8u,0x4772b5b1u,0x36c7c7d9u,0x28fbd63fu,0x1df9e182u,0x156bea35u,0x0eebf0ccu,0x0a17f5b0u,0x0699f93bu,0x0425fbb8u,0x027bfd69u,0x0166fe83u,0x00bcff32u,0x0059ff98u,0x0025ffcfu,0x000dffeau,0x0003fff6u,0x0001fffbu,0x0000fffdu,0x0000ffffu,0x8e636727u,0x8221628eu,0x75bc72b1u,0x65cf8a64u,0x53eaa194u,0x42fcb60bu,0x33fac727u,0x2742d4e7u,0x1d27e026u,0x153ae92bu,0x0f03efffu,0x0a4af507u,0x06d1f8aeu,0x0458fb45u,0x02a5fd0eu,0x0187fe3du,0x00d2fefeu,0x0068ff73u,0x002effb5u,0x0012ffd9u,0x0005ffebu,0x0001fff4u,0x0000fff9u,0x0000fffdu,0x7a1e7e88u,0x6f5c7891u,0x63c18088u,0x577d9164u,0x4a0ea478u,0x3c6db674u,0x2fddc636u,0x24f0d374u,0x1be0de63u,0x1473e6f9u,0x0e95ed91u,0x0a28f2c1u,0x06dff6bbu,0x048bf9f0u,0x02ddfc1fu,0x01b7fd91u,0x00f7fe81u,0x0082ff18u,0x003fff74u,0x001bffabu,0x000affccu,0x0003ffdfu,0x0001ffecu,0x0000fff6u,0x67a792ccu,0x5e7c8cefu,0x53fc8fc3u,0x49c99a7au,0x3f42a8a7u,0x34c8b77bu,0x2abac549u,0x21a5d165u,0x19d6dba6u,0x1356e40du,0x0e18eaccu,0x09f6effau,0x06daf411u,0x048cf71bu,0x02e6f94bu,0x01c2fad6u,0x010afc39u,0x0098fd64u,0x0053fe50u,0x002afee5u,0x0014ff43u,0x0008ff7fu,0x0003ffa8u,0x0001ffc5u,
  0x5778a403u,0x4fa89e60u,0x46769de3u,0x3da3a38bu,0x3512ace5u,0x2cb5b7d0u,0x24cfc2e7u,0x1d93cd4du,0x1725d67cu,0x11aade58u,0x0d1fe4dau,0x097dea25u,0x06aeee6du,0x048df1c7u,0x02fbf448u,0x01def61du,0x011cf76du,0x009ef85bu,0x0052f901u,0x0027f976u,0x0010f9ccu,0x0007fa31u,0x0003fab6u,0x0002fba9u,0x499eb26bu,0x42e4acb6u,0x3acda9b2u,0x3338ac4au,0x2c23b21cu,0x257bb9c0u,0x1f2ec211u,0x195fca4fu,0x1438d214u,0x0fbfd914u,0x0bf2df1bu,0x08d8e443u,0x065ae876u,0x046aebd5u,0x02faee97u,0x01eff0ceu,0x0136f29fu,0x00b8f3ffu,0x0066f505u,0x0034f5c7u,0x0018f657u,0x000af6c4u,0x0003f717u,0x0000f758u,0x3df1be54u,0x37fdb829u,0x3107b4f3u,0x2a9cb589u,0x24a7b88fu,0x1f3ebd5au,0x1a2fc319u,0x158dc93cu,0x1162cf51u,0x0dbad50eu,0x0a99da4bu,0x07ffdef6u,0x05dfe2f9u,0x0432e670u,0x02eae967u,0x01f4ebd4u,0x0140edc8u,0x00c3ef56u,0x0071f0b2u,0x003ff1e8u,0x0021f304u,0x000ff3eeu,0x0006f4adu,0x0002f549u,0x3435c812u,0x2efbc13bu,0x28e2bde3u,0x2361bcb5u,0x1e6abd72u,0x19e7bfa9u,0x15c8c2e2u,0x1207c6b1u,0x0eadcad7u,0x0bbccf1eu,0x0930d33cu,0x0709d70bu,0x0545da8au,0x03d7dda5u,0x02b7e060u,0x01dce2cbu,0x013ae4ddu,0x00c8e6b8u,0x0079e849u,0x0044e99au,0x0023eab4u,0x0010eba1u,0x0006ec67u,0x0001ed0du,
  0x2c25cff5u,0x279cc8e8u,0x2226c47fu,0x1d68c1b1u,0x193cc0d8u,0x156bc17bu,0x1208c31au,0x0ef7c552u,0x0c3fc7f4u,0x09e1caddu,0x07d5cddau,0x0618d0ceu,0x04a4d3a2u,0x0373d647u,0x027ed8b4u,0x01c2daf7u,0x0132dd00u,0x00c7ded0u,0x007ce069u,0x0048e1d5u,0x0027e328u,0x0013e473u,0x0008e5a2u,0x0002e6b6u,0x2581d647u,0x2183cebeu,0x1c96c907u,0x1881c562u,0x14fac37eu,0x11bfc275u,0x0ee6c238u,0x0c6ac2f6u,0x0a31c42eu,0x0842c5b9u,0x069bc78du,0x0531c97fu,0x0400cb7au,0x0304cd6eu,0x0239cf5fu,0x0198d13au,0x011bd2ffu,0x00bdd4a8u,0x0079d634u,0x004ad7b5u,0x002ad91au,0x0015da65u,0x0009db98u,0x0002dcb7u,0x200bdb49u,0x1c7ad302u,0x17f5cbffu,0x1489c7afu,0x1176c455u,0x0eb1c240u,0x0c5bc10du,0x0a4ac069u,0x0875c031u,0x06e1c083u,0x0589c13cu,0x0462c229u,0x0369c33au,0x029ac460u,0x01f1c59bu,0x016ac6e0u,0x0100c82eu,0x00afc978u,0x0073cac4u,0x0047cc09u,0x0029cd44u,0x0015ce74u,0x0009cf9au,0x0003d0b8u,0x1b90df35u,0x1855d5f6u,0x1435cdf4u,0x1141c859u,0x0e92c442u,0x0c41c0fdu,0x0a45bec3u,0x0887bd05u,0x0702bbc7u,0x05babb0bu,0x049fbab3u,0x03abba9du,0x02e0bac5u,0x0238bb24u,0x01adbb9fu,0x013dbc3au,0x00e4bcefu,0x009ebdb1u,0x006abe7du,0x0043bf52u,0x0028c03bu,0x0015c12eu,0x000ac226u,0x0003c32au,
  0x17e2e239u,0x14e9d7cfu,0x1146cebbu,0x0e87c81fu,0x0c3bc2e9u,0x0a3cbed7u,0x088cbb81u,0x0715b8eau,0x05d3b6bbu,0x04c1b503u,0x03d7b3c0u,0x0310b2d1u,0x026bb21fu,0x01dfb197u,0x016db144u,0x0111b129u,0x00c7b136u,0x008cb15eu,0x005fb19eu,0x003db1efu,0x0025b25cu,0x0014b2dfu,0x000ab37cu,0x0003b449u,0x14dbe47fu,0x1216d8bbu,0x0edbce6bu,0x0c48c6c3u,0x0a58c0bcu,0x0890bbb7u,0x0726b77au,0x05e5b405u,0x04d9b101u,0x03f3ae79u,0x0330ac5fu,0x028eaa9bu,0x0204a912u,0x0192a7d1u,0x0135a6d0u,0x00e8a601u,0x00aaa55bu,0x007aa4ebu,0x0054a497u,0x0038a45bu,0x0022a43du,0x0013a433u,0x0009a44fu,0x0003a469u,0x125de626u,0x0fbdd8fcu,0x0cd8cd90u,0x0a69c4bdu,0x08c7bdc4u,0x0739b7bdu,0x05feb2cau,0x04eeae72u,0x040aaab5u,0x034ba76bu,0x02a6a48cu,0x0222a213u,0x01ad9fceu,0x01519de6u,0x01049c33u,0x00c39aaau,0x00929971u,0x00699854u,0x00499750u,0x00319685u,0x001f95dfu,0x00129549u,0x000994ceu,0x0003947au,0x104ce74au,0x0dc9d8dbu,0x0b2bcbf9u,0x08e6c1e9u,0x0774b9fcu,0x0624b33cu,0x0504ad61u,0x0425a85bu,0x035da3deu,0x02bf9fecu,0x02359c61u,0x01c5993du,0x01679658u,0x011993d3u,0x00da9189u,0x00a48f5eu,0x007b8d80u,0x00598bd2u,0x003f8a46u,0x002b88f1u,0x001b87aeu,0x0010868fu,0x0008858fu,0x000384beu,
  0x0e95e802u,0x0c2ad846u,0x09c4c9d0u,0x07bdbec6u,0x065bb5c6u,0x0538ae24u,0x0440a789u,0x0379a1c3u,0x02d69cb0u,0x0249980au,0x01d993f4u,0x0178902bu,0x012c8ccfu,0x00ea89a7u,0x00b686dbu,0x008a8436u,0x006881d7u,0x004b7f98u,0x00367d94u,0x00257bafu,0x001879fbu,0x000e785eu,0x000776e8u,0x00037583u,0x0d27e882u,0x0acdd739u,0x0893c755u,0x06c2bb07u,0x0571b117u,0x0475a8a3u,0x03a0a14eu,0x02ec9adau,0x02649528u,0x01ea8ff6u,0x018b8b53u,0x013b870cu,0x00f9832eu,0x00c47f9au,0x00977c4cu,0x00747948u,0x0057766fu,0x004073cfu,0x002e715cu,0x001f6f15u,0x00156cf3u,0x000c6af3u,0x00076914u,0x00036765u,0x0bf9e8eeu,0x09a5d5c6u,0x078fc45au,0x05ecb709u,0x04acac15u,0x03d1a2dcu,0x031a9ad7u,0x027c93beu,0x02028d6eu,0x019d87c3u,0x014982a2u,0x01077df3u,0x00d079a9u,0x00a375b3u,0x007e720du,0x00616ea6u,0x00486b7eu,0x0036688fu,0x002665c7u,0x001b632eu,0x001260c6u,0x000b5e7au,0x00065c58u,0x00025a43u,0x0afde923u,0x08b5d418u,0x06b6c140u,0x0539b2b8u,0x0411a6d4u,0x03479cd6u,0x02a69425u,0x021e8c7fu,0x01b085aeu,0x015b7f8fu,0x01177a06u,0x00db74f3u,0x00af705cu,0x00876c11u,0x006a6826u,0x0051647eu,0x003c6110u,0x002d5dedu,0x00215af2u,0x00175824u,0x000f5585u,0x0009530fu,0x000550bcu,0x00024e93u
);
const GLOSS_AVG = array<u32, 24>(0x0b2af4a2u,0x0b2af4a2u,0x0b2af4a2u,0x0b2af4a2u,0x0afcf49cu,0x0a76f466u,0x09b8f3d9u,0x08ccf290u,0x07c9edfdu,0x06d2ea1fu,0x05ebe6dcu,0x0511dfbcu,0x0451d9a0u,0x03a7d183u,0x0314c85bu,0x0297be6eu,0x022db3d0u,0x01d5a8d2u,0x018b9d88u,0x014d9231u,0x011886fcu,0x00ed7c16u,0x00c9719fu,0x00ab67b3u);
const GLOSS_MEAN = array<f32, 24>(0.998928,0.998928,0.998928,0.998928,0.997755,0.994983,0.990204,0.982032,0.960527,0.941822,0.925622,0.894500,0.867746,0.833431,0.795492,0.754851,0.711823,0.667582,0.622423,0.577271,0.532824,0.489690,0.448358,0.409252);
fn gloss_ab(word: u32) -> vec2f { return vec2f(f32(word & 0xffffu), f32(word >> 16u)) / 65535.0; }
// source: OURS, some compilers copy the whole table for each place that reads it, so the looks of light and eye are found in one
fn gloss_looks(mu: vec2f, count: u32, a: f32) -> array<vec3f, 2> {
  let u = sqrt(clamp(a, 0.0, 1.0)) * 23.0; let i = min(u32(u), 22u); let s = u - f32(i);
  let mean = mix(GLOSS_MEAN[i], GLOSS_MEAN[i + 1u], s);
  var before: vec2f;
  var row: vec2f;
  var looks: array<vec2f, 2>;
  for (var n = 0u; n < count; n++) {
    let k = n >> 2u; let v = clamp(mu[k], 0.0, 1.0) * 23.0; let j = min(u32(v), 22u);
    let here = gloss_ab(GLOSS_AB[i * 24u + j + (n & 1u) + 24u * ((n >> 1u) & 1u)]);
    let across = mix(before, here, v - f32(j));
    if ((n & 3u) == 1u) { row = across; }
    if ((n & 3u) == 3u) { looks[k] = mix(row, across, s); }
    before = here;
  }
  return array<vec3f, 2>(vec3f(looks[0], mean), vec3f(looks[1], mean));
}
fn gloss_look(mu: f32, a: f32) -> vec3f { return gloss_looks(vec2f(mu), 4u, a)[0]; }
fn gloss_again(f0: vec3f, mean: f32) -> vec3f { let f = f0 + (vec3f(1.0) - f0) / 21.0; return f * f * mean / max(vec3f(1e-6), vec3f(1.0) - f * (1.0 - mean)); }
fn gloss_seen(f0: vec3f, g: vec3f) -> vec3f { return f0 * g.x + vec3f(g.y) + (1.0 - g.x - g.y) * gloss_again(f0, g.z); }
fn gloss_e(f0: vec3f, a: f32, mu: f32) -> vec3f { return gloss_seen(f0, gloss_look(mu, a)); }
fn gloss_hemisphere(f0: vec3f, a: f32) -> vec3f {
  let u = sqrt(clamp(a, 0.0, 1.0)) * 23.0; let i = min(u32(u), 22u); let s = u - f32(i);
  let ab = mix(gloss_ab(GLOSS_AVG[i]), gloss_ab(GLOSS_AVG[i + 1u]), s);
  return f0 * ab.x + vec3f(ab.y) + (1.0 - ab.x - ab.y) * gloss_again(f0, mix(GLOSS_MEAN[i], GLOSS_MEAN[i + 1u], s));
}
// source: Kelemen and Szirmay-Kalos (2001) diffuse-gloss energy coupling and Kulla and Conty (2017) multi-scatter lobe
fn gloss_pass(f0: vec3f, a: f32, gi: vec3f, go: vec3f) -> vec3f { return (vec3f(1.0) - gloss_seen(f0, gi)) * (vec3f(1.0) - gloss_seen(f0, go)) / max(vec3f(1e-4), vec3f(1.0) - gloss_hemisphere(f0, a)); }
fn gloss_multi(f0: vec3f, gi: vec3f, go: vec3f) -> vec3f {
  return (1.0 - gi.x - gi.y) * (1.0 - go.x - go.y) / (3.14159265 * max(1e-4, 1.0 - go.z)) * gloss_again(f0, go.z);
}
// source: area-weighted separation of metal and dielectric microfacet components for partially coated surfaces
struct SkyParts { diffuse: vec3f, reflected: vec3f }
fn skyParts(s: Skin, mu: f32) -> SkyParts {
  if (s.told.x > 0.5) { let mirror = told_grow(s, mu); return SkyParts(s.sent * s.clear * (vec3f(1.0) - mirror), mirror); }
  let a = max(LEAST_ROUGH, s.rough);
  let metal = 1.0 - s.clear;
  let look = gloss_look(mu, a);
  var parts: SkyParts;
  if (s.clear > 1e-4) {
    let ge = gloss_seen(vec3f(s.front / s.clear), look);
    var sent = s.sent;
    if (s.eon > 0.5) { sent = s.clear * eon_matte_all(s.sent / s.clear, s.rough, mu); }
    parts.diffuse = sent * (vec3f(1.0) - ge);
    parts.reflected = s.clear * ge;
  }
  if (metal > 1e-4) { parts.reflected += metal * gloss_seen(s.mirror / metal, look); }
  return parts;
}

fn surface_sun(s: Skin, to: vec3f, width: f32, towardsViewer: vec3f) -> vec3f {
  let l = dot(s.n, to);
  let v = max(dot(s.n, towardsViewer), 1e-3);
  var coatPass = 1.0;
  var extraSpec = vec3f(0.0);
  let h = normalize(to + towardsViewer);
  let hv = dot(h, towardsViewer);
  if (s.coat > 0.0) {
    let lc = dot(s.coat_n, to);
    let vc = max(dot(s.coat_n, towardsViewer), 1e-3);
    let fl = s.coat * (WATER_FRONT + (1.0 - WATER_FRONT) * mirror_grow(max(lc, 0.0)));
    let fv = s.coat * (WATER_FRONT + (1.0 - WATER_FRONT) * mirror_grow(vc));
    coatPass = (1.0 - fl) * (1.0 - fv);
    if (lc > 0.0) {
      let fh = WATER_FRONT + (1.0 - WATER_FRONT) * mirror_grow(hv);
      extraSpec += vec3f(s.coat * fh * ggx_lobe(s.coat_n, s.coat_rough, to, width, towardsViewer, lc, vc));
    }
  }
  // #place glints-begin
  if (s.glint > 0.0) {
    let lg = dot(s.glint_n, to);
    let vg = max(dot(s.glint_n, towardsViewer), 1e-3);
    if (lg > 0.0) {
      let fg = mirror_metal(s, hv) + mirror_glass(s, hv);
      extraSpec += vec3f(s.glint * coatPass * fg * ggx_lobe(s.glint_n, s.glint_rough, to, width, towardsViewer, lg, vg));
    }
  }
  // #place glints-end
  let sub = min(s.subsurface, s.sent) * select(0.0, 1.0, s.wrap > 0.0);
  var subScatter = vec3f(0.0);
  // #place wrap-begin
  if (s.wrap > 0.0 && any(sub > vec3f(0.0))) {
    // source: energy-conserving wrap diffusion integral (cos + w) / (1 + w)^2 over the lit cap
    let wrapL = max(0.0, (l + s.wrap) / ((1.0 + s.wrap) * (1.0 + s.wrap)));
    subScatter = sub * past_front(s, max(l, 0.15)) * past_front(s, v) * coatPass * wrapL / 3.14159265;
  }
  // #place wrap-end
  if (l <= 0.0) {
    return s.through * past_front(s, -l) * past_front(s, v) * coatPass * -l / 3.14159265 + subScatter + extraSpec;
  }
  let a = clamp(s.rough + 0.5 * width * (1.0 - s.eon), LEAST_ROUGH, 1.0);
  var body = (s.sent - sub) * past_front(s, l) * past_front(s, v) * coatPass * l / 3.14159265 + subScatter;
  var baseSpec = (mirror_metal(s, hv) + mirror_glass(s, hv)) * ggx_lobe(s.n, a, to, width * s.eon, towardsViewer, l, v) * coatPass * (1.0 - s.glint);
  if (s.eon > 0.5) {
    let li = dot(to, towardsViewer);
    let metal = 1.0 - s.clear;
    let looks = gloss_looks(vec2f(l, v), 8u, a);
    if (s.clear > 1e-4) {
      let fd = vec3f(s.front / s.clear);
      let rho = (s.sent - sub) / s.clear;
      body = s.clear * eon_matte(rho, s.rough, l, v, li) * gloss_pass(fd, a, looks[0], looks[1]) * (coatPass * l) + subScatter;
      baseSpec += s.clear * gloss_multi(fd, looks[0], looks[1]) * (coatPass * (1.0 - s.glint) * l);
    } else {
      body = subScatter;
    }
    if (metal > 1e-4) {
      baseSpec += metal * gloss_multi(s.mirror / metal, looks[0], looks[1]) * (coatPass * (1.0 - s.glint) * l);
    }
  }
  let specular = baseSpec + extraSpec;
  return body + specular;
}

fn matter_sun(s: Skin, to: vec3f, width: f32, towardsViewer: vec3f) -> vec3f {
  if (s.told.x > 0.5) { return told_sun(s, to, width, towardsViewer); }
  if (tissue.film.w > 0.0) { return tissue.colours * fur_light(tissue, to, towardsViewer); }
  if (any(tissue.strand != vec3f(0.0))) { return tissue_strand(s, to, towardsViewer); }
  let l = dot(s.n, to);
  let v = max(dot(s.n, towardsViewer), 1e-3);
  if (any(tissue.soft > vec3f(0.0)) && dot(tissue.plain, to) > 0.0) {
    let leaves = vec3f(dot(normalize(mix(s.n, tissue.plain, tissue.soft.x)), to), dot(normalize(mix(s.n, tissue.plain, tissue.soft.y)), to), dot(normalize(mix(s.n, tissue.plain, tissue.soft.z)), to));
    let inside = s.sent * past_front(s, max(dot(tissue.plain, to), 1e-3)) * past_front(s, v) / 3.14159265 * max(leaves, vec3f(0.0));
    return inside + select(0.0, mirror_glass(s, dot(normalize(to + towardsViewer), towardsViewer)) * glint(s, to, width, towardsViewer, l, v), l > 0.0);
  }
  if (l > 0.0 && maker_airless) { return airless_law(s.n, to, towardsViewer, s.sent) / 3.14159265; }
  return surface_sun(s, to, width, towardsViewer);
}

fn matter_sky(s: Skin, light: vec3f, towardsViewer: vec3f) -> vec3f {
  let parts = skyParts(s, max(dot(s.n, towardsViewer), 1e-3));
  return light * s.open / 3.14159265 * (parts.diffuse + parts.reflected);
}

fn matter_sky_behind(s: Skin, light: vec3f, towardsViewer: vec3f) -> vec3f { return light * s.open / 3.14159265 * s.through * past_front(s, dot(s.n, towardsViewer)); }

const PLANCK_LOW = 0.6931472;
const PLANCK_SPAN = 18.826146;
// source: Wien approximation, log radiance is linear in reciprocal temperature
fn planck(ln_kelvin: f32) -> vec3f {
  let steps = f32(matter_table[0].w - 1u);
  let step = PLANCK_SPAN / steps;
  let x = clamp((ln_kelvin - PLANCK_LOW) / step, 0.0, steps);
  let i = min(floor(x), steps - 1.0);
  let o = matter_table[0].z + u32(i);
  let f = (1.0 - exp((i - x) * step)) / (1.0 - exp(-step));
  return exp(mix(bitcast<vec4f>(matter_table[o]).xyz, bitcast<vec4f>(matter_table[o + 1u]).xyz, f));
}

fn matter_warm(s: Skin, kelvin: f32) -> vec3f { return select(vec3f(0.0), s.warm * planck(log(max(kelvin, 1e-3))), kelvin > 0.0); }

fn matter_lamp(m: Matter) -> vec3f { return select(vec3f(0.0), m.lamp.y * planck(log(max(m.lamp.x, 1e-3))), m.lamp.x > 0.0 && m.lamp.y > 0.0); }
