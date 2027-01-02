// source: cloud/space-stations world/far.rs `Ring` and globes/globe_surface.rs, a ring that turns for its weight, its air held on its floor between two walls
const HOOP_PI: f32 = 3.14159265;
const HOOP_THIN_M: f32 = 8400.0;
const HOOP_HAZE_M: f32 = 1300.0;
const HOOP_PATTERN_M: f32 = 6.36e6;

struct Hoop {
  first: u32, axes: mat3x3f, middle: vec3f, axis: vec3f, radiusM: f32, wideM: f32, wallM: f32,
  clearAt: vec3f, clearM: f32, seed: u32, cloud: f32, sea: f32, towns: f32, suns: u32,
}
struct HoopPlace { high: f32, out_: vec3f, along: f32 }
struct HoopMeet { t: f32, part: u32, met: bool }
struct HoopPath { eye: vec3f, way: vec3f, farM: f32, done: bool }
struct HoopSeen { light: vec3f, through: vec3f }

const HOOP_FLOOR: u32 = 0u;
const HOOP_WALL: u32 = 1u;
const HOOP_OUTSIDE: u32 = 2u;

var<private> hoop: Hoop;
var<private> hoopPaths: array<HoopPath, CUSTOM_VOLS>;
var<private> hoopSteps: u32;

fn hoop_row(row: u32) -> vec4f { return volume_store[hoop.first + row]; }
fn hoop_begin() { hoopSteps = 0u; }
fn hoop_reading(reading: u32) -> u32 { return select(select(0u, hoopSteps, reading == 2u), 256u * min(hoopSteps, 1u), reading == 254u); }

fn hoop_load(first: u32) {
  hoop.first = first;
  let middle = hoop_row(0u); let axis = hoop_row(1u); let clear = hoop_row(2u); let looks = hoop_row(3u); let more = hoop_row(4u);
  hoop.middle = middle.xyz; hoop.radiusM = middle.w;
  hoop.axis = axis.xyz; hoop.wideM = axis.w;
  hoop.clearAt = clear.xyz; hoop.clearM = clear.w;
  hoop.wallM = looks.x; hoop.cloud = looks.y; hoop.sea = looks.z; hoop.towns = looks.w;
  hoop.seed = u32(more.x); hoop.suns = u32(more.y);
  hoop.axes = mat3x3f(hoop_row(5u).xyz, hoop_row(6u).xyz, hoop_row(7u).xyz);
}

fn hoop_place(p: vec3f) -> HoopPlace {
  let q = p - hoop.middle;
  let along = dot(q, hoop.axis);
  let e = q - hoop.axis * along;
  let l = length(e);
  return HoopPlace(hoop.radiusM - l, e / l, along);
}

fn hoop_put(best: ptr<function, HoopMeet>, t: f32, part: u32, near: f32) {
  if (t > near && (!(*best).met || t < (*best).t)) { *best = HoopMeet(t, part, true); }
}
fn hoop_meet(o: vec3f, d: vec3f, near: f32) -> HoopMeet {
  let q = o - hoop.middle;
  let dz = dot(d, hoop.axis); let z = dot(q, hoop.axis);
  let dp = d - hoop.axis * dz; let e = q - hoop.axis * z;
  let a = dot(dp, dp); let b = dot(e, dp); let l = length(e);
  let half_ = 0.5 * hoop.wideM;
  var best = HoopMeet(0.0, 0u, false);
  let c = (l - hoop.radiusM) * (l + hoop.radiusM);
  let h2 = b * b - a * c;
  if (h2 > 0.0 && a > 0.0) {
    let h = sqrt(h2);
    let far = select(-c / (b + h), (h - b) / a, b < 0.0);
    let close = select((-b - h) / a, c / (h - b), b < 0.0);
    if (abs(z + dz * far) < half_) { hoop_put(&best, far, HOOP_FLOOR, near); }
    if (abs(z + dz * close) < half_) { hoop_put(&best, close, HOOP_OUTSIDE, near); }
  }
  if (abs(dz) > 1e-12) {
    for (var side = -1.0; side < 1.5; side += 2.0) {
      let edge = side * half_;
      let t = (edge - z) / dz;
      let at = length(e + dp * t);
      if (at < hoop.radiusM && at > hoop.radiusM - hoop.wallM) {
        hoop_put(&best, t, select(HOOP_OUTSIDE, HOOP_WALL, abs(z) < half_ || (side * dz > 0.0 && z * side < half_)), near);
      }
    }
  }
  return best;
}

