// #import ./store.wgsl
// source: tools/studies/planetary/pn.cpp main(), on the grid that filled-build.wgsl makes
const PN_POWER: f32 = 1.3;
// source: pn.cpp takes a step of .0055 of the grid's radius; three of them stay within a cell of the grid
const PN_STEP: f32 = 0.0165;
const PN_LEAST_STEPS: f32 = 8.0;
const PN_INNER: f32 = 0.62;
const PN_GLOBULE_SIDE: f32 = 24.0;
const PN_GLOBULES: u32 = 8u;
const PN_CUT: f32 = 3.0;

struct PnGlobule { t: f32, light: vec4f, hides: f32, which: u32 }
var<private> pn_met: array<PnGlobule, PN_GLOBULES>;

fn neb_word(at: u32) -> u32 { return bitcast<vec4u>(volume_store[at >> 2u])[at & 3u]; }
fn pn_e5(word: u32) -> vec3f {
  return vec3f(vec3u(word, word >> 9u, word >> 18u) & vec3u(511u)) * exp2(f32(word >> 27u) - 24.0);
}
fn pn_flat(base: u32, width: u32, x: f32, y: f32) -> vec3f {
  let at = base + u32(y) * width + u32(x);
  let u = fract(x);
  let v = fract(y);
  return mix(mix(pn_e5(neb_word(at)), pn_e5(neb_word(at + 1u)), u), mix(pn_e5(neb_word(at + width)), pn_e5(neb_word(at + width + 1u)), u), v);
}
fn pn_read(base: u32, n: f32, m: f32, uv: vec2f, depth: f32) -> vec3f {
  let z = clamp(depth * m, 0.5, m - 0.5) - 0.5;
  let q = uv * n + 0.5;
  let width = u32(n) + 2u;
  let slice = width * width;
  let k = u32(z);
  let low = pn_flat(base + k * slice, width, q.x, q.y);
  let part = z - floor(z);
  if (part <= 0.0) { return low; }
  return mix(low, pn_flat(base + (k + 1u) * slice, width, q.x, q.y), part);
}
fn pn_steps(chord: f32, px: f32) -> f32 { return max(ceil(chord / max(0.75 * px, PN_STEP)), PN_LEAST_STEPS); }

// source: pn.cpp main(), a dense neutral ball with a bright skin on the star's side, and a tail in its shadow lit from its edges
fn pn_globule(P: vec3f, own: vec4f, oc: vec3f, d: vec3f, t: f32, px: f32) -> vec2f {
  let far = length(P);
  let zp = dot(P, d);
  let across = P - d * zp;
  let rp = length(across);
  let sn = rp / far;
  let cs = -zp / far;
  let u = across / max(rp, 1e-9);
  let s0 = max(own.x, 0.55 * px);
  let keep = (own.x / s0) * (own.x / s0);
  let tail = own.y * sn;
  let e = oc + t * d - P;
  let al = dot(e, u) / s0;
  let ac = length(e - u * dot(e, u)) / s0;
  let rr = sqrt(al * al + ac * ac);
  let cap = exp(-0.5 * (rr - 1.0) * (rr - 1.0) / 0.12) * (0.12 + 0.88 * clamp(0.5 - 0.62 * sn * al / max(rr, 0.3), 0.0, 1.0)) + 0.35 * max(0.0, -cs) * exp(-0.5 * rr * rr);
  let down = al * s0 / max(tail, 1e-9);
  let wide = 1.0 + 0.5 * clamp(down, 0.0, 1.0);
  let body = select(0.0, pow(max(1.0 - down, 0.0), 1.3) * (1.0 - exp(-al)), al > 0.0 && down < 1.0);
  let edge = body * 0.22 * exp(-0.5 * pow(abs(ac - 0.9 * wide) / 0.35, 2.0));
  return vec2f(own.z * keep * (cap + edge), keep * min(0.8 * exp(-0.5 * pow(rr / 0.85, 4.0)) + 0.25 * body * exp(-0.5 * pow(ac / wide, 4.0)), 0.95));
}
// The globules that a ray meets, in the order it meets them.
fn pn_meet(base: u32, oc: vec3f, d: vec3f, t0: f32, t1: f32, pixel: f32, lines: vec2f) -> u32 {
  let side = u32(PN_GLOBULE_SIDE);
  let entries = side * side * side;
  let first = neb_word(base) >> 10u;
  let last = neb_word(base + entries - 1u);
  let records = base + (((last >> 10u) + (last & 1023u) + 3u) / 4u) * 4u;
  let turn = select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
  var met = 0u;
  var t = t0;
  for (var i = 0u; i < 4u * side && t < t1; i++) {
    let q = clamp(floor((oc + (t + 1e-5) * d) * 0.5 * PN_GLOBULE_SIDE + 0.5 * PN_GLOBULE_SIDE), vec3f(0.0), vec3f(PN_GLOBULE_SIDE - 1.0));
    let wall = ((q + select(vec3f(0.0), vec3f(1.0), turn > vec3f(0.0))) * 2.0 / PN_GLOBULE_SIDE - 1.0 - oc) / turn;
    let c = vec3u(q);
    let cell = neb_word(base + (c.z * side + c.y) * side + c.x);
    for (var k = 0u; k < (cell & 1023u); k++) {
      let which = neb_word(base + (cell >> 10u) + k);
      let at = records + 8u * which;
      let P = bitcast<vec3f>(vec3u(neb_word(at), neb_word(at + 1u), neb_word(at + 2u)));
      let own = bitcast<vec4f>(vec4u(neb_word(at + 3u), neb_word(at + 4u), neb_word(at + 5u), 0u));
      let by = dot(P - oc, d);
      let light = pn_globule(P, own, oc, d, by, max(by, 0.0) * pixel);
      if (by <= t0 || light.x + light.y < 1e-4 * own.z) { continue; }
      var known = false;
      for (var j = 0u; j < met; j++) { known = known || pn_met[j].which == which; }
      if (known) { continue; }
      var j = min(met, PN_GLOBULES - 1u);
      if (met == PN_GLOBULES && pn_met[j].t < by) { continue; }
      while (j > 0u && pn_met[j - 1u].t > by) { pn_met[j] = pn_met[j - 1u]; j -= 1u; }
      // source: pn.cpp, lines of a globule's skin over its hydrogen: .8 of the heat in [O III], five times the nitrogen in [N II] and 1.2 in [S II]
      pn_met[j] = PnGlobule(by, light.x * vec4f(0.8 * lines.x, 1.0, 5.0 * lines.y + 1.2, 0.0), light.y, which);
      met = min(met + 1u, PN_GLOBULES);
    }
    t = max(t + 1e-4, min(wall.x, min(wall.y, wall.z)));
  }
  return met;
}

