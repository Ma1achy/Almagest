// Light leaving a surface: one law for everything there is. Twin: light.ts, where its sources are named. Light is one value a channel.
// First the substances are read once a pixel (matter_skin), then every source is added (matter_sun, matter_sky), then its own heat (matter_warm).

struct Skin {
  n: vec3f, rough: f32,      // rough: spread of slope
  sent: vec3f, front: f32,   // sent back from inside; mirrored straight on by its clear surface
  mirror: vec3f, open: f32,  // mirrored straight on by its metal
  warm: vec3f, clear: f32,   // share of a black body's light; share of the surface that is not metal
  through: vec3f,            // let through by a thin thing, all ways on its far side
  told: vec2f,               // of a maker's own law (told_sun): 1 told, loose dust
  told_front: vec3f,
}

// What a maker of whole scenes gives outright (src/makers/craft/laid/dress/pass.wgsl), in the bands; nothing for all others. Shares let through, and light given off, as radiance.
var<private> maker_through: vec3f;
var<private> maker_glow: vec3f;
// Of a maker that knows its colour in the bands in use (src/kinds/made-thing): sent back, or mirrored by a metal, and its w 1; mirrored straight on by its clear surface; then metal 0 or 1,
// the share that goes through, loose dust 0 or 1.
var<private> maker_told: vec4f;
var<private> maker_front: vec3f;
var<private> maker_way: vec3f;
var<private> maker_mirror: vec3f;   // mirrored straight on: then it is all metal, or a film as thin
// Stone and soil of a world without air by the old maker's own law (airless-law.wgsl); false for all others.
var<private> maker_airless: bool;

const WATER_INDEX = 1.33;
const LEAST_ROUGH = 0.02;

fn mirror_front(index: f32) -> f32 { let a = (index - 1.0) / (index + 1.0); return a * a; }

// What a layer of a substance sends back and lets through: two streams of light in it (Kubelka and Munk 1931). By e^-x, so that a thick one stays finite.
struct Layer { back: vec3f, through: vec3f }
fn thin_layer(s: SubstanceRow, thick: f32) -> Layer {
  if (s.metal > 0.5 || (s.scatter <= 0.0 && all(s.loss <= vec3f(0.0)))) { return Layer(s.sent, vec3f(0.0)); }
  let turned = max(vec3f(s.scatter), max(1e-3 * s.loss, vec3f(1e-6)));
  let a = 1.0 + s.loss / turned;
  let b = max(sqrt(a * a - 1.0), vec3f(0.01));
  let e = exp(-b * turned * thick);
  let under = (a + b) - (a - b) * e * e;
  return Layer((1.0 - e * e) / under, 2.0 * b * e / under);
}

// A surface whose maker told its colour: the shared tracer of cloud/space-builders (trace.rs, `bsdf`), whole. Its clear front grows less at the rim when it is dull.
fn told_skin(m: Matter) -> Skin {
  let metal = maker_way.x;
  let sent = maker_told.xyz * (1.0 - metal);
  let front = (maker_front.x + maker_front.y + maker_front.z) / 3.0;
  return Skin(m.n, clamp(m.rough, 0.02, 1.0), sent * (1.0 - maker_way.y), front * (1.0 - metal), maker_told.xyz * metal, clamp(m.open, 0.0, 1.0), clamp(vec3f(1.0) - maker_told.xyz, vec3f(0.0), vec3f(1.0)),
    1.0 - metal, sent * maker_way.y, vec2f(1.0, maker_way.z), mix(maker_front, maker_told.xyz, metal));
}
fn told_grow(s: Skin, c: f32) -> vec3f { return s.told_front + (vec3f(1.0) - s.told_front) * (pow(max(1.0 - c, 0.0), 5.0) * (1.0 - s.rough * 0.7)); }
fn told_hidden(a2: f32, c: f32) -> f32 { return 2.0 * c / (c + sqrt(a2 + (1.0 - a2) * c * c)); }
fn told_sun(s: Skin, to: vec3f, width: f32, out: vec3f) -> vec3f {
  let nl = dot(s.n, to);
  let nv = max(dot(s.n, out), 0.01);
  let kd = s.clear * (vec3f(1.0) - told_grow(s, nv));
  if (nl <= 0.0) { return s.through * kd * -nl / 3.14159265; }
  // The tracer met the sun's disc ray by ray; here its width goes to the dullness.
  let a = min(max(s.rough * s.rough, 0.0012) + 0.5 * width, 1.0);
  let a2 = a * a;
  var o = s.sent * kd * nl / 3.14159265;
  if (s.told.y > 0.5) {
    let al = acos(clamp(dot(out, to), -1.0, 1.0));
    o = s.sent * ((0.5 * nl + nl / (nl + nv) * 1.1) / 3.14159265 * (0.75 + 0.75 * exp(-al / 0.35)));
  }
  let hv = normalize(to + out);
  let nh = max(dot(s.n, hv), 0.0);
  let q = nh * nh * (a2 - 1.0) + 1.0;
  if (max(s.told_front.x, max(s.told_front.y, s.told_front.z)) > 0.0) { o += told_grow(s, max(dot(hv, to), 0.0)) * (a2 / max(3.14159265 * q * q, 1e-30) * told_hidden(a2, nl) * told_hidden(a2, nv) / (4.0 * nv)); }
  return o;
}

