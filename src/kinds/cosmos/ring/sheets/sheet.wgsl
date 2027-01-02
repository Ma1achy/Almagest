// source: cloud/ringed-giants scene.py; planet radii, on the axes of the planet
const RING_RUNGS = 32.0;
const RING_LOW = 0.004;
fn ring_rung(j: f32) -> f32 { return RING_LOW * pow(1.0 / RING_LOW, min(j / RING_RUNGS, 1.0)); }

fn ring_rungs(row: u32, across: u32, span: RingWindow, mu: f32) -> RingRow {
  let held = ring_texel(row).xyz;
  let u = clamp((log(mu / RING_LOW) / log(1.0 / RING_LOW) * RING_RUNGS - held.x) / held.y, 0.0, held.z - 1.0);
  let j = min(u32(u), u32(held.z) - 2u);
  let low = ring_rung(held.x + f32(j) * held.y);
  let f = clamp((mu - low) / (ring_rung(held.x + f32(j + 1u) * held.y) - low), 0.0, 1.0);
  let one = ring_mean(bitcast<vec4u>(ring_texel(row + 1u + (j >> 2u)))[j & 3u], across, span);
  let two = ring_mean(bitcast<vec4u>(ring_texel(row + 1u + ((j + 1u) >> 2u)))[(j + 1u) & 3u], across, span);
  return RingRow(mix(one.a, two.a, f), mix(one.b, two.b, f));
}
struct RingNear { span: RingWindow, part: f32, across: u32, means: u32 }
fn ring_near(R: Ring, r: f32, w: f32) -> RingNear {
  let near = ring_texel(R.row + RING_NEAR);
  if (near.z == 0.0) { return RingNear(RingWindow(0.0, 1.0, 0.0), 0.0, 0u, 0u); }
  let n = near.z;
  let mid = (r - near.x) / near.y * n;
  let span = ring_window(mid, w / near.y * n, n);
  let part = clamp(2.0 - w * f32(R.across) / R.wide, 0.0, 1.0) * clamp((min(mid, n - mid) - span.reach) / (0.04 * n), 0.0, 1.0);
  return RingNear(span, part * ring_texel(R.row + RING_NEAR + 1u).w, u32(n), bitcast<u32>(near.w));
}
fn ring_stones(R: Ring, c: f32) -> f32 {
  let a = acos(clamp(c, -1.0, 1.0));
  return R.law.x * pow(max(3.14159265 - a, 0.0), R.law.y) * (1.0 + R.law.z * exp(-a / 0.008) + 0.25 * exp(-a / 0.09));
}
fn ring_dust(c: f32) -> f32 {
  var o = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let g = array<vec2f, 4>(vec2f(0.985, 0.10), vec2f(0.93, 0.16), vec2f(0.70, 0.36), vec2f(0.15, 0.38))[i];
    let e = 1.0 + g.x * g.x + 2.0 * g.x * c;
    o += g.y * (1.0 - g.x * g.x) / (e * sqrt(e));
  }
  return o;
}
struct RingSeen { pass_on: f32, light: vec3f }
const FORM_FAR = 0.0045;
fn form_part(w: f32) -> f32 { return clamp((FORM_FAR - w) / 0.0015, 0.0, 1.0); }
fn ring_formed(R: Ring, r: f32, phi: f32, w: f32) -> RingForm {
  if (R.kind != 1u || w >= FORM_FAR) { return RingForm(0.0, 0.0, 0.0, 0.0); }
  let o = ring_form(RingAt(r * RING_KM, 0.0, phi, 0.0), w * RING_KM);
  let k = form_part(w);
  return RingForm(o.shift * k, o.deep * k, o.high, o.dust * k);
}
fn ring_light(R: Ring, sun: u32, x: f32, y: f32, v: vec3f, s: vec3f, pixel: f32, form: RingForm) -> RingSeen {
  let r = length(vec2f(x, y));
  let phi = ring_way(R, x, y);
  let mu = clamp(abs(v.z), RING_LOW, 1.0);
  let front = v.z * s.z > 0.0;
  let turned = ring_round(R, r, phi, pixel);
  let w = ring_stretched(R, pixel, turned.y);
  let g = turned.y * exp(form.deep);
  let at = turned.x + form.shift / RING_KM;
  let span = ring_span(R, at, w);
  if (span.share <= 0.0) { return RingSeen(1.0, vec3f(0.0)); }
  var rows = ring_rungs(R.row + RING_RUNG_ROWS + 3u * sun, R.across, span, mu);
  rows.a.x += 1.0 - span.share;
  let near = ring_near(R, at, w);
  if (near.part > 0.0) {
    let fine = ring_rungs(R.row + RING_NEAR + 1u + 3u * sun, near.across, near.span, mu);
    rows = RingRow(mix(rows.a, fine.a, near.part), mix(rows.b, fine.b, near.part));
  }
  let a = rows.a;
  let b = rows.b;
  let c = dot(v, s);
  let whole = a.x;
  var T = whole;
  var light = a.yzw * ring_stones(R, c) + R.dust * b.x * ring_dust(c) + b.yzw;
  if (R.kind == 1u && (form.high != 0.0 || (abs(s.z) < 0.12 && form_tall(r * RING_KM))) && w < FORM_FAR) { light *= mix(1.0, ring_relief(r * RING_KM, phi, w * RING_KM, s, form.high), form_part(w)); }
  if (g != 1.0) {
    T = pow(max(T, 1e-9), g);
    light *= select(g, (1.0 - T) / max(1.0 - whole, 1e-9), whole < 1.0 - 1e-6);
  }
  if (R.kind == 4u) {
    let more = exp(1.25 * ring_clumps(r, phi, w, R.age) - 1.0);
    let T1 = pow(max(T, 1e-6), more);
    light *= min(select(more * T1 / max(T, 1e-6), (1.0 - T1) / max(1.0 - T, 1e-6), front), 6.0);
    T = T1;
  }
  let lean = ring_mean(R.means, R.across, span).a.w;
  if (lean > 0.0) {
    let angle = atan2((x * v.y - y * v.x) / r, (x * v.x + y * v.y) / r) - 1.18682389;
    let m = lean * cos(2.0 * angle) * min(1.0, 0.45 / max(mu, 0.2));
    light *= 1.0 + 0.22 * m * select(-1.0, 1.0, front);
    T = pow(max(T, 1e-9), 1.0 + 0.3 * m);
  }
  if (form.dust > 0.0) {
    let e = exp(-form.dust * (1.0 / mu + 1.0 / max(abs(s.z), 0.02)));
    let more = (1.0 - exp(-form.dust / mu)) * ring_dust(c) / 4.0 * 0.9 * select(0.5 * T, 1.0, front);
    light = light * e + more;
    T *= exp(-form.dust / mu);
  }
  return RingSeen(T, light);
}
// source: Baum and Code 1953, five slices of the star's disc
fn ring_eclipse(R: Ring, p: vec3f, s: vec3f, width: f32) -> f32 {
  let tall = vec3f(1.0, 1.0, R.law.w);
  let q = p * tall;
  let e_ = s * tall;
  let d = -dot(q, e_) / dot(e_, e_);
  if (d <= 0.0) { return 1.0; }
  let e = length(q + d * e_) - 1.0;
  let soft = width * d;
  if (e > 40.0 * R.haze + soft) { return 1.0; }
  if (e < -60.0 * R.haze - soft) { return 0.0; }
  var o = 0.0;
  for (var k = 0; k < 5; k++) {
    let u = -0.8 + 0.4 * f32(k);
    let f = ((e + u * soft) / R.haze + 60.0) / 100.0 * 2047.0;
    let part = sqrt(1.0 - u * u) / 4.1716;
    if (f <= 0.0) { continue; }
    if (f >= 2047.0) { o += part; continue; }
    let v = ring_texel(R.edge + u32(f));
    o += part * mix(v.x, v.y, fract(f));
  }
  o = min(o, 1.0);
  return select(1.0 - (1.0 - o) / (soft * soft), o, soft <= 1.0);
}
fn ring_shone(R: Ring, x: f32, from_noon: f32, north: bool) -> vec3f {
  let p = vec2f(clamp(from_noon / 3.14159265, 0.0, 1.0) * 17.999, clamp(x, 0.0, 1.0) * 12.999);
  let i = vec2u(p);
  let f = fract(p);
  let at = R.shine + select(266u, 0u, north) + i.y * 19u + i.x;
  return mix(mix(ring_texel(at).rgb, ring_texel(at + 1u).rgb, f.x), mix(ring_texel(at + 19u).rgb, ring_texel(at + 20u).rgb, f.x), f.y);
}