fn hoop_thick(high: f32) -> vec3f {
  return vec3f(exp(-high / HOOP_THIN_M), exp(-high / HOOP_HAZE_M), max(1.0 - abs((high - 25e3) / 15e3), 0.0));
}
fn hoop_dim(amount: vec3f) -> vec3f {
  return exp(-(hoop_row(HOOP_THIN_ROW).xyz * amount.x + hoop_row(HOOP_HAZE_ROW).xyz * (amount.y * 1.1) + hoop_row(HOOP_OZONE_ROW).xyz * amount.z));
}
fn hoop_air(p: vec3f, d: vec3f) -> vec3f {
  let here = hoop_place(p);
  let mu = -dot(d, here.out_);
  let side = (0.5 * hoop.wideM - abs(here.along)) / max(abs(dot(d, hoop.axis)), 1e-6);
  if (mu > 0.30 && side * mu > 45e3) {
    let high = max(here.high, 0.0);
    let up = clamp((40e3 - high) / 15e3, 0.0, 2.0);
    let ozone = 15e3 * select(0.5 * up * up, 1.0 - 0.5 * (2.0 - up) * (2.0 - up), up >= 1.0);
    return vec3f(HOOP_THIN_M * exp(-high / HOOP_THIN_M), HOOP_HAZE_M * exp(-high / HOOP_HAZE_M), ozone) / mu;
  }
  var sum = vec3f(0.0);
  var t = 0.0;
  var high = here.high;
  let lean = max(abs(mu), 0.045);
  for (var i = 0u; i < 26u; i++) {
    let dt = (max(high, 0.0) * 0.22 + 700.0) / lean;
    let at = hoop_place(p + d * (t + dt * 0.5));
    high = at.high;
    if (high > 75e3 || abs(at.along) > 0.5 * hoop.wideM) { break; }
    sum += hoop_thick(max(high, 0.0)) * dt;
    t += dt;
  }
  return sum;
}