fn matter_skin(m: Matter) -> Skin {
  if (maker_told.w > 0.5) { return told_skin(m); }
  var sent = vec3f(0.0);
  var mirror = vec3f(0.0);
  var warm = vec3f(0.0);
  var front = 0.0;
  var metal = 0.0;
  var through = vec3f(0.0);
  for (var i = 0u; i < 4u; i++) {
    if (m.sub[i] == NO_ROW || m.share[i] <= 0.0) { continue; }
    let s = substance_row(m.sub[i]);
    let w = m.share[i];
    if (m.thick_m > 0.0) {
      let l = thin_layer(s, m.thick_m);
      sent += w * l.back;
      through += w * l.through;
      warm += w * (s.warm + s.sent - l.back - l.through);
    } else {
      sent += w * s.sent;
      warm += w * s.warm;
    }
    mirror += w * s.mirror;
    metal += w * s.metal;
    front += w * (1.0 - s.metal) * mirror_front(s.index);
  }
  if (m.film != NO_ROW && m.film_um > 0.0) {
    // The coat is crossed twice by what comes from under it.
    let f = substance_row(m.film);
    let past = exp(-2e-6 * m.film_um * (f.loss + f.scatter));
    let bare = (past.x + past.y + past.z) / 3.0;
    sent = mix(f.sent, sent, past);
    mirror *= past;
    through *= past;
    warm = mix(f.warm, warm, past);
    metal *= bare;
    front = mix(mirror_front(f.index), front, bare);
  }
  through += maker_through;
  if (any(maker_mirror > vec3f(0.0))) { mirror = maker_mirror; metal = 1.0; front = 0.0; }
  warm = max(warm - maker_through, vec3f(0.0));
  let clear = 1.0 - metal;
  // Light sent back into water is partly turned round at its surface and meets the ground again.
  let wet = clamp(m.wet, 0.0, 1.0);
  let under = sent / (WATER_INDEX * WATER_INDEX * (1.0 - sent) + sent);
  let seen = mix(sent, under, wet) * max(m.shade, 0.0);
  warm += sent - seen;
  front = mix(front, clear * mirror_front(WATER_INDEX), wet);
  return Skin(m.n, clamp(m.rough * (1.0 - 0.7 * wet), LEAST_ROUGH, 1.0), clamp(seen, vec3f(0.0), vec3f(1.0)), front,
    clamp(mirror, vec3f(0.0), vec3f(metal)), clamp(m.open, 0.0, 1.0), clamp(warm, vec3f(0.0), vec3f(1.0)), clear, clamp(through, vec3f(0.0), max(vec3f(1.0) - seen, vec3f(0.0))), vec2f(0.0), vec3f(0.0));
}

// How the mirrored share grows from `front` straight on to `whole` along the surface.
fn mirror_grow(cosine: f32) -> f32 { let q = 1.0 - clamp(cosine, 0.0, 1.0); let q2 = q * q; return q2 * q2 * q; }
fn mirror_glass(s: Skin, cosine: f32) -> f32 { return s.front + (s.clear - s.front) * mirror_grow(cosine); }
fn mirror_metal(s: Skin, cosine: f32) -> vec3f { return s.mirror + (1.0 - s.clear - s.mirror) * mirror_grow(cosine); }
// Share of light that gets through the clear front.
fn past_front(s: Skin, cosine: f32) -> f32 { return 1.0 - mirror_glass(s, cosine) / max(s.clear, 1e-3); }