struct SheetHit { far: f32, cover: f32, at: vec2f, pixel: f32, reached: bool, eye: vec3f }
var<private> sheetHits: array<SheetHit, CUSTOM_VOLS>;
var<private> sheetSteps: u32;
fn sheet_begin() { sheetSteps = 0u; }
fn sheet_reading(reading: u32) -> u32 { return select(0u, sheetSteps, reading == 2u); }

// source: OURS, where the ray meets the plane by its way past the middle, which keeps its digits from any distance
fn sheet_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  sheetHits[slot].reached = false;
  if (abs(frameRay.z) < 1e-7) { return vec2f(1.0, 0.0); }
  let radiusM = prim_data[primOff + 2u].x;
  let ends = prim_data[primOff + 2u].yz;
  let eye = eyeF * prim_data[primOff + 1u].x / radiusM;
  let t = -eye.z / frameRay.z;
  if (t <= 0.0 || t * radiusM >= opaqueM) { return vec2f(1.0, 0.0); }
  let past = cross(eye, frameRay);
  let at = vec2f(-past.y, past.x) / frameRay.z;
  let r = length(at);
  let mu = max(abs(frameRay.z), 1e-4);
  let ra = dot(at, frameRay.xy) / max(r * length(frameRay.xy), 1e-9);
  let w = t / compose_cfg.focalPx * sqrt(max(sq(ra / mu) + 1.0 - ra * ra, 0.0));
  if (r + w < ends.x - 0.02 || r - w > ends.y + 0.02) { return vec2f(1.0, 0.0); }
  sheetHits[slot] = SheetHit(t * radiusM, 1.0, at, w, false, -frameRay);
  return vec2f(t * radiusM, t * radiusM * (1.0 + 4.0 * RAY_LEAST_SHARE));
}