fn hoop_warp(p: vec3f, apart: vec3f, s: u32) -> vec3f {
  var out_ = vec3f(0.0);
  for (var i = 0u; i < 3u; i++) { out_[i] = made_noise(p + apart[i], s); }
  return out_;
}
fn hoop_clouds(n: vec3f, foot: f32) -> f32 {
  if (hoop.cloud <= 0.0) { return 0.0; }
  let s = hoop.seed + 100u;
  let w = hoop_warp(n * 2.1, vec3f(0.0, 31.0, 67.0), s);
  let w2 = hoop_warp(n * 6.5 + w * 1.5, vec3f(0.0, 9.0, 47.0), s + 1u);
  let q = n + w * 0.17 + w2 * 0.028;
  let lat = n.z;
  let wet = lat / 0.12; let dry = (abs(lat) - 0.42) / 0.16;
  let belt = 0.35 * exp(-wet * wet) - 0.30 * exp(-dry * dry) + 0.25 * made_step(0.55, 0.8, abs(lat));
  let big = made_fbm(q * 3.2, 4u, 0.55, foot * 3.2, s + 2u);
  let front = 1.0 - abs(made_noise(q * 4.0, s + 3u)) * 3.2;
  let cover = 0.95 * big + 0.28 * max(front, -0.6) + belt + (hoop.cloud - 0.5) * 1.6 - 0.12;
  if (cover < -0.75) { return 0.0; }
  let kind = made_step(-0.35, 0.45, made_noise(n * 9.0 + w, s + 7u) + 0.4 * made_noise(n * 23.0, s + 8u));
  let fine = made_fbm(q * 17.0, 12u, mix(0.52, 0.68, kind), foot * 17.0, s + 4u) * mix(0.75, 1.0, kind)
    + 0.30 * kind * clamp(made_fbm(n * 420.0 + w2 * 9.0, 4u, 0.6, foot * 420.0, s + 9u) * 2.0, -1.0, 0.6) * (1.0 - made_step(0.15, 0.6, foot * 420.0));
  let k = foot * 330.0;
  var puffs = 0.0;
  if (k < 0.6) {
    let patch_ = made_step(-0.15, 0.45, made_fbm(n * 17.0 + w2 * 0.8, 3u, 0.6, foot * 17.0, s + 6u));
    puffs = max(made_fbm(n * 330.0 + w2 * 6.0, 5u, 0.68, k, s + 5u) * 1.5 + 0.72 * patch_ - 0.62, -0.3);
  }
  let calm = 1.0 - made_step(-0.30, 0.30, cover);
  return clamp(max(cover + 0.62 * fine - 0.05, calm * puffs * 0.9 * (1.0 - made_step(0.2, 0.6, k))), 0.0, 1.4);
}
fn hoop_land(n: vec3f, foot: f32) -> f32 {
  let s = hoop.seed;
  let w = hoop_warp(n * 1.7, vec3f(0.0, 13.0, 29.0), s);
  return made_fbm((n + w * 0.32) * 1.5, 14u, 0.53, foot * 1.5, s + 1u) - hoop.sea;
}
fn hoop_relief(n: vec3f, foot: f32) -> f32 {
  var a = 1.0; var g = 0.0; var k = 24.0;
  for (var i = 0u; i < 8u; i++) {
    let e = 1.0 - made_step(0.25, 0.6, foot * k);
    if (e <= 0.0) { break; }
    g += a * e * (0.5 - abs(made_noise(n * k, hoop.seed + 9u + i)));
    a *= 0.52; k *= 2.07;
  }
  return g;
}
fn hoop_lamps(n: vec3f, foot: f32, high: f32) -> f32 {
  let s = hoop.seed + 300u;
  let coast = 0.35 + 0.65 * exp(-high * 9.0);
  let folk = made_step(-0.25, 0.45, made_fbm(n * 5.0, 4u, 0.6, 0.0, s) + 0.35 * coast);
  var scales = array<vec2f, 4>(vec2f(22.0, 1.0), vec2f(60.0, 0.55), vec2f(190.0, 0.35), vec2f(600.0, 0.22));
  var sum = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let k = scales[i].x; let a = scales[i].y;
    let c = made_cells(n * k, s + i);
    let big = f32((c.id >> 3u) & 1023u) / 1023.0;
    let r = c.a / (0.03 + 0.20 * big * big * big);
    let grid = 1.0 + 0.9 * made_fbm(n * k * 14.0, 5u, 0.8, foot * k * 14.0, s + 9u);
    sum += a * folk * exp(-r * r * 1.2 - r * 0.8) * max(grid, 0.0);
    let w = max(foot * k * 0.8, 0.004);
    let edge = (c.b - c.a) / w;
    sum += a * 0.5 * folk * folk * exp(-edge * edge) * 0.0016 / w;
  }
  return sum;
}

fn hoop_skylight(sun: vec3f, mu: f32) -> vec3f {
  return sun * hoop_row(HOOP_THIN_ROW).xyz * (0.30 * HOOP_THIN_M * made_step(-0.12, 0.25, mu)) * vec3f(0.9, 1.0, 1.0);
}
fn hoop_near_whole(x: f32) -> f32 { return x - floor(x + 0.5); }
fn hoop_turned(n: vec3f) -> mat2x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return mat2x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y));
}