fn neb_filled(off: u32, oc: vec3f, d: vec3f, pixel: f32) -> NebPieces {
  let size = neb_row(off, NEBULA_SIZE);
  let form = neb_row(off, NEBULA_SHAPE);
  let grid_m = size.x;
  let n = form.x;
  let m = form.y;
  let ts = -dot(oc, d);
  let near = oc + ts * d;
  let dd = dot(near, near);
  let px = max(ts, 0.0) * pixel;
  let show = smoothstep(NEB_SHAPE_PX, 2.0 * NEB_SHAPE_PX, size.z / max(px, 1e-30));
  let h = sqrt(max(1.0 - dd, 0.0));
  let from_t = max(ts - h, 0.0);
  let to_t = ts + h;
  if (to_t <= from_t) { return neb_begin(0.0, 0.0, 1u); }
  let count = select(1u, NEB_PIECES, show >= 1.0);
  var lit = neb_begin(from_t * grid_m, to_t * grid_m, count);
  let all = neb_colour(off, vec4f(1.0));
  let piece = (to_t - from_t) / f32(count);
  if (show < 1.0) {
    let flat_light = (1.0 - show) * neb_ball(dd / (size.z * size.z)) / (size.z * size.z) / (to_t - from_t);
    for (var k = 0u; k < count; k++) { lit.emission[k] += all * flat_light; }
  }
  if (show <= 0.0 || dd >= 1.0) { return lit; }
  if (n <= 0.0) {
    let volume = 4.18879 * (1.0 - PN_INNER * PN_INNER * PN_INNER);
    for (var k = 0u; k < count; k++) {
      let ta = from_t + f32(k) * piece;
      let len = pn_inside(ts, 1.0 - dd, ta, ta + piece) - pn_inside(ts, PN_INNER * PN_INNER - dd, ta, ta + piece);
      lit.emission[k] += all * (show * len / (volume * piece));
    }
    return lit;
  }
  let base = 2u * bitcast<u32>(neb_row(off, NEBULA_WHAT).x);
  let width = u32(n) + 2u;
  let veil = base + width * width * u32(m);
  let lines = neb_row(off, NEBULA_OWN);
  let dust = neb_row(off, NEBULA_GRAINS).xyz / max(neb_row(off, NEBULA_GRAINS).y, 1e-30);
  let globules = veil + (u32(n) / 2u + 2u) * (u32(n) / 2u + 2u) * (u32(m) / 2u);
  let met = select(0u, pn_meet(4u * ((globules + 3u) / 4u), oc, d, from_t, to_t, pixel, lines.xy), form.z > 0.0);
  var next = 0u;
  let each = ceil(pn_steps(to_t - from_t, px) / f32(count));
  let dt = piece / each;
  for (var k = 0u; k < count; k++) {
    var depth = vec3f(0.0);
    var light = vec3f(0.0);
    for (var i = 0.0; i < each; i += 1.0) {
      let t = from_t + f32(k) * piece + (i + 0.5) * dt;
      let p = oc + t * d;
      let r = length(p);
      var thick = vec3f(0.0);
      if (r < 1.0) {
        let uv = neb_oct(p / max(r, 1e-9));
        let z = pow(r, 1.0 / PN_POWER);
        let lights = pn_read(base, n, m, uv, z);
        let more = pn_read(veil, 0.5 * n, 0.5 * m, uv, z);
        thick = dust * more.y * dt;
        light += exp(-depth) * galStepMean(thick) * neb_colour(off, vec4f(lights, more.x)) * dt;
      }
      depth += thick;
      for (; next < met && pn_met[next].t < t + 0.5 * dt; next++) {
        light += exp(-depth) * neb_colour(off, pn_met[next].light);
        depth -= vec3f(log(1.0 - pn_met[next].hides));
      }
    }
    // source: the march gives a piece the mean of what comes through it, so the light that already came through its own dust is divided by that mean
    lit.emission[k] += light * (show / piece) / galStepMean(show * depth);
    lit.extinction[k] += depth * (show / (piece * grid_m));
  }
  return lit;
}
fn pn_inside(b: f32, h2: f32, ta: f32, tb: f32) -> f32 {
  let h = sqrt(max(h2, 0.0));
  return max(min(tb, b + h) - max(ta, b - h), 0.0);
}