// Slopes that send `to` into `out`, times those not hidden, times l.
fn glint(s: Skin, to: vec3f, width: f32, out: vec3f, l: f32, v: f32) -> f32 {
  let a = min(s.rough + 0.5 * width, 1.0);
  let a2 = a * a;
  let nh = clamp(dot(s.n, normalize(to + out)), 0.0, 1.0);
  let d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d) * 0.5 / (l * sqrt(v * v * (1.0 - a2) + a2) + v * sqrt(l * l * (1.0 - a2) + a2)) * l;
}
// Off a strand of animal hair (living-draw, beast.rs): matte light from its pith, a white sheen along the cuticle, a second coloured one through the shaft; lobes along the strand after
// Marschner and Yan in form, and the gleam of its round.
fn strand_lobe(x: f32, w: f32) -> f32 { return exp(-x * x / (2.0 * w * w)) / (w * 2.5066); }
fn tissue_strand(s: Skin, to: vec3f, width: f32, out: vec3f) -> vec3f {
  let t = tissue.strand;
  let si = dot(t, to);
  let so = dot(t, out);
  let ci = sqrt(max(1.0 - si * si, 0.0));
  let co = sqrt(max(1.0 - so * so, 0.0));
  let h = si + so;
  var turn = 0.0;
  if (ci * co > 1e-3) { turn = clamp(dot(to - t * si, out - t * so) / (ci * co), -1.0, 1.0); }
  let c = s.sent;
  let back = max(-turn, 0.0);
  let pith = c * (0.31830989 * ci * (0.62 + 0.38 * turn));
  let sheen = 0.040 * strand_lobe(h - 0.10, 0.16) * ci * (0.5 + 0.5 * turn) * 0.5;
  let shaft = c * sqrt(c) * (0.10 * strand_lobe(h + 0.14, 0.26) * ci * max(0.4 + 0.6 * turn, 0.0)) + c * (0.16 * strand_lobe(h, 0.30) * ci * back * back);
  let l = dot(s.n, to);
  let v = max(dot(s.n, out), 0.02);
  return pith + sheen + shaft + select(0.0, mirror_glass(s, dot(normalize(to + out), out)) * glint(s, to, width, out, l, v), l > 0.0);
}

