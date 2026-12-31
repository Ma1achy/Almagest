// #import ./noise.wgsl
// #import ./map.wgsl
fn shore_smooth(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
struct Surf {
  heightM: f32, run: f32, way: vec2f, life: f32, fresh: f32, plume: f32, calm: f32, wet: f32, shine: f32, sheet: f32, thinM: f32, old: f32, leanM: vec2f, bedM: f32,
}
struct Breaker { n: i32, behindM: f32, ageS: f32, highM: f32, pastS: f32, size: f32 }

// source: coast/sea.rs size, waves of a sea differ in height as Rayleigh has it, and neighbours are alike
fn shore_size(map: ShoreMap, n: i32, crestM: f32) -> f32 {
  var parts = vec2f(0.0);
  for (var k = 1u; k <= 2u; k++) {
    let g = (0.55 * shore_bell(shore_hash(n - 1, i32(k), 0, map.seed), 1u) + shore_bell(shore_hash(n, i32(k), 0, map.seed), 1u)
      + 0.55 * shore_bell(shore_hash(n + 1, i32(k), 0, map.seed), 1u)) / 1.267;
    let v = 3.6 * shore_noise(vec3f(crestM / 85.0, f32(n) * 0.71, f32(k) * 3.7), map.seed + 5u);
    parts[k - 1u] = (0.86 * g + 0.5 * v) * 0.5;
  }
  return clamp(length(parts), 0.12, 1.9);
}
fn shore_late(map: ShoreMap, n: i32, crestM: f32) -> f32 {
  return clamp(0.10 * shore_bell(shore_hash(n, 9, 9, map.seed), 2u) + 0.10 * shore_noise(vec3f(crestM / 60.0, f32(n) * 0.63, 0.5), map.seed + 6u), -0.33, 0.33);
}
const SHORE_SIZES = vec4f(0.35, 0.8, 1.25, 1.8);
fn shore_pick(v: vec4f, z: f32) -> f32 {
  let i = u32(z > SHORE_SIZES[1]) + u32(z > SHORE_SIZES[2]);
  let f = clamp((z - SHORE_SIZES[i]) / (SHORE_SIZES[i + 1u] - SHORE_SIZES[i]), -0.6, 1.2);
  return v[i] + (v[i + 1u] - v[i]) * f;
}
struct Beat { wave: i32, share: f32 }
fn shore_beat(map: ShoreMap, lateS: f32) -> Beat {
  let q = map.wave - lateS / map.periodS;
  return Beat(map.waves + i32(floor(q)), fract(q));
}
fn shore_last(map: ShoreMap, beat: Beat, crestM: f32) -> i32 {
  var n = 1;
  for (var i = 0u; i < 3u; i++) {
    if (f32(n) + shore_late(map, beat.wave + n, crestM) <= beat.share) { break; }
    n--;
  }
  return beat.wave + n;
}
fn shore_wave(map: ShoreMap, l: ShorePlace, ragS: f32, beat: Beat, n: i32) -> Breaker {
  let z = shore_size(map, n, l.crestM);
  let age = (f32(beat.wave - n) + beat.share - shore_late(map, n, l.crestM)) * map.periodS;
  return Breaker(n, age * 6.2831853 / map.periodS / l.number, age, max(shore_pick(l.high, z), 0.0), shore_pick(l.past, z) + ragS, z);
}

// source: Stockdon and others 2006, set-up and swash (m)
fn shore_runup(map: ShoreMap, slope: f32, heightM: f32) -> vec2f {
  let r = sqrt(max(heightM * map.gravity * map.periodS * map.periodS / 6.2831853, 0.0));
  return vec2f(0.35 * slope * r, r * sqrt(0.563 * slope * slope + 0.004));
}
// source: coast/sea.rs wash, thrown up the slope and pulled back by gravity as in Shen and Meyer 1963: the level of the wash, how high it comes, how long it lasts
fn shore_wash(map: ShoreMap, l: ShorePlace, n: i32, ageS: f32) -> vec3f {
  let swash = shore_runup(map, l.slope, map.heightM * clamp(l.share, 0.05, 1.3)).y;
  let row = f32(n) * 1.37;
  let r = 0.5 * swash * 1.1 / 1.4 * shore_size(map, n, l.crestM)
    * (1.0 + 0.22 * shore_noise(vec3f(l.at.y / 17.0, row, l.at.x / 40.0), map.seed + 21u)
      + 0.22 * shore_noise(vec3f(l.at.y / 4.6, row, 0.4), map.seed + 22u) + 0.08 * shore_noise(vec3f(l.at.y / 1.1, row, 0.4), map.seed + 23u));
  let len = clamp(2.0 * sqrt(max(2.0 * r / map.gravity, 0.0)) / l.slope, 1.0, 2.6 * map.periodS);
  let u = ageS / len;
  let v = select(1.0 - (u - 0.44) / 0.56, u / 0.44, u < 0.44);
  return vec3f(select(-9.0, r * (1.0 - (1.0 - v) * (1.0 - v)), u >= 0.0 && u <= 1.0), r, len);
}

const SHORE_FACE = 2.4;
fn shore_bezier(t: f32, a: vec2f, b: vec2f, c: vec2f, d: vec2f, h: f32) -> vec2f {
  let u = 1.0 - t;
  return h * (u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d);
}
fn shore_falls(h: f32, gravity: f32) -> f32 { return sqrt(2.0 * h / (0.92 * gravity)); }
// source: Battjes 1974, spilling below .4 by the Iribarren number at breaking, plunging to 2, then surging
fn shore_throws(iribarren: f32) -> f32 { return shore_smooth(0.24, 0.46, iribarren) * shore_smooth(2.4, 1.7, iribarren); }
fn shore_arc(q: f32, h: f32, gravity: f32) -> vec2f { return vec2f(0.72 * sqrt(gravity * h) * q, h - 0.5 * gravity * q * q * 0.92); }
// source: coast/sea.rs face, the front of a wave from its crest to its foot: a steep front, a bore, or a lip that falls as a stone does
fn shore_face(f: f32, h: f32, s: f32, plunging: f32, gravity: f32) -> vec2f {
  let toe = vec2f(SHORE_FACE, 0.0);
  let steep = shore_bezier(f, vec2f(0.0, 1.0), vec2f(0.42, 1.0), vec2f(0.30, 0.02), toe, h);
  let bore = shore_bezier(f, vec2f(0.0, 1.0), vec2f(0.55, 1.02), vec2f(0.70, 0.02), toe, h);
  let spill = mix(steep, bore, shore_smooth(0.0, 1.4, s));
  if (plunging <= 0.0 || s <= 0.0) { return spill; }
  let si = shore_falls(h, gravity);
  let e = min(s / si, 1.0);
  let tau = e * si;
  var p: vec2f;
  if (f < 0.30) { p = shore_arc(tau * f / 0.30, h, gravity); } else if (f < 0.55) {
    let u = 1.0 - (f - 0.30) / 0.25;
    let th = h * (0.03 + 0.17 * (1.0 - u * u)) * max(shore_smooth(1.0, 0.9, u), 0.12);
    p = shore_arc(tau * u, h, gravity) - vec2f(0.35 * th * u, th);
  } else {
    p = shore_bezier((f - 0.55) / 0.45, vec2f(0.0, 0.80), vec2f(mix(0.22, -0.52, e), mix(0.62, 0.72, e)), vec2f(mix(0.32, -0.06, e), -0.05 * e), toe, h);
  }
  let thrown = mix(steep, p, shore_smooth(0.0, 0.18, e));
  return mix(spill, mix(thrown, bore, shore_smooth(si, si + 0.55, s)), plunging);
}
fn shore_sech(x: f32) -> f32 { let c = cosh(min(abs(x), 16.0)); return 1.0 / (c * c); }
fn shore_name(n: i32) -> f32 { return f32(n) * 1.37 + 0.2; }
fn shore_square(x: f32) -> f32 { return x * x; }

// source: coast/breaking.rs surf, the water of a shore at a place and a moment: the last waves that passed and the next, their fronts, foam and wash; `full` adds the foam
fn shore_surf(map: ShoreMap, place: ShorePlace, bedM: f32, smoothBedM: f32, full: bool) -> Surf {
  var l = place;
  let g = map.gravity;
  let sd = map.seed;
  let hs = map.heightM;
  let t = map.secondS;
  let rock = l.thrown > 0.0;
  let dep = select(l.deepM, -smoothBedM, smoothBedM > -0.8 || l.deepM < 0.8);
  var o: Surf;
  o.bedM = bedM;
  o.way = l.way;
  let beat = shore_beat(map, l.timeS);
  let n0 = shore_last(map, beat, l.crestM);
  let hb = max(hs * l.share, 0.05);
  let near = l.past.y > -3.0 || l.past.w > -3.0;
  o.calm = max(shore_smooth(-0.05, 0.9 * hb + 0.7, dep), 0.5 * shore_smooth(0.02, 0.3, dep))
    * (1.0 - 0.55 * shore_smooth(0.05, 0.6, l.burst) * shore_smooth(26.0, 4.0, l.lagS));
  var ws: array<Breaker, 4>;
  for (var k = 0; k < 4; k++) {
    let n = n0 + 1 - k;
    var rag = 0.0;
    if (near) {
      rag = 0.95 * shore_noise(vec3f(l.crestM / 13.0, shore_name(n), 0.3), sd + 31u);
      if (k < 2) { rag += 0.42 * shore_noise(vec3f(l.crestM / 3.7, shore_name(n), 0.3), sd + 32u) + 0.16 * shore_noise(vec3f(l.crestM / 1.3, shore_name(n), 0.3), sd + 33u); }
    }
    ws[k] = shore_wave(map, l, rag * (0.65 + 0.35 * hb), beat, n);
  }
  let gap = max(ws[1].ageS - ws[0].ageS, 0.3);
  let lengthM = 6.2831853 / l.number;
  let deff = max(l.deepM + 0.35 * hb, 0.12);
  var sum = 0.0;
  for (var k = 0; k < 2; k++) {
    var w = ws[k];
    if (w.behindM < 0.0) { w.pastS -= min(abs(w.ageS), 1.6); }
    let own = shore_smooth(1.0, 0.70, abs(w.ageS) / gap);
    var h = min(w.highM, 0.95 * (max(dep, 0.0) + 0.35 * hb) + 0.02);
    if (near) {
      h *= 1.0 + shore_smooth(-3.0, -0.5, w.pastS) * (0.34 * shore_noise(vec3f(l.crestM / 6.5, shore_name(w.n), 0.7), sd + 34u)
        + 0.16 * shore_noise(vec3f(l.crestM / 1.9, shore_name(w.n), 0.7), sd + 35u));
    }
    if (h < 1e-3) { continue; }
    let r = clamp(1.0 + w.pastS / 6.0, 0.0, 1.0);
    let wide = max(min(sqrt(deff * deff * deff / (0.75 * max(h, 0.01))), lengthM / 5.3), 0.6 * h);
    let lean = shore_smooth(0.45, 0.97, r);
    let front = mix(wide, 0.85 * h, lean);
    let bore = shore_smooth(0.4, 2.6, w.pastS);
    let back = mix(wide * (1.0 + 0.25 * lean), 0.16 * lengthM + 1.2 * h, bore);
    let u = w.behindM;
    if (u >= 0.0) {
      sum += own * h * mix(shore_sech(u / back), exp(-(u / back) * 1.25), bore * shore_smooth(0.0, 0.5 * back, u));
      continue;
    }
    let v = -u;
    let still = h * shore_sech(v / front);
    let on = shore_smooth(-1.4, -0.15, w.pastS) * shore_smooth(0.02, 0.09, h)
      * select(shore_smooth(0.03, 0.22, dep), 1.0, rock && l.wallM < 6.0 * hs)
      * select(1.0, shore_smooth(0.5 * h, 3.0 * h + 0.5, l.wallM), rock);
    if (on <= 0.0 || v > SHORE_FACE * h) {
      sum += still * own;
      continue;
    }
    let plunging = shore_throws(l.iribarren) * shore_smooth(0.15, 0.4, h);
    let f = v / (SHORE_FACE * h);
    let face = shore_face(f, h, w.pastS, plunging, g);
    let tail = h * shore_sech(SHORE_FACE * h / front);
    var z = tail + face.y * (1.0 - tail / h);
    let si = shore_falls(h, g);
    let wild = max(bore, plunging * shore_smooth(0.75 * si, 1.3 * si, w.pastS));
    var rough = 0.0;
    if (wild > 0.0) {
      let a = vec3f(l.crestM / 0.9, v / 0.7 + shore_name(w.n), t * 1.9);
      rough = 0.30 * shore_noise(a / max(h, 0.3), sd + 41u) + 0.15 * shore_noise(a * 2.3 / max(h, 0.3), sd + 42u) + 0.035 * shore_noise(a * 2.9, sd + 43u);
    }
    let rise = plunging * exp(-shore_square((w.pastS - si - 0.28) / 0.24));
    z += wild * h * f * (1.0 - f) * 2.5 * shore_noise(vec3f(l.crestM / (0.9 + 0.5 * h), shore_name(w.n), t * 0.7), sd + 45u);
    z += wild * rough * h * max(4.0 * f * (1.0 - f), 0.15)
      + rise * h * 0.55 * exp(-shore_square((f - 0.60) / 0.13)) * max(1.0 + 1.4 * shore_noise(vec3f(l.crestM / 0.8, shore_name(w.n), 0.2), sd + 44u), 0.1);
    o.run += on * (face.x - v);
    sum += mix(still, z, on) * own;
    let reach = shore_smooth(0.0, 1.6, w.pastS);
    let spilt = select(0.0, shore_smooth(1.05 * reach, 0.62 * reach, f), f < 1.05 * reach);
    let lip = plunging * shore_smooth(0.45 * si, 0.95 * si, w.pastS) * shore_smooth(0.10, 0.27, f) * shore_smooth(0.60, 0.50, f);
    let down = shore_smooth(0.8 * si, 1.15 * si, w.pastS) * shore_smooth(1.06, 0.86, f);
    let white = mix(spilt, max(lip, down), plunging) * on;
    o.life = max(o.life, 0.97 * white);
    o.fresh = max(o.fresh, white);
    o.plume = max(o.plume, white);
    o.sheet = max(o.sheet, on * plunging * shore_smooth(0.0, 0.3, w.pastS) * shore_smooth(1.35 * si, si, w.pastS));
    o.thinM = max(o.thinM, h);
  }
  let part = mix(ws[1].highM, ws[0].highM, clamp(ws[1].ageS / max(ws[1].ageS - ws[0].ageS, 0.1), 0.0, 1.0));
  let mean = part * min(0.33 + 0.10 * shore_smooth(0.0, 3.0, l.past.y), 0.42);
  let turn = 6.2831853 * (beat.share + l.timeS / map.periodS);
  let amount = 0.5 * hs * shore_smooth(0.0, 0.7, l.deepM) * 1.15
    * max(mix(shore_size(map, n0 - 1, l.crestM), shore_size(map, n0, l.crestM), clamp(ws[1].ageS / gap, 0.0, 1.0)), 0.35);
  let cap = 0.55 * max(dep, 0.05) + 0.1;
  o.heightM = sum - mean + l.setM + cap * tanh(dot(l.back, vec2f(cos(turn), sin(turn))) * amount / cap);
  let e = clamp(ws[1].ageS / map.periodS, 0.0, 1.0);
  let swing = part / max(2.0 * l.number * max(deff, 0.4), 0.2) * (shore_smooth(0.0, 0.32, e) - shore_smooth(0.25, 1.0, e))
    * select(1.0, shore_smooth(0.0, 2.5 * hs, l.wallM), rock);
  o.leanM = l.way * swing;
  let drift = vec2f(-map.way.y, map.way.x) * 0.13 * t;
  if (full) {
    let shoreward = dot(map.way, l.at);
    for (var k = 1; k < 4; k++) {
      let w = ws[k];
      if (w.pastS < -0.3 || w.ageS < 0.0) { continue; }
      let late = select(max(smoothBedM + 0.12, 0.0) / l.slope / max(0.8 * sqrt(g * hb), 1.0), 0.0, rock);
      let a = w.ageS - late;
      if (a < 0.0) { continue; }
      var strength = shore_smooth(-0.3, 1.2, w.pastS) * shore_smooth(0.28, 0.75, w.size) * shore_smooth(0.04, 0.5, hb);
      if (late > 0.0) {
        strength *= mix(1.0, shore_smooth(0.0, 1.5, a + 1.1 * shore_noise(vec3f(l.at / 1.3, shore_name(w.n)), sd + 58u)
          + 0.6 * shore_noise(vec3f(l.at / 0.4, shore_name(w.n)), sd + 59u)), shore_smooth(0.0, 0.4, late));
      }
      let tau = 2.1 + 1.6 * shore_smooth(0.0, 6.0, w.pastS);
      let life = strength * (0.50 * exp(-a) + 0.40 * exp(-a / tau) + 0.13 * exp(-a / (4.2 * tau)));
      let tear = shore_smooth(0.3, 2.6, a);
      let z = shore_name(w.n);
      let p = vec2f(l.crestM - 0.8 * a * (l.flow.y * map.way.x - l.flow.x * map.way.y), shoreward);
      let nz = shore_noise(vec3f(p.x / 9.0 + 0.5 * shore_noise(vec3f(p / 7.0, z), sd + 54u), p.y / 15.0, z), sd + 51u) * 0.85
        + 0.75 * shore_noise(vec3f(p.x / 3.6, p.y / 5.6, z), sd + 52u) + 0.55 * shore_noise(vec3f(p.x / 1.5, p.y / 2.1, z), sd + 53u);
      let patched = life * max(1.0 + 2.1 * tear * nz - 0.18 * tear, 0.0);
      if (patched > o.life) {
        o.life = patched;
        o.old = shore_smooth(0.8, 7.0, a);
      }
      o.fresh = max(o.fresh, strength * exp(-a / 0.7));
      o.plume = max(o.plume, strength * exp(-a / 5.5));
    }
    if (l.foamed > 0.02) {
      let at = l.at - o.leanM;
      let c = l.crestM - 0.13 * t;
      let v = vec3f(c / 11.0 + 0.6 * shore_noise(vec3f(c / 9.0, at.y / 9.0, 0.3), sd + 57u), dot(map.way, at) / 6.5, t / 19.0);
      let much = 0.85 * l.foamed * shore_smooth(0.05, 0.6, hb);
      let life = clamp(much * (0.22 + 0.70 * (shore_noise(v, sd + 55u) + 0.6 * shore_noise(v * vec3f(2.9, 2.7, 1.6), sd + 56u))), 0.0, 0.7);
      if (life > o.life) {
        o.life = life;
        o.old = 0.75;
      }
      o.plume = max(o.plume, 0.28 * much);
    }
  }
  o.leanM += drift;
  if (full && l.burst > 0.02 && l.lagS < 40.0) {
    let lag = max(l.lagS * (1.0 + 1.1 * shore_noise(vec3f(l.at / 2.6, 0.5), sd + 63u) + 0.6 * shore_noise(vec3f(l.at / 0.9, 0.5), sd + 64u))
      + 0.8 * shore_noise(vec3f(l.at / 1.4, 0.5), sd + 65u), 0.0);
    let q = l.burst * shore_smooth(0.0, 1.1, hs);
    let hit = shore_beat(map, l.touchedS + lag);
    let m = shore_last(map, hit, l.crestM);
    for (var k = 0; k < 2; k++) {
      let n = m - k;
      let a = (f32(hit.wave - n) + hit.share - shore_late(map, n, l.crestM)) * map.periodS;
      let strength = q * shore_size(map, n, l.crestM) * 0.95;
      let pulse = exp(-a / 2.6) * shore_smooth(-0.1, 0.5, a);
      let nz = 1.0 + 1.3 * shore_noise(vec3f(l.at / 3.4, shore_name(n)), sd + 61u) + 0.9 * shore_noise(vec3f(l.at / 1.2, shore_name(n)), sd + 62u);
      let touch = 0.97 * shore_smooth(3.4, 0.3, lag) * shore_smooth(0.10, 0.55, strength) * min(1.0 + 0.5 * min(nz, 1.0) - 0.4, 1.0);
      let life = max(clamp(strength * (0.62 + 1.2 * pulse) * exp(-lag / (5.0 + 1.6 * hs)) * nz, 0.0, 0.95), touch);
      if (life > o.life) {
        o.life = life;
        o.old = shore_smooth(1.0, 9.0, lag);
      }
      o.fresh = max(o.fresh, 0.8 * life * pulse * shore_smooth(3.0, 0.3, lag));
      o.plume = max(o.plume, min(strength * exp(-lag / 9.0), 0.9));
    }
  }
  if (rock && l.wallM < 1.2 * hs + 0.5) {
    let head = -dot(l.way, l.wall);
    let k = shore_smooth(1.2 * hs + 0.5, 0.0, l.wallM);
    let u = max(sum - mean, 0.0) * sqrt(g / max(deff, 0.5));
    o.heightM += k * (0.55 * max(head, 0.0) - 0.30 * max(-head, 0.0) - 0.22 * (1.0 - abs(head))) * min(u * u / (2.0 * g), 0.28 * hs)
      + k * 0.10 * hs * shore_smooth(0.0, 1.0, l.burst) * shore_noise(vec3f(l.at / 0.9, t * 1.5), sd + 71u);
  }
  if ((smoothBedM > -0.9 && l.slope < 0.45 && l.thrown < 0.5) || smoothBedM > -0.6) {
    o = shore_wet(map, l, ws, n0, hb, bedM, smoothBedM, full, o);
  }
  if (dep < 1.2) {
    let k = shore_smooth(1.2, 0.3, dep) * shore_smooth(0.0, 0.03, o.heightM - bedM);
    o.heightM += k * (0.0060 * shore_noise(vec3f(l.at.x / 0.42 + 1.1 * t, l.at.y / 0.75, t * 0.9), sd + 87u)
      + 0.0030 * shore_noise(vec3f(l.at.x / 0.17 + 1.9 * t, l.at.y / 0.26, t * 1.7), sd + 88u));
  }
  if (o.heightM < bedM && o.wet == 0.0) { o.wet = shore_smooth(smoothBedM + 0.01, smoothBedM - 0.3 * hs, smoothBedM - o.heightM); }
  o.life = clamp(o.life, 0.0, 1.0);
  return o;
}

// source: coast/breaking.rs surf, the wash of the last five waves over the sand: how high it stands, the foam at its hem, the lines it leaves, and how long the sand has lain bare
fn shore_wet(map: ShoreMap, l: ShorePlace, ws: array<Breaker, 4>, n0: i32, hb: f32, bedM: f32, smoothBedM: f32, full: bool, so: Surf) -> Surf {
  var o = so;
  let sd = map.seed;
  let up = shore_runup(map, l.slope, map.heightM * clamp(l.share, 0.05, 1.3)).x;
  let e = smoothBedM - up;
  let beat = shore_beat(map, l.timeS);
  var even = 0.0;
  var high = -9.0;
  var hem = 0.0;
  var away = 1e3;
  var line = 0.0;
  var thick = 0.0;
  for (var k = 0; k < 5; k++) {
    let n = n0 - k;
    let a = (f32(beat.wave - n) + beat.share - shore_late(map, n, l.crestM)) * map.periodS;
    let wash = shore_wash(map, l, n, a);
    let s = wash.x;
    let r = wash.y;
    let len = wash.z;
    high = max(high, s);
    if (s > -5.0) {
      even = max(even, s / max(r, 1e-3) * 0.5 * min(hb, 2.0) * (0.3 + 0.7 * shore_smooth(0.02, 0.12, l.slope)) * shore_size(map, n, 0.0));
      let dx = (s - e) / l.slope;
      let rise = a < 0.44 * len;
      let wide = select(0.10, 0.30 + 0.5 * r, rise);
      if (dx >= 0.0) { hem = max(hem, exp(-shore_square(dx / wide)) * select(0.35 * shore_smooth(len, 0.44 * len, a), 0.95, rise)); }
      if (dx > 0.0) {
        thick = max(thick, min(dx * dx / (9.0 * shore_square(a + 0.6)), 0.05 * max(r, 0.05) + 0.016 * dx) * shore_smooth(0.0, 1.5, a));
        let foam = (0.62 * exp(-dx / (2.0 + 5.0 * r)) + 0.22) * select(shore_smooth(1.05 * len, 0.35 * len, a), 1.0, rise);
        let nz = 1.0 + 1.5 * shore_noise(vec3f(l.at.y / 2.1, dx / 3.2, shore_name(n)), sd + 81u) + 0.8 * shore_noise(vec3f(l.at.y / 0.7, dx / 0.9, shore_name(n)), sd + 82u);
        o.life = max(o.life, clamp(foam * nz * (0.15 + 0.85 * shore_smooth(0.08, 0.9, hb)), 0.0, 0.95) * shore_smooth(0.0, 0.03, r));
        o.old = max(o.old, shore_smooth(0.2, 1.0, a / len));
      }
    }
    if (a > 0.0 && e < r) {
      let v = sqrt(max(1.0 - max(e, 0.0) / max(r, 1e-3), 0.0));
      let gone = a - len * (0.44 + 0.56 * v);
      if (gone > 0.0) { away = min(away, gone); } else if (a > len * 0.44 * (1.0 - v)) { away = 0.0; }
    }
    if (a > 0.44 * len) {
      line = max(line, exp(-shore_square((e - r) / l.slope / 0.07)) * exp(-(a - 0.44 * len) / 9.0)
        * shore_smooth(0.0, 0.6, shore_noise(vec3f(l.at.y / 0.8, shore_name(n), 0.4), sd + 83u) + 0.5));
    }
  }
  if (full) { o.leanM += l.way * shore_smooth(-0.7, 0.05, smoothBedM) * 0.62 * clamp(even, 0.0, 1.5) / max(l.slope, 0.03) * select(1.0, 0.35, l.thrown > 0.0); }
  let film = high - e;
  let level = smoothBedM + select(-0.05, max(thick, 0.004 * shore_smooth(0.0, 0.05, film)), film > 0.0);
  let d = o.heightM - level;
  o.heightM = mix(o.heightM, 0.5 * (o.heightM + level + sqrt(d * d + 0.0004)), shore_smooth(-0.55, 0.0, smoothBedM));
  o.life = max(max(o.life, hem * shore_smooth(-0.9, -0.1, smoothBedM)), 0.8 * line * shore_smooth(up * 0.6, up * 0.6 + 0.02, smoothBedM));
  o.fresh = max(o.fresh, 0.8 * hem);
  if (smoothBedM > up * 0.6) { o.plume *= shore_smooth(0.0, 0.10, thick); }
  let reach = 1.1 * 0.5 * shore_runup(map, l.slope, hb).y * (1.0 + 0.16 * shore_noise(vec3f(l.at.y / 19.0, 0.5, 0.5), sd + 84u) + 0.08 * shore_noise(vec3f(l.at.y / 5.0, 0.5, 0.5), sd + 85u));
  o.wet = shore_smooth(1.04 * reach + 0.02, 0.96 * reach, e);
  // source: coast/breaking.rs, wet sand loses its shine in 5.5 s and shingle in 1.6
  o.shine = max(select(0.0, exp(-away / mix(5.5, 1.6, l.hard)), away < 900.0), 0.30 * shore_smooth(0.55 * reach, 0.1 * reach, e));
  return o;
}