fn hoop_ground(p: vec3f, d: vec3f, footM: f32, part: u32) -> vec3f {
  let here = hoop_place(p);
  let up = select(-hoop.axis * sign(here.along), -here.out_, part == HOOP_FLOOR);
  let n = (p - hoop.middle) / HOOP_PATTERN_M;
  let foot = footM / HOOP_PATTERN_M;
  let edge = 0.5 * hoop.wideM - abs(here.along);
  var rho: vec3f;
  var normal = up;
  var sea = false;
  var high = 1.0;
  if (part == HOOP_FLOOR) {
    high = hoop_land(n, foot) + 0.25 * (1.0 - made_step(0.0, 3e4, edge));
    if (high < 0.0) {
      sea = true;
      rho = mix(hoop_row(HOOP_DEEP_ROW).xyz, hoop_row(HOOP_SHALLOW_ROW).xyz, exp(high * 60.0) * 0.6);
    } else {
      let wet = 0.5 * made_noise(n * 5.0, 5u) + 0.35 * made_fbm(n * 20.0, 5u, 0.6, foot * 20.0, 6u) + 0.25;
      rho = mix(hoop_row(HOOP_SAND_ROW).xyz, hoop_row(HOOP_GREEN_ROW).xyz, made_step(-0.25, 0.25, wet)) * (1.0 + 0.4 * made_fbm(n * 300.0, 7u, 0.65, foot * 300.0, 7u));
      let side = hoop_turned(up);
      let step_ = max(foot, 1e-6) * 1.3;
      var at = array<vec3f, 3>(vec3f(0.0), side[0], side[1]);
      var rise = vec3f(0.0);
      for (var i = 0u; i < 3u; i++) { rise[i] = hoop_relief(n + at[i] * step_, foot); }
      normal = normalize(up - (side[0] * (rise.y - rise.x) + side[1] * (rise.z - rise.x)) * (0.0012 / step_));
    }
  } else {
    let round_ = atan2(here.out_.y, here.out_.x) * hoop.radiusM;
    let rib = hoop_near_whole(round_ / 4000.0);
    let seam = (1.0 - made_step(0.02, 0.05 + footM / 2500.0, abs(hoop_near_whole(here.high / 2500.0)))) * (1.0 - made_step(0.2, 1.5, footM / 2500.0));
    let ribs = (1.0 - made_step(0.05, 0.09 + footM / 4000.0, abs(rib))) * (1.0 - made_step(0.3, 1.5, footM / 4000.0));
    rho = hoop_row(HOOP_WALL_ROW).xyz * (1.0 - 0.45 * seam + 0.35 * ribs) * (1.0 + 0.5 * made_fbm(vec3f(round_ / 9000.0, here.high / 30000.0, 1.0), 7u, 0.6, footM / 9000.0, 12u));
    let moss = made_step(0.05, 0.5, made_fbm(vec3f(round_ / 5000.0, here.high / 5000.0, 7.0), 6u, 0.6, footM / 5000.0, 15u) + 0.6 * exp(-here.high / 6000.0)) * exp(-here.high / 9000.0);
    rho = mix(rho, hoop_row(HOOP_MOSS_ROW).xyz, moss);
    normal = normalize(up + cross(here.out_, hoop.axis) * select(-0.5, 0.5, rib >= 0.0) * ribs);
  }
  var cover = 0.0;
  if (part == HOOP_FLOOR) { cover = hoop_clouds(n, max(foot, 2e-5)) * made_step(0.0, 2e4, edge); }
  let tau = 50.0 * pow(max(cover - 0.08, 0.0), 1.5) * 0.13;
  let veil = tau / (1.0 + tau);
  var out_ = vec3f(0.0);
  for (var i = 0u; i < hoop.suns; i++) {
    let way = hoop_row(HOOP_SUNS_ROW + 2u * i).xyz;
    let sun = hoop_row(HOOP_SUNS_ROW + 2u * i + 1u).xyz;
    let mu = dot(up, way);
    let sky = hoop_skylight(sun, mu);
    var direct = vec3f(0.0);
    if (mu > 0.0 && !hoop_meet(p + up * 3.0, way, 10.0).met) { direct = sun * hoop_dim(hoop_air(p + up * 30.0, way)); }
    var c = rho * (direct * max(dot(normal, way), 0.0) * (1.0 - 0.7 * veil) + sky) / HOOP_PI;
    if (sea) {
      let between = normalize(way - d);
      let nh = max(dot(up, between), 1e-3);
      let nh2 = nh * nh;
      let rough = 0.022;
      let bounce = schlick(0.02, dot(between, -d));
      c += direct * min(exp(-(1.0 - nh2) / (nh2 * rough)) / (HOOP_PI * rough * nh2 * nh2) * bounce / (4.0 * max(dot(up, -d), 0.04)), 60.0);
      c += sky * (0.3 / HOOP_PI);
    }
    let cloud = (direct * (0.35 * max(mu, 0.0) + 0.3 * sqrt(max(mu, 0.0))) + sky * 0.8) * (0.92 / HOOP_PI);
    out_ += mix(c, cloud, veil);
  }
  if (hoop.towns > 0.0 && part == HOOP_FLOOR && high > 0.0 && !sea) { out_ += hoop_row(HOOP_LAMPS_ROW).xyz * (hoop_lamps(n, foot, high) * (1.0 - 0.7 * veil)); }
  return out_;
}