// Light on one animal hair (makers/fauna/cast/core/posed-animals/light/hair.rs): a clear cuticle, a cortex with two pigments, and a pith full of air that scatters. Off the cuticle, straight through, once round inside, and what the
// pith throws about; lobes along and round it after Marschner, d'Eon, Chiang and Yan.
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
// Sent to `out` for light from `to`, times the cosine at the hair, of the three colours.
fn fur_light(to: vec3f, out: vec3f) -> vec3f {
  let x = tissue.strand;
  let y0 = out - x * dot(out, x);
  let y = y0 / max(length(y0), 1e-4);
  let z = cross(x, y);
  let i = vec3f(dot(to, x), dot(to, y), dot(to, z));
  let bm = tissue.spread.x;
  let bn = tissue.spread.y;
  let wet = tissue.film.y;
  let so = clamp(dot(out, x), -0.999, 0.999);
  let co = sqrt(1.0 - so * so);
  let go = asin(clamp(tissue.film.z, -0.999, 0.999));
  let st = so / 1.55;
  let ct = sqrt(1.0 - st * st);
  let bent = sqrt(2.4025 - so * so) / co;
  let sg = clamp(tissue.film.z / bent, -1.0, 1.0);
  let gt = asin(sg);
  let f0 = fur_front(co * cos(go));
  let f = f0 + (1.0 - f0) * 0.12 * wet;
  let k = min(tissue.spread.z, 0.95);
  let lm = select(0.0, 2.0 * sqrt(max(k * k - sg * sg, 0.0)) / ct, abs(sg) < k);
  let lc = max(2.0 * cos(gt) / ct - lm, 0.0);
  let t = exp(-tissue.takes * lc);
  let u = exp(-tissue.spread.w * lm);
  let a1 = t * ((1.0 - f) * (1.0 - f) * u);
  let a2 = a1 * t * (f * u) / (1.0 - t * f * u);
  let inside = exp(-tissue.takes * (1.35 * max(1.0 - k, 0.05) * 2.0 / ct + 0.35)) * ((1.0 - f) * (1.0 - u));
  let b = bm * (1.0 - 0.45 * wet);
  let w0 = 0.726 * b + 0.812 * b * b + 3.7 * pow(b, 20.0);
  let v0 = w0 * w0;
  let s = max(0.626657 * (0.265 * bn + 1.194 * bn * bn + 5.372 * pow(bn, 22.0)), 0.02);
  let si = clamp(i.x, -0.999, 0.999);
  let ci = sqrt(1.0 - si * si);
  let phi = atan2(i.z, i.y);
  let tilt = tissue.film.x;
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

// Radiance sent to `out` for each unit of light on a face turned to the source. `to`: unit vector to it; `width`: its angular radius.
fn matter_sun(s: Skin, to: vec3f, width: f32, out: vec3f) -> vec3f {
  if (s.told.x > 0.5) { return told_sun(s, to, width, out); }
  if (tissue.film.w > 0.0) { return tissue.colours * fur_light(to, out); }
  if (any(tissue.strand != vec3f(0.0))) { return tissue_strand(s, to, width, out); }
  let l = dot(s.n, to);
  let v = max(dot(s.n, out), 1e-3);
  if (any(tissue.soft > vec3f(0.0)) && dot(tissue.plain, to) > 0.0) {
    // What comes from inside leaves by slopes that each channel has smoothed for itself; what is mirrored keeps the bare ones.
    let leaves = vec3f(dot(normalize(mix(s.n, tissue.plain, tissue.soft.x)), to), dot(normalize(mix(s.n, tissue.plain, tissue.soft.y)), to), dot(normalize(mix(s.n, tissue.plain, tissue.soft.z)), to));
    let inside = s.sent * past_front(s, max(dot(tissue.plain, to), 1e-3)) * past_front(s, v) / 3.14159265 * max(leaves, vec3f(0.0));
    return inside + select(0.0, mirror_glass(s, dot(normalize(to + out), out)) * glint(s, to, width, out, l, v), l > 0.0);
  }
  // From behind only what a thin thing lets through, evenly to all sides.
  if (l <= 0.0) { return s.through * past_front(s, -l) * past_front(s, v) * -l / 3.14159265; }
  if (maker_airless) { return airless_law(s.n, to, out, s.sent) / 3.14159265; }
  // A wide source blurs its mirror image as roughness does.
  let a = min(s.rough + 0.5 * width, 1.0);
  let a2 = a * a;
  let h = normalize(to + out);
  let nh = clamp(dot(s.n, h), 0.0, 1.0);
  let d = nh * nh * (a2 - 1.0) + 1.0;
  let spread = a2 / (3.14159265 * d * d);
  let hidden = 0.5 / (l * sqrt(v * v * (1.0 - a2) + a2) + v * sqrt(l * l * (1.0 - a2) + a2));
  let hv = dot(h, out);
  let gleam = mirror_metal(s, hv) + mirror_glass(s, hv);
  let inside = s.sent * past_front(s, l) * past_front(s, v) / 3.14159265;
  return (inside + gleam * spread * hidden) * l;
}

// Of an even sky that gives `light` on a level face; its relief hides part of it.
fn matter_sky(s: Skin, light: vec3f, out: vec3f) -> vec3f {
  let v = dot(s.n, out);
  return light * s.open / 3.14159265 * (s.sent * past_front(s, v) + mirror_metal(s, v) + mirror_glass(s, v));
}

// Of an even sky that gives `light` on the far side of a thin thing.
fn matter_sky_behind(s: Skin, light: vec3f, out: vec3f) -> vec3f { return light * s.open / 3.14159265 * s.through * past_front(s, dot(s.n, out)); }

const PLANCK_LOW = 0.6931472;    // ln 2 K
const PLANCK_SPAN = 18.826146;   // ln of 3e8 K over 2 K
// Radiance of a black body in the bands, 2 K to 3e8 K. In Wien's part ln B runs straight in 1 / T, so the steps are joined there.
// Takes ln T: a shift by g is read as ln(g T).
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

// Light of its own that is not its heat: a lamp, a lit room behind a pane, a jet. A shaded lamp of 2,700 K at 5,000 cd/m2 has a share of about 0.0004.
fn matter_lamp(m: Matter) -> vec3f { return select(vec3f(0.0), m.lamp.y * planck(log(max(m.lamp.x, 1e-3))), m.lamp.x > 0.0 && m.lamp.y > 0.0); }