fn sheet_light(R: Ring, hit: SheetHit) -> RingSeen {
  let at = hit.at;
  let r = length(at);
  let form = ring_formed(R, r, ring_way(R, at.x, at.y), hit.pixel);
  var o = RingSeen(1.0, vec3f(0.0));
  let suns = u32(ring_texel(R.row + 5u).z);
  for (var i = 0u; i < suns; i++) {
    let lamp = R.row + RING_LAMPS + 2u * i;
    let way = ring_texel(lamp);
    let seen = ring_light(R, i, at.x, at.y, hit.eye, way.xyz, hit.pixel, form);
    o.pass_on = seen.pass_on;
    var got = seen.light * ring_eclipse(R, vec3f(at, 0.0), way.xyz, way.w);
    if (i == 0u && R.shine > 0u) {
      let moved = r + select(0.0, form.shift / RING_KM, form_tall(r * RING_KM));
      let span = ring_span(R, moved, hit.pixel);
      if (span.share > 0.0) {
        var sent = ring_mean(R.means, R.across, span).a.rgb;
        let near = ring_near(R, moved, hit.pixel);
        if (near.part > 0.0) { sent = mix(sent, ring_mean(near.means, near.across, near.span).a.rgb, near.part); }
        got += 0.45 * sent * ring_shone(R, (r - R.r0) / R.wide, acos(clamp(dot(at, way.xy) / max(r * length(way.xy), 1e-9), -1.0, 1.0)), hit.eye.z > 0.0);
      }
    }
    o.light += got * ring_texel(lamp + 1u).rgb;
  }
  o.light += R.glow * (1.0 - o.pass_on);
  return o;
}

fn sheet_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let hit = sheetHits[slot];
  if (hit.reached || toM < hit.far) { return VolumePart(vec3f(0.0), vec3f(1.0), 0u); }
  sheetHits[slot].reached = true;
  sheetSteps += 1u;
  let seen = sheet_light(ring_load(bitcast<vec4u>(prim_data[primOff + 3u]).w), hit);
  let come = ring_come(bitcast<vec4u>(prim_data[primOff + 3u]).w);
  return VolumePart(come * seen.light, vec3f(mix(1.0, seen.pass_on, come)), 1u);
}