fn hoop_outside(p: vec3f, footM: f32) -> vec3f {
  let here = hoop_place(p);
  var up = here.out_;
  if (abs(here.along) > hoop.wideM * 0.4999) { up = hoop.axis * sign(here.along); }
  let round_ = atan2(here.out_.y, here.out_.x) * hoop.radiusM;
  let plates = 1.0 + 0.4 * made_fbm(vec3f(round_ / 9e4, here.along / 9e4, 0.0), 7u, 0.7, footM / 9e4, 33u);
  let rib = 1.0 - 0.4 * (1.0 - made_step(0.0, 0.04 + footM / 3e4, abs(hoop_near_whole(round_ / 3e4))));
  var out_ = vec3f(0.0);
  for (var i = 0u; i < hoop.suns; i++) {
    out_ += hoop_row(HOOP_SUNS_ROW + 2u * i + 1u).xyz * (max(dot(up, hoop_row(HOOP_SUNS_ROW + 2u * i).xyz), 0.0) * plates * rib / HOOP_PI);
  }
  return out_ * hoop_row(HOOP_BACK_ROW).xyz;
}

fn hoop_slant(up: f32) -> f32 { return min(80e3 / max(abs(up), 0.02), 1.6e6); }

fn hoop_march(o: vec3f, d: vec3f, a: f32, e: f32, close: bool, seen: ptr<function, HoopSeen>, sum: ptr<function, vec3f>) {
  let thin = hoop_row(HOOP_THIN_ROW).xyz; let haze = hoop_row(HOOP_HAZE_ROW).xyz;
  var last = a;
  for (var i = 0u; i < HOOP_STEPS; i++) {
    let x = f32(i + 1u) / f32(HOOP_STEPS);
    let t = a + (e - a) * select(1.0 - pow(1.0 - x, 1.6), pow(x, 2.2), close);
    let dt = t - last;
    let q = o + d * (last + dt * 0.5);
    last = t;
    hoopSteps += 1u;
    let here = hoop_place(q);
    if (here.high < 0.0 || abs(here.along) > 0.5 * hoop.wideM) { continue; }
    let k = hoop_thick(here.high);
    let passed = *sum + k * dt * 0.5;
    *sum += k * dt;
    for (var j = 0u; j < hoop.suns; j++) {
      let way = hoop_row(HOOP_SUNS_ROW + 2u * j).xyz;
      let sun = hoop_row(HOOP_SUNS_ROW + 2u * j + 1u).xyz;
      if (hoop_meet(q, way, 1.0).met) { (*seen).light += sun * hoop_dim(passed) * thin * (k.x * 0.010 * dt); continue; }
      let c = dot(d, way);
      (*seen).light += sun * hoop_dim(passed + hoop_air(q, way)) * (thin * (k.x * (phase_cs(c, 0.0) + 0.022)) + haze * (k.y * phase_hg(c, 0.76))) * dt;
    }
  }
}

fn hoop_clear_end(o: vec3f, d: vec3f) -> f32 {
  let q = o - hoop.clearAt;
  let b = dot(q, d);
  let h = b * b - dot(q, q) + hoop.clearM * hoop.clearM;
  if (hoop.clearM <= 0.0 || h <= 0.0) { return 0.0; }
  return max(sqrt(h) - b, 0.0);
}

fn hoop_look(o: vec3f, d: vec3f, farM: f32) -> HoopSeen {
  let here = hoop_place(o);
  let inside = here.high < hoop.wallM && here.high > 0.0 && abs(here.along) < 0.5 * hoop.wideM;
  var near = 1.0;
  if (inside) { near = max(near, hoop_clear_end(o, d)); }
  let met = hoop_meet(o, d, near);
  let reached = met.met && met.t <= farM;
  let end = min(select(4.0 * hoop.radiusM, met.t, met.met), farM);
  var seen = HoopSeen(vec3f(0.0), vec3f(1.0));
  if (reached && met.part == HOOP_OUTSIDE) { return HoopSeen(hoop_outside(o + d * met.t, met.t / compose_cfg.focalPx), vec3f(0.0)); }
  var sum = vec3f(0.0);
  var from_ = 0.0;
  if (inside) { from_ = min(end, hoop_slant(dot(d, here.out_))); }
  let again = max(met.t - hoop_slant(dot(d, hoop_place(o + d * met.t).out_)), from_);
  for (var near_ = 0u; near_ < 2u; near_++) {
    let close = near_ == 0u;
    if (select(reached && again < met.t, inside, close)) { hoop_march(o, d, select(again, 0.0, close), select(met.t, from_, close), close, &seen, &sum); }
  }
  seen.through = hoop_dim(sum);
  if (reached) {
    let p = o + d * met.t;
    let mu = max(abs(dot(d, hoop_place(p).out_)), 0.03);
    seen.light += seen.through * hoop_ground(p, d, met.t / (compose_cfg.focalPx * sqrt(mu)), met.part);
    seen.through = vec3f(0.0);
  }
  return seen;
}

fn hoop_own(v: vec3f) -> vec3f { return vec3f(dot(v, hoop.axes[0]), dot(v, hoop.axes[1]), dot(v, hoop.axes[2])); }
fn hoop_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  hoop_load(bitcast<vec4u>(prim_data[primOff + 3u]).x);
  let eye = hoop_own(eyeF * prim_data[primOff + 1u].x);
  let way = hoop_own(frameRay);
  let q = eye - hoop.middle;
  let b = dot(q, way);
  let reach = length(vec2f(hoop.radiusM, 0.5 * hoop.wideM));
  let h = b * b - dot(q, q) + reach * reach;
  if (h <= 0.0) { return vec2f(1.0, 0.0); }
  let near = max(-b - sqrt(h), 0.0);
  let far = min(sqrt(h) - b, opaqueM);
  if (far <= near) { return vec2f(1.0, 0.0); }
  hoopPaths[slot] = HoopPath(eye, way, opaqueM, false);
  return vec2f(near, far);
}

fn hoop_cross(v: vec3f, first: u32) -> vec3f { return volume_store[first].xyz * v.x + volume_store[first + 1u].xyz * v.y + volume_store[first + 2u].xyz * v.z; }
fn hoop_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let path = hoopPaths[slot];
  if (path.done) { return VolumePart(vec3f(0.0), vec3f(1.0), 0u); }
  hoopPaths[slot].done = true;
  hoop_load(bitcast<vec4u>(prim_data[primOff + 3u]).x);
  let seen = hoop_look(path.eye, path.way, path.farM);
  let into = bitcast<vec4u>(prim_data[primOff + 3u]).y;
  return VolumePart(hoop_cross(seen.light, into), hoop_cross(seen.through, into) / max(hoop_cross(vec3f(1.0), into), vec3f(1e-30)), hoopSteps);
}
