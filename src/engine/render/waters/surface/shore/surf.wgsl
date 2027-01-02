// #import ./noise.wgsl
// #import ./look.wgsl
// #import ./known.wgsl
// #import ./map.wgsl
fn shore_smooth(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
struct Surf {
  heightM: f32, way: vec2f, life: f32, fresh: f32, plume: f32, calm: f32, wet: f32, shine: f32, old: f32, leanM: vec2f, bedM: f32,
  front: f32, facing: vec2f, awayM: f32, frontM: f32, thickM: f32, crestM: f32, under: bool, deepShare: f32, stepM: f32, mistPerM: f32, hollow: f32, slant: f32,
}
struct Breaker { n: i32, behindM: f32, ageS: f32, highM: f32, pastS: f32, size: f32 }

const SHORE_SIZES = vec4f(0.35, 0.8, 1.25, 1.8);
fn shore_pick(v: vec4f, z: f32) -> f32 {
  let i = u32(z > SHORE_SIZES[1]) + u32(z > SHORE_SIZES[2]);
  let f = clamp((z - SHORE_SIZES[i]) / (SHORE_SIZES[i + 1u] - SHORE_SIZES[i]), -0.6, 1.2);
  return v[i] + (v[i + 1u] - v[i]) * f;
}
var<private> shoreSquare: u32;
// source: OURS, what is uneven along a crest and the same over its whole front is asked for at knots a hand apart and kept: how early it breaks in long and in short patches, how much higher it stands in long and in short ones, which part of it breaks now, and how it swells
struct Torn { rag: vec2f, high: vec2f, patchS: f32, swell: f32 }
const TORN_M = 0.3;
struct TornHeld { key: vec3i, held: bool, atM: f32, ends: array<Torn, 2> }
var<private> tornKept: array<TornHeld, 4>;
fn shore_forgets() { for (var slot = 0u; slot < 4u; slot++) { tornKept[slot].held = false; } }
fn shore_torn_at(seed: u32, n: i32, crestM: f32, heightM: f32, t: f32) -> Torn {
  let row = shore_name(n);
  return Torn(
    vec2f(0.95 * shore_look(vec3f(crestM / 13.0, row, 0.3), seed + 31u), 0.42 * shore_look(vec3f(crestM / 3.7, row, 0.3), seed + 32u) + 0.16 * shore_look(vec3f(crestM / 1.3, row, 0.3), seed + 33u)),
    vec2f(0.34 * shore_look(vec3f(crestM / 6.5, row, 0.7), seed + 34u), 0.16 * shore_look(vec3f(crestM / 1.9, row, 0.7), seed + 35u)),
    1.5 * shore_look(vec3f(crestM / 7.0, row, 0.13 * t), seed + 49u) + 0.7 * shore_look(vec3f(crestM / 2.3, row, 0.2 * t), seed + 50u),
    2.5 * shore_look(vec3f(crestM / (0.9 + 0.5 * heightM), row, t * 0.7), seed + 45u));
}
fn shore_torn(map: ShoreMap, n: i32, crestM: f32) -> Torn {
  let slot = (u32(n) & 1u) + 2u * shoreSquare;
  let at = crestM / TORN_M;
  let knot = i32(floor(at));
  let key = vec3i(n, knot, i32(map.seed));
  let was = tornKept[slot];
  let same = was.held && was.key.x == n && was.key.z == key.z;
  // source: OURS, a ray that runs along a crest in long steps comes to no knot twice, so it asks for the place itself
  let strides = !same || abs(crestM - was.atM) > 0.5 * TORN_M;
  tornKept[slot].atM = crestM;
  var ends = was.ends;
  let fits = same && was.key.y == knot;
  for (var i = 0; i < 2 && !fits; i++) {
    // source: OURS, the knot between two neighbours serves both
    if (same && !strides && was.key.y == knot - 1 + 2 * i) {
      ends[i] = was.ends[1 - i];
      continue;
    }
    ends[i] = shore_torn_at(map.seed, n, select(f32(knot + i) * TORN_M, crestM, strides), map.heightM, map.secondS);
    if (strides) {
      ends[1] = ends[0];
      break;
    }
  }
  if (!fits) {
    tornKept[slot].key = select(key, vec3i(n, 2147483647, key.z), strides);
    tornKept[slot].held = true;
    tornKept[slot].ends = ends;
  }
  let f = at - f32(knot);
  let a = ends[0];
  let b = ends[1];
  return Torn(mix(a.rag, b.rag, f), mix(a.high, b.high, f), mix(a.patchS, b.patchS, f), mix(a.swell, b.swell, f));
}
fn shore_name(n: i32) -> f32 { return f32(n) * 1.37 + 0.2; }
struct Beat { wave: i32, share: f32 }
fn shore_beat(map: ShoreMap, lateS: f32) -> Beat {
  let q = map.wave - lateS / map.periodS;
  return Beat(map.waves + i32(floor(q)), fract(q));
}
fn shore_last(map: ShoreMap, beat: Beat, crestM: f32) -> i32 {
  var n = 1;
  for (var i = 0u; i < 3u; i++) {
    if (f32(n) + shore_known(map, beat.wave + n, crestM).y <= beat.share) { break; }
    n--;
  }
  return beat.wave + n;
}
fn shore_wave(map: ShoreMap, l: ShorePlace, ragS: f32, beat: Beat, n: i32) -> Breaker {
  let z = shore_known(map, n, l.crestM).x;
  let age = (f32(beat.wave - n) + beat.share - shore_known(map, n, l.crestM).y) * map.periodS;
  return Breaker(n, age * 6.2831853 / map.periodS / l.number, age, max(shore_pick(l.high, z), 0.0), shore_pick(l.past, z) + ragS, z);
}

// source: Stockdon and others 2006, set-up and swash (m)
fn shore_runup(map: ShoreMap, slope: f32, heightM: f32) -> vec2f {
  let r = sqrt(max(heightM * map.gravity * map.periodS * map.periodS / 6.2831853, 0.0));
  return vec2f(0.35 * slope * r, r * sqrt(0.563 * slope * slope + 0.004));
}
fn shore_wash_mean(map: ShoreMap, l: ShorePlace, n: i32) -> f32 {
  return 0.5 * shore_runup(map, l.slope, map.heightM * clamp(l.share, 0.05, 1.3)).y * 1.1 / 1.4 * shore_known(map, n, l.crestM).x;
}
fn shore_wash_most(map: ShoreMap, l: ShorePlace, n: i32) -> f32 { return 1.52 * shore_wash_mean(map, l, n); }
// source: coast/sea.rs wash, thrown up the slope and pulled back by gravity as in Shen and Meyer 1963: the level of the wash, how high it comes, how long it lasts
fn shore_wash(map: ShoreMap, l: ShorePlace, n: i32, ageS: f32) -> vec3f {
  let row = f32(n) * 1.37;
  let r = shore_wash_mean(map, l, n)
    * (1.0 + 0.22 * shore_look(vec3f(l.at.y / 17.0, row, l.at.x / 40.0), map.seed + 21u)
      + 0.22 * shore_look(vec3f(l.at.y / 4.6, row, 0.4), map.seed + 22u) + 0.08 * shore_look(vec3f(l.at.y / 1.1, row, 0.4), map.seed + 23u));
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
// source: MEASURED by eye on Breaking wave NOAA image.png (Commons): the lip comes down 1.16 heights of the wave before its crest, and the hollow begins a quarter of that way out
const LIP_REACH = 1.16;
const LIP_ROOT = 0.24;
const LIP_F = 0.30;
const ROOF_F = 0.55;
const HEAP_F = 0.60;
fn shore_arc(q: f32, h: f32, gravity: f32) -> vec2f { return vec2f(LIP_REACH * h * q / shore_falls(h, gravity), h - 0.5 * gravity * q * q * 0.92); }
// source: OURS, ESTIMATE, how thick a thrown sheet is `u` of its way out, in heights of the wave: a fifth at its root, a fortieth at its edge
fn shore_lip_thick(u: f32) -> f32 {
  return (0.03 + 0.19 * pow(clamp((1.0 - u) / (1.0 - LIP_ROOT), 0.0, 1.0), 1.3)) * (1.0 - 0.8 * shore_smooth(0.55, 1.0, u));
}
// source: OURS, where on the sheet a part of the front lies, from the crest out to the edge and back under it to the root
fn shore_lip_part(f: f32) -> f32 { return select(max(1.0 - (1.0 - LIP_ROOT) * (f - LIP_F) / (ROOF_F - LIP_F), LIP_ROOT), f / LIP_F, f < LIP_F); }
// source: coast/sea.rs face, the front of a wave from its crest to its foot: a steep front, a bore, or a lip that falls as a stone does over a hollow; once the lip has landed the hollow fills
fn shore_face(f: f32, h: f32, s: f32, plunging: f32, gravity: f32) -> vec2f {
  let toe = vec2f(SHORE_FACE, 0.0);
  let steep = shore_bezier(f, vec2f(0.0, 1.0), vec2f(0.42, 1.0), vec2f(0.30, 0.02), toe, 1.0);
  let bore = shore_bezier(f, vec2f(0.0, 1.0), vec2f(0.55, 1.02), vec2f(0.70, 0.02), toe, 1.0);
  let spill = mix(steep, bore, shore_smooth(0.0, 1.4, s));
  if (plunging <= 0.0 || s <= 0.0) { return h * spill; }
  let fallen = s / shore_falls(h, gravity);
  let e = min(fallen, 1.0);
  let u = shore_lip_part(f);
  let across = normalize(vec2f(2.0 * e * u, LIP_REACH));
  let sheet = vec2f(LIP_REACH * e * u, 1.0 - e * e * u * u) - across * shore_lip_thick(u) * f32(f >= LIP_F);
  let inward = -normalize(e * vec2f(LIP_REACH, -2.0 * e * u) + 0.325 * across);
  let hollow = shore_bezier(clamp((f - ROOF_F) / (1.0 - ROOF_F), 0.0, 1.0), sheet, sheet + inward * (0.10 + 0.42 * e), vec2f(0.30 - 0.22 * e, 0.02 - 0.13 * e), toe, 1.0);
  // source: OURS, a face first steepens until it stands upright and only then leans over; where the lip lands the water that it throws up makes one heap of the front, which spreads into a bore
  let over = mix(steep, select(sheet, hollow, f > ROOF_F), shore_smooth(0.1, 0.7, e));
  let g = select(mix(HEAP_F, 1.0, (f - LIP_F) / (1.0 - LIP_F)), HEAP_F * f / LIP_F, f < LIP_F);
  let heap = shore_bezier(g, vec2f(0.0, 1.0), vec2f(0.60, 1.0), vec2f(1.0, 0.30), toe, 1.0);
  let landed = mix(over, heap, shore_smooth(1.02, 1.4, fallen));
  return h * mix(spill, mix(landed, bore, shore_smooth(1.8, 3.2, fallen)), plunging);
}
fn shore_sech(x: f32) -> f32 { let c = cosh(min(abs(x), 16.0)); return 1.0 / (c * c); }
// source: OURS, a front of foam is a heap of lumps and not a cloth: they lie along its curve from crest to foot, each with a height that swells and sinks in its own time, and push the curve outward
struct Crest {
  seed: u32, wave: i32, along: f32, secondS: f32, highM: f32, pastS: f32, plunging: f32, gravity: f32,
  lumpM: f32, swellM: f32, tornM: f32, reachM: f32, tailM: f32, on: f32, backM: f32, edgeS: f32, evenM: f32, windOutM: f32,
}
const SHORE_CURVE = 24u;
const SHORE_LUMPS = 16u;
// source: OURS, each row of lumps begins at a place of its own along the crest and keeps its two nearest, for a ray that nears a front asks for the same ones at every step
struct LumpRow { key: vec4i, held: bool, two: vec2f }
var<private> lumpRows: array<LumpRow, 26>;
fn shore_lump_row(c: Crest, first: u32, rows: u32, knot: i32, across: f32) -> f32 {
  let at = c.along * across + 0.618 * f32(knot);
  let cell = i32(floor(at));
  let key = vec4i(c.wave, cell, i32(c.seed), knot);
  let slot = first + u32(knot);
  if (!lumpRows[slot].held || any(lumpRows[slot].key != key)) {
    var two = vec2f(0.0);
    for (var j = 0; j < 2; j++) {
      let h = shore_hash(cell + j, knot, c.wave, c.seed + rows);
      two[j] = sin(6.2831853 * shore_bit(h, 1u) + c.secondS * (1.2 + 2.6 * shore_bit(h, 2u)));
    }
    lumpRows[slot] = LumpRow(key, true, two);
  }
  return mix(lumpRows[slot].two.x, lumpRows[slot].two.y, shore_smooth(0.0, 1.0, at - f32(cell)));
}
fn shore_lumps_of(c: Crest, f: f32, first: u32, rows: u32, across: f32) -> f32 {
  let row = f * f32(rows);
  let low = i32(floor(row));
  let up = shore_smooth(0.0, 1.0, row - f32(low));
  let below = shore_lump_row(c, first, rows, low, across);
  if (up <= 0.0) { return below; }
  return mix(below, shore_lump_row(c, first, rows, low + 1, across), up);
}
fn shore_lump(c: Crest, f: f32) -> f32 {
  let much = c.lumpM * shore_smooth(1.0, 0.8, f) * shore_smooth(0.0, 0.12, f);
  if (much <= 0.0) { return 0.0; }
  return much * (shore_lumps_of(c, f, 0u, SHORE_LUMPS / 2u, 1.0) + 0.4 * shore_lumps_of(c, f, SHORE_LUMPS / 2u + 1u, SHORE_LUMPS, 2.1));
}
fn shore_point(c: Crest, f: f32) -> vec2f {
  // source: OURS, only the lip knows the moment at which its own hand of water was thrown, the face under it runs on smooth
  var p = shore_face(f, c.highM, c.pastS + c.edgeS * shore_smooth(0.05, 0.28, f) * shore_smooth(0.52, 0.34, f), c.plunging, c.gravity);
  if (c.lumpM > 0.0) { p += vec2f(0.75, 0.65) * shore_lump(c, f); }
  p.y += c.swellM * f * (1.0 - f);
  return vec2f(p.x, mix(c.highM * shore_sech(max(p.x, 0.0) / c.reachM), c.tailM + p.y * (1.0 - c.tailM / c.highM), c.on));
}
// source: OURS, where a place `q` lies to the front of a wave, before the crest and over the still water: how far from its curve, whether inside the water, which part of the curve is nearest and how that faces; and the highest water over the place
struct Met { topM: f32, awayM: f32, f: f32, facing: vec2f, inside: bool }
fn shore_meet(q: vec2f, c: Crest) -> Met {
  var o = Met(select(-1e9, c.backM, q.x < 0.0), 1e9, 0.0, vec2f(0.0, 1.0), q.x < 0.0 && q.y < c.backM);
  var topF = 0.0;
  var before = vec2f(0.0);
  // source: OURS, the two last of the places asked for lie to both sides of the nearest and tell how the front faces there
  for (var i = 0u; i <= SHORE_CURVE + 2u; i++) {
    if (i == SHORE_CURVE + 1u && q.y > 1e8) { o.f = topF; }
    let aside = select(-0.03, 0.03, i == SHORE_CURVE + 2u);
    let next = shore_point(c, select(f32(i) / f32(SHORE_CURVE), clamp(o.f + aside, 0.0, 1.0), i > SHORE_CURVE));
    let way = next - before;
    if (i == SHORE_CURVE + 2u) { o.facing = vec2f(-way.y, way.x) / max(length(way), 1e-6); }
    if (i > 0u && i <= SHORE_CURVE) {
      if ((before.x <= q.x) != (next.x <= q.x)) {
        let t = (q.x - before.x) / way.x;
        let z = before.y + way.y * t;
        if (z > q.y) { o.inside = !o.inside; }
        if (z > o.topM) {
          o.topM = z;
          topF = (f32(i) - 1.0 + t) / f32(SHORE_CURVE);
        }
      }
      let t = clamp(dot(q - before, way) / max(dot(way, way), 1e-9), 0.0, 1.0);
      let away = length(q - before - way * t);
      if (away < o.awayM) {
        o.awayM = away;
        o.f = (f32(i) - 1.0 + t) / f32(SHORE_CURVE);
      }
    }
    before = next;
  }
  if (o.topM < -1e8) { o.topM = select(c.highM, 0.0, q.x > 0.5 * SHORE_FACE * c.highM); }
  return o;
}
// source: OURS, ESTIMATE, the jet of a plunging wave throws up a second one where it lands, that goes up to some three quarters of the wave and on at half its speed, for as long as the sheet still falls, each hand of the crest as high as it was hit
struct Splash { awayM: f32, wideM: f32, much: f32, facing: vec2f }
fn shore_splash(q: vec2f, c: Crest, hand: f32, lead: f32) -> Splash {
  let falls = shore_falls(c.highM, c.gravity);
  let s = c.pastS - falls;
  let lastS = 2.6 * falls;
  if (c.plunging < 0.3 || s <= 0.0 || s >= lastS) { return Splash(1e9, 1.0, 0.0, vec2f(0.0, 1.0)); }
  // source: OURS, ESTIMATE, drops in the air take up a third of the wind against which they are thrown
  let ahead = max(0.55 * lead * sqrt(c.gravity * c.highM) - 0.33 * c.windOutM, 0.2 * sqrt(c.gravity * c.highM));
  let up = sqrt(1.1 * c.gravity * c.highM * hand);
  let landsM = shore_arc(falls, c.highM, c.gravity).x;
  let a = clamp((q.x - landsM) / ahead, max(s - 0.6 * falls, 0.0), s);
  let way = vec2f(ahead, up - c.gravity * a);
  let off = q - vec2f(landsM + ahead * a, up * a - 0.5 * c.gravity * a * a);
  let long = length(way);
  // source: OURS, what is thrown rises no higher than its haste lets it
  let over = max(q.y - up * up / (2.0 * c.gravity), 0.0);
  // source: OURS, the further a drop has flown, the more air lies between it and the next
  let apart = 1.0 / (1.0 + 2.5 * shore_square(a / falls));
  return Splash(max(length(vec2f(off.x, off.y * ahead / long)), over), c.highM * (0.05 + 0.3 * a / falls), apart * c.plunging * shore_smooth(0.0, 0.1, s) * shore_smooth(lastS, 0.55 * lastS, s),
    select(1.0, -1.0, off.y < 0.0) * vec2f(-way.y, way.x) / long);
}
// source: OURS, ESTIMATE, water that is drawn up a face and over its lip is rippled by the wind and by its own haste; the ripples ride with it and are drawn out along its way, the smaller the less: how far they turn the face along its curve and along the crest, in radians
fn shore_ribs(c: Crest, crestM: f32, f: f32) -> vec2f {
  let wayM = c.highM * select(3.6 * (1.0 - f), 5.0 * f, f < LIP_F) - c.pastS * sqrt(c.gravity * c.highM);
  var turn = vec2f(0.0);
  // source: OURS, patterns are counted along a shore by the height of its sea, which is one number, and never by that of a wave: a place lies thousands of metres along, so a hair of height would move them by metres
  // source: OURS, ESTIMATE, a wind ripples water in lengths of its own, from half a metre down to a hand's breadth and a finger's, however high the wave is
  var wideM = min(0.30 * c.evenM, 0.42);
  var much = vec2f(0.10, 0.16);
  for (var i = 0u; i < 4u; i++) {
    turn += much * shore_smooth(1.5, 5.0, wideM / shoreFootM) * shore_grain(vec3f(crestM / wideM, wayM / (wideM * (4.0 - f32(i))), shore_name(c.wave) + 2.7 * f32(i))).zw;
    wideM *= 0.36;
    much *= 1.45;
  }
  // source: OURS, on the flat foot of a wave the water lies as it lay
  return turn * shore_smooth(0.9, 0.6, f);
}
fn shore_square(x: f32) -> f32 { return x * x; }

// source: OURS, the height over the mean sea at which a place of the shore is asked, for under a lip there is air between two waters
var<private> shoreRayM: f32 = 1e9;
var<private> shoreFootM: f32 = 0.05;
// source: OURS, a ray that still looks for the water passes over what moves it by millimetres
var<private> shoreSeeks: bool;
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
  var torn: array<Torn, 2>;
  // source: OURS, a ray that only looks for the water asks for the two waves that it can meet; those before them have left nothing but foam
  for (var k = 0; k < select(2, 4, full); k++) {
    let n = n0 + 1 - k;
    var rag = 0.0;
    if (near) {
      if (k < 2) {
        torn[k] = shore_torn(map, n, l.crestM);
        rag = torn[k].rag.x + (1.0 - 0.7 * shore_throws(l.iribarren)) * torn[k].rag.y;
      } else { rag = 0.95 * shore_look(vec3f(l.crestM / 13.0, shore_name(n), 0.3), sd + 31u); }
    }
    // source: OURS, over a steep bed a wave breaks as it runs along the shore, all at once over tens of metres, so that its sheet stands as a tube; over a flat one it crumbles in patches
    ws[k] = shore_wave(map, l, rag * (0.65 + 0.35 * hb) * (1.0 - 0.8 * shore_throws(l.iribarren)), beat, n);
  }
  let gap = max(ws[1].ageS - ws[0].ageS, 0.3);
  let lengthM = 6.2831853 / l.number;
  let deff = max(l.deepM + 0.35 * hb, 0.12);
  var sum = 0.0;
  var crest: Crest;
  var crestOwn = 0.0;
  var crestV = 0.0;
  o.frontM = 1e9;
  for (var k = 0; k < 2; k++) {
    var w = ws[k];
    if (w.behindM < 0.0) { w.pastS -= min(abs(w.ageS), 1.6); }
    let own = shore_smooth(1.0, 0.70, abs(w.ageS) / gap);
    var h = min(w.highM, 0.95 * (max(dep, 0.0) + 0.35 * hb) + 0.02);
    if (near) {
      h *= 1.0 + shore_smooth(-3.0, -0.5, w.pastS) * (torn[k].high.x + (1.0 - 0.8 * shore_throws(l.iribarren)) * torn[k].high.y);
    }
    if (h < 1e-3) { continue; }
    let r = clamp(1.0 + w.pastS / 6.0, 0.0, 1.0);
    let wide = max(min(sqrt(deff * deff * deff / (0.75 * max(h, 0.01))), lengthM / 5.3), 0.6 * h);
    let lean = shore_smooth(0.45, 0.97, r);
    let reachM = mix(wide, 0.85 * h, lean);
    let bore = shore_smooth(0.4, 2.6, w.pastS);
    let back = mix(wide * (1.0 + 0.25 * lean), 0.16 * lengthM + 1.2 * h, bore);
    let u = w.behindM;
    let v = -u;
    let over = shore_throws(l.iribarren) * shore_smooth(0.15, 0.4, h);
    if (u >= 0.0) {
      let z = h * mix(shore_sech(u / back), exp(-(u / back) * 1.25), bore * shore_smooth(0.0, 0.5 * back, u));
      // source: OURS, the hollow under a lip reaches in behind its crest
      if (over > 0.3 && u < 0.6 * h && w.pastS > 0.0 && own > 0.9) {
        crest = Crest(sd, w.n, l.crestM, t, h, w.pastS, over, g, 0.0, 0.0, 0.0, reachM, h * shore_sech(SHORE_FACE * h / reachM), 1.0, z, 0.0, max(hs, 0.3), map.windOutM);
        crestOwn = own;
        crestV = v;
        o.frontM = 0.0;
      } else { sum += own * z; }
      continue;
    }
    let still = h * shore_sech(v / reachM);
    let on = shore_smooth(-1.4, -0.15, w.pastS) * shore_smooth(0.02, 0.09, h)
      * select(shore_smooth(0.03, 0.22, dep), 1.0, rock && l.wallM < 6.0 * hs)
      * select(1.0, shore_smooth(0.5 * h, 3.0 * h + 0.5, l.wallM), rock);
    if (w.pastS > -1.4) { o.frontM = min(o.frontM, max(v - SHORE_FACE * h, 0.0)); }
    if (on <= 0.0 || v > SHORE_FACE * h || crestOwn * crest.on > own * on) {
      sum += still * own;
      continue;
    }
    let si = shore_falls(h, g);
    let wild = max(bore, over * shore_smooth(1.0 * si, 1.7 * si, w.pastS));
    let rise = over * exp(-shore_square((w.pastS - si - 0.28) / 0.24));
    if (crestOwn > 0.0) { sum += crestOwn * crest.backM; }
    // source: OURS, the edge of a thrown sheet is torn, for each hand of it was thrown at a moment of its own
    var pastS = w.pastS;
    var edgeS = 0.0;
    if (over > 0.3 && pastS > 0.0 && pastS < 1.4 * si) { edgeS = max(si * (0.22 * shore_look(vec3f(l.crestM / 1.7, shore_name(w.n), 0.9), sd + 46u) + 0.10 * shore_look(vec3f(l.crestM / 0.41, shore_name(w.n), 0.9), sd + 44u) + 0.07 * shore_look(vec3f(l.crestM / 0.13, shore_name(w.n), 0.9), sd + 43u)), 0.001 - pastS); }
    // source: OURS, over a flat bed a crest breaks in patches of some metres, each at a moment of its own, and between them it runs on dark for a while
    if (over < 0.3) { pastS += (1.0 - over) * torn[k].patchS; }
    // source: OURS, lumps are counted by the height of the sea and not of the wave, or far along a shore a hair of height would move them by metres
    crest = Crest(sd + 41u, w.n, l.crestM / (0.34 * max(hs, 0.3)), t, h, pastS, over, g, mix(0.19, 0.13, over) * h * wild,
      wild * h * torn[k].swell,
      h * (0.26 * wild + 0.25 * rise),
      reachM, h * shore_sech(SHORE_FACE * h / reachM), on, h, edgeS, max(hs, 0.3), map.windOutM);
    crestOwn = own;
    crestV = v;
  }
  let part = mix(ws[1].highM, ws[0].highM, clamp(ws[1].ageS / max(ws[1].ageS - ws[0].ageS, 0.1), 0.0, 1.0));
  let mean = part * min(0.33 + 0.10 * shore_smooth(0.0, 3.0, l.past.y), 0.42);
  let turn = 6.2831853 * (beat.share + l.timeS / map.periodS);
  let amount = 0.5 * hs * shore_smooth(0.0, 0.7, l.deepM) * 1.15
    * max(mix(shore_known(map, n0 - 1, l.crestM).x, shore_known(map, n0, l.crestM).x, clamp(ws[1].ageS / gap, 0.0, 1.0)), 0.35);
  let cap = 0.55 * max(dep, 0.05) + 0.1;
  let restM = l.setM - mean + cap * tanh(dot(l.back, vec2f(cos(turn), sin(turn))) * amount / cap);
  var met: Met;
  var asked = 0.0;
  var white = 0.0;
  var broken = 0.0;
  o.thickM = 3.0;
  var riddenM = 0.0;
  if (crestOwn > 0.0) {
    asked = shoreRayM - restM - sum;
    met = shore_meet(vec2f(crestV, asked), crest);
    sum += crestOwn * met.topM;
    let c = crest;
    let f = met.f;
    let si = shore_falls(c.highM, g);
    o.front = c.on;
    o.crestM = c.highM;
    o.facing = met.facing;
    let reach = shore_smooth(0.0, 1.6, c.pastS);
    // source: OURS, foam that lay before a wave is drawn up its face by the length of the curve, not by the way over the ground, or an upright face would stretch it into bands; the curve is 2.7 heights long where the front stands steep and 3.6 round a hollow
    riddenM = c.on * f32(crestV >= 0.0) * c.highM * (crestV / c.highM - SHORE_FACE + (1.0 - f) * mix(2.7, 3.6, c.plunging * shore_smooth(0.1, 0.7, c.pastS / si)));
    let nears = full || abs(met.awayM) < 1.6 * c.tornM;
    // source: OURS, a crest that spills is not white all along: where it has just run into deeper water it stands dark between two that break, and its foam hangs down in tongues
    var tongues = 0.0;
    if (nears) { tongues = 0.45 * shore_look(vec3f(l.crestM / 5.2, shore_name(c.wave), 0.11 * t), sd + 38u) + 0.4 * shore_look(vec3f(l.crestM / 1.1, 0.8 * f + shore_name(c.wave), 0.4 * t), sd + 39u); }
    let spilt = select(0.0, shore_smooth(1.05 * reach, 0.62 * reach, f - tongues), f - tongues < 1.05 * reach) * shore_smooth(-0.30, -0.12, tongues);
    var threads = 1.0;
    let edge = shore_smooth(0.18, 0.28, f) * shore_smooth(0.44, 0.33, f);
    // source: OURS, a sheet is drawn into threads as it falls: clear water between white ones, and white all over at its edge
    if (full && c.plunging > 0.3 && f < 0.58) {
      // source: OURS, a thread is the water that left the crest at one moment after another, so it runs out with the sheet
      // source: OURS, threads stand now close, now wide, and lean into one another as they fall
      let asideM = 0.30 * shore_look(vec3f(l.crestM / 1.1, 1.7 * f, 0.9), sd + 37u) + 0.11 * shore_look(vec3f(l.crestM / 0.37, 2.9 * f, 0.9), sd + 60u);
      let at = vec3f((l.crestM + asideM) / 0.19, 2.5 * (c.pastS - min(c.pastS, si) * shore_lip_part(f)) + shore_name(c.wave), 0.4);
      threads = shore_smooth(0.42 - 0.5 * edge, 0.95 - 0.5 * edge, 0.5 + 0.8 * shore_look(at, sd + 47u) + 0.4 * shore_look(at * vec3f(2.3, 1.4, 1.0), sd + 48u));
    }
    let falls = c.plunging * shore_smooth(0.45 * si, 0.95 * si, c.pastS);
    let lip = threads * falls * shore_smooth(0.10, 0.27, f) * shore_smooth(0.60, 0.50, f);
    // source: OURS, the foam begins where the lip lands and runs up both its sides from there, so the hollow stands clear until then
    let whiteF = 1.5 * (c.pastS / si - 1.0);
    let down = shore_smooth(whiteF, whiteF - 0.35, abs(f - LIP_F)) * f32(c.pastS > si) * shore_smooth(1.0, 0.72, f + 0.25 * shore_look(vec3f(l.crestM / (0.4 * c.evenM), shore_name(c.wave), 0.8 * t), sd + 40u));
    broken = mix(spilt, max(falls * edge, down), c.plunging) * c.on;
    // source: OURS, the roof of a hollow that foam has filled is no face: a heap of drops is lit from the outside in, so there it faces away from the wave's middle, and its lumps keep their own faces
    let outward = normalize(vec2f(crestV, asked + c.highM));
    o.facing = normalize(mix(met.facing, outward, broken * mix(0.2, 0.95, shore_smooth(0.75, 0.2, dot(met.facing, outward)))));
    if (full) {
      let ribs = shore_ribs(c, l.crestM, f) * (1.0 - broken);
      let turn = ribs.x;
      o.slant = ribs.y;
      o.facing = vec2f(o.facing.x - turn * o.facing.y, o.facing.y + turn * o.facing.x) / sqrt(1.0 + turn * turn);
    }
    white = select(mix(spilt, max(lip, down), c.plunging) * c.on, 0.0, crestV < 0.0 && f <= 0.0);
    o.life = 0.97 * white;
    o.fresh = white;
    o.plume = white;
    // source: OURS, the lip is as thick as its sheet, and the crest it hangs from is no lip
    let thrown = c.plunging * shore_smooth(0.3 * si, 0.7 * si, c.pastS) * shore_smooth(0.78, 0.46, f) * shore_smooth(0.0, 0.3 * LIP_F, f);
    // source: OURS, a wave is as thick behind its face as the hump of a solitary wave is wide at that height, so light comes through near its crest
    let part = clamp((c.backM * f32(crestV < 0.0) + asked * f32(crestV >= 0.0)) / c.highM, 0.02, 1.0);
    o.thickM = mix(min(1.2 * c.reachM * sqrt(1.0 / part - 1.0) + 0.1 * c.highM, 3.0), c.highM * shore_lip_thick(shore_lip_part(f)), thrown);
    // source: OURS, the other side of the sheet is rippled as this one is, and where it bulges the light comes a longer way
    if (full && thrown > 0.0) { o.thickM *= clamp(1.0 + 3.0 * thrown * shore_ribs(c, l.crestM + 31.0, f).x, 0.35, 2.2); }
  }
  o.heightM = sum + restM;
  let crestedM = o.heightM;
  let e = clamp(ws[1].ageS / map.periodS, 0.0, 1.0);
  let swing = part / max(2.0 * l.number * max(deff, 0.4), 0.2) * (shore_smooth(0.0, 0.32, e) - shore_smooth(0.25, 1.0, e))
    * select(1.0, shore_smooth(0.0, 2.5 * hs, l.wallM), rock);
  o.leanM = l.way * (swing + riddenM);
  let drift = vec2f(-map.way.y, map.way.x) * 0.13 * t;
  if (full) {
    let shoreward = dot(map.way, l.at) - riddenM;
    for (var k = 1; k < 4; k++) {
      let w = ws[k];
      if (w.pastS < -0.3 || w.ageS < 0.0) { continue; }
      let late = select(max(smoothBedM + 0.12, 0.0) / l.slope / max(0.8 * sqrt(g * hb), 1.0), 0.0, rock);
      let a = w.ageS - late;
      if (a < 0.0) { continue; }
      var strength = shore_smooth(-0.3, 1.2, w.pastS) * shore_smooth(0.28, 0.75, w.size) * shore_smooth(0.04, 0.5, hb);
      if (late > 0.0) {
        strength *= mix(1.0, shore_smooth(0.0, 1.5, a + 1.1 * shore_look(vec3f(l.at / 1.3, shore_name(w.n)), sd + 58u)
          + 0.6 * shore_look(vec3f(l.at / 0.4, shore_name(w.n)), sd + 59u)), shore_smooth(0.0, 0.4, late));
      }
      let tau = 2.1 + 1.6 * shore_smooth(0.0, 6.0, w.pastS);
      let life = strength * (0.50 * exp(-a) + 0.40 * exp(-a / tau) + 0.13 * exp(-a / (4.2 * tau)));
      let tear = shore_smooth(0.3, 2.6, a);
      let z = shore_name(w.n);
      let p = vec2f(l.crestM - 0.8 * a * (l.flow.y * map.way.x - l.flow.x * map.way.y), shoreward);
      let nz = shore_look(vec3f(p.x / 9.0 + 0.5 * shore_look(vec3f(p / 7.0, z), sd + 54u), p.y / 15.0, z), sd + 51u) * 0.85
        + 0.75 * shore_look(vec3f(p.x / 3.6, p.y / 5.6, z), sd + 52u) + 0.55 * shore_look(vec3f(p.x / 1.5, p.y / 2.1, z), sd + 53u);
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
      let v = vec3f(c / 11.0 + 0.6 * shore_look(vec3f(c / 9.0, at.y / 9.0, 0.3), sd + 57u), dot(map.way, at) / 6.5, t / 19.0);
      let much = 0.85 * l.foamed * shore_smooth(0.05, 0.6, hb);
      let life = clamp(much * (0.22 + 0.70 * (shore_look(v, sd + 55u) + 0.6 * shore_look(v * vec3f(2.9, 2.7, 1.6), sd + 56u))), 0.0, 0.7);
      if (life > o.life) {
        o.life = life;
        o.old = 0.75;
      }
      o.plume = max(o.plume, 0.28 * much);
    }
  }
  o.leanM += drift;
  if (full && l.burst > 0.02 && l.lagS < 40.0) {
    let lag = max(l.lagS * (1.0 + 1.1 * shore_look(vec3f(l.at / 2.6, 0.5), sd + 63u) + 0.6 * shore_look(vec3f(l.at / 0.9, 0.5), sd + 64u))
      + 0.8 * shore_look(vec3f(l.at / 1.4, 0.5), sd + 65u), 0.0);
    let q = l.burst * shore_smooth(0.0, 1.1, hs);
    let hit = shore_beat(map, l.touchedS + lag);
    let m = shore_last(map, hit, l.crestM);
    for (var k = 0; k < 2; k++) {
      let n = m - k;
      let a = (f32(hit.wave - n) + hit.share - shore_known(map, n, l.crestM).y) * map.periodS;
      let strength = q * shore_known(map, n, l.crestM).x * 0.95;
      let pulse = exp(-a / 2.6) * shore_smooth(-0.1, 0.5, a);
      let nz = 1.0 + 1.3 * shore_look(vec3f(l.at / 3.4, shore_name(n)), sd + 61u) + 0.9 * shore_look(vec3f(l.at / 1.2, shore_name(n)), sd + 62u);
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
      + k * 0.10 * hs * shore_smooth(0.0, 1.0, l.burst) * shore_look(vec3f(l.at / 0.9, t * 1.5), sd + 71u);
  }
  // source: OURS, no wash stands higher over its sand than the waves of its sea
  let overSand = full || (shoreRayM < smoothBedM + max(hs, 0.3) && smoothBedM > -0.55);
  if (overSand && ((smoothBedM > -0.9 && l.slope < 0.45 && l.thrown < 0.5) || smoothBedM > -0.6)) {
    o = shore_wet(map, l, n0, hb, bedM, smoothBedM, full, o);
  }
  if (dep < 1.2 && !shoreSeeks) {
    let k = shore_smooth(1.2, 0.3, dep) * shore_smooth(0.0, 0.03, o.heightM - bedM);
    o.heightM += k * (0.0060 * shore_look(vec3f(l.at.x / 0.42 + 1.1 * t, l.at.y / 0.75, t * 0.9), sd + 87u)
      + 0.0030 * shore_look(vec3f(l.at.x / 0.17 + 1.9 * t, l.at.y / 0.26, t * 1.7), sd + 88u));
  }
  if (o.heightM < bedM && o.wet == 0.0) { o.wet = shore_smooth(smoothBedM + 0.01, smoothBedM - 0.3 * hs, smoothBedM - o.heightM); }
  o.life = clamp(o.life, 0.0, 1.0);
  o.under = shoreRayM <= o.heightM;
  o.awayM = 1e9;
  if (crestOwn > 0.0) {
    // source: OURS, over the sand the wash can stand higher than the foot of the front
    o.under = met.inside || (o.under && o.heightM > crestedM + 0.004);
    o.awayM = select(met.awayM, -met.awayM, met.inside);
    o.stepM = max(o.awayM, 0.0);
    // source: OURS, white water is dense within a hand of its rim, so a ray meets it as a surface: the curve of the front pushed out and in by clots of every size down to what a pixel sees, each living its own time; about it hangs a veil of drops too small and too quick to be seen each by itself, which thins outward and only dims
    let tornM = crest.tornM * broken * shore_smooth(SHORE_FACE, 0.78 * SHORE_FACE, crestV / crest.highM) * mix(0.35, 1.0, shore_smooth(0.0, 0.25, met.f));
    // source: OURS, how torn a front is, is asked only where its mist can reach, so a ray from further off stops at the rim of it
    if (!full && o.awayM >= 1.6 * crest.tornM) { o.stepM = o.awayM - 1.5 * crest.tornM; } else if (tornM > 0.02 * crest.highM) {
      let curveM = o.awayM;
      o.under = curveM < -1.5 * tornM;
      o.stepM = max(curveM - 1.5 * tornM, 0.3 * tornM);
      if (abs(curveM) < 1.6 * tornM) {
        // source: OURS, clots are as wide as high and are counted by their place and not along the curve, which folds while a hollow fills
        let at = vec3f(l.crestM, crestV, asked) / (0.42 * crest.evenM) + vec3f(0.0, shore_name(crest.wave), 0.5 * t);
        let fineM = 0.42 * crest.evenM / 2.9;
        let torn = 0.85 * shore_grain(at).x + 0.4 * shore_grain(at * 2.9 + vec3f(0.0, 0.0, 0.8 * t)).y * shore_smooth(2.0, 6.0, fineM / shoreFootM)
          + 0.25 * shore_grain(at * 8.4 + vec3f(0.3, 0.0, 1.1 * t)).z * shore_smooth(2.0, 6.0, fineM / (2.9 * shoreFootM));
        let deep = -curveM / tornM;
        let field = deep + 1.2 * torn - 0.2;
        o.under = field > 0.0;
        o.awayM = -0.6 * field * tornM;
        o.hollow = clamp(-deep, -1.0, 1.0);
        o.deepShare = clamp(field, -1.0, 1.0);
        // source: OURS, ESTIMATE, a hand's depth of the veil hides a third of the clots behind it
        let veil = shore_smooth(-1.0, 0.1, field);
        o.mistPerM = 0.4 * veil * veil / tornM;
        o.stepM = max(0.9 * o.awayM, 0.06 * tornM);
      }
    }
    let q = vec2f(crestV, asked);
    // source: OURS, ESTIMATE, the wind and the haste of the throw tear drops off a lip all along its edge, a hand deep at first and a sixth of the wave when it lands; they stand in thin wisps along their way, with clear air between them
    let fallen = crest.pastS / shore_falls(crest.highM, g);
    let smokeM = crest.highM * crest.plunging * (0.04 + 0.12 * shore_smooth(0.3, 1.0, fallen)) * (1.0 + 0.12 * max(crest.windOutM, 0.0)) * shore_smooth(0.15, 0.35, fallen) * shore_smooth(1.9, 1.1, fallen);
    if (!full && smokeM > 0.01 * crest.highM && !o.under) {
      let outM = max(met.awayM, 0.0);
      // source: OURS, ESTIMATE, a wind off the land stands a lip up longer and blows its drops back over the crest, as a plume that sinks behind it
      let blown = clamp(crest.windOutM / 12.0, 0.0, 1.0);
      let behind = blown * f32(crestV <= 0.0) * shore_smooth(0.0, 0.1, outM / crest.highM) * shore_smooth(0.6, 0.2, -crestV / crest.highM);
      let along = max(shore_smooth(0.14 - 0.12 * blown, 0.29, met.f) * shore_smooth(0.36, 0.31, met.f), behind);
      // source: OURS, off the lip no drops hang at the front, so a ray there need not go by hand's breadths
      o.stepM = min(o.stepM, max(0.8 * (outM - smokeM), select(0.5 * outM, 0.2 * smokeM, along > 0.0)));
      if (outM < smokeM && along > 0.0) {
        let thrownS = crest.pastS - min(crest.pastS, shore_falls(crest.highM, g)) * shore_lip_part(met.f);
        // source: OURS, wisps wander as they fly, or the even cells of their pattern would show as a comb
        let wanderM = 0.5 * shore_look(vec3f(l.crestM / 0.9, 2.0 * thrownS, outM / 0.5), sd + 37u) + 0.16 * shore_look(vec3f(l.crestM / 0.23, 5.0 * thrownS, outM / 0.2), sd + 60u);
        let wisps = shore_grain(vec3f((l.crestM + wanderM) / (0.05 * crest.evenM), 5.0 * thrownS, outM / (0.10 * crest.evenM) + shore_name(crest.wave))).x
          + 0.7 * shore_grain(vec3f((l.crestM + 1.7 * wanderM) / (0.017 * crest.evenM), 13.0 * thrownS, outM / (0.035 * crest.evenM))).y;
        let left = 1.0 - outM / smokeM;
        let dense = shore_smooth(0.55, 1.25, 0.9 * left + 1.1 * wisps);
        o.mistPerM += 2.0 * along * dense / smokeM;
        o.deepShare = max(o.deepShare, -0.3);
      }
    }
    if (!full && crest.plunging >= 0.3 && crest.pastS > 0.0 && !o.under) {
      let splash = shore_splash(q, crest, clamp(0.55 + 1.5 * shore_look(vec3f(l.crestM / (0.35 * crest.evenM), shore_name(crest.wave), 0.6), sd + 42u), 0.08, 1.4), clamp(1.0 + 1.3 * shore_look(vec3f(l.crestM / (0.22 * crest.evenM), shore_name(crest.wave), 2.6), sd + 36u), 0.3, 1.9));
      if (splash.much > 0.0) {
        o.stepM = min(o.stepM, max(0.7 * (splash.awayM - 1.5 * splash.wideM), 0.4 * splash.wideM));
        if (splash.awayM < 1.5 * splash.wideM) {
          // source: OURS, ESTIMATE, the drops fly apart as they rise: clots at the foot, threads and single wisps with air between them further up
          let at = vec3f(l.crestM, crestV, asked - 3.0 * t) / crest.evenM + vec3f(0.0, shore_name(crest.wave), 0.0);
          let torn = shore_grain(at / 0.13).x + 0.8 * shore_grain(at / 0.041).y;
          let thick = shore_smooth(0.35, 1.25, 1.0 - splash.awayM / (1.5 * splash.wideM) + 0.9 * torn);
          let perM = 0.9 * splash.much * thick / splash.wideM;
          if (perM > o.mistPerM) {
            o.facing = splash.facing;
            o.deepShare = 0.6 * thick - 0.6;
          }
          o.mistPerM += perM;
        }
      }
    }
  }
  return o;
}

// source: coast/breaking.rs surf, the wash of the last five waves over the sand: how high it stands, the foam at its hem, the lines it leaves, and how long the sand has lain bare
fn shore_wet(map: ShoreMap, l: ShorePlace, n0: i32, hb: f32, bedM: f32, smoothBedM: f32, full: bool, so: Surf) -> Surf {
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
    let a = (f32(beat.wave - n) + beat.share - shore_known(map, n, l.crestM).y) * map.periodS;
    // source: OURS, a ray that only looks for the water asks a wash for its level, and only one that is under way and can come so high
    if (!full && (a < 0.0 || a > 2.6 * map.periodS || (shore_wash_most(map, l, n) <= e && e > 0.0))) { continue; }
    let wash = shore_wash(map, l, n, a);
    let s = wash.x;
    let r = wash.y;
    let len = wash.z;
    high = max(high, s);
    if (s > -5.0) {
      even = max(even, s / max(r, 1e-3) * 0.5 * min(hb, 2.0) * (0.3 + 0.7 * shore_smooth(0.02, 0.12, l.slope)) * shore_known(map, n, 0.0).x);
      let dx = (s - e) / l.slope;
      let rise = a < 0.44 * len;
      let wide = select(0.10, 0.30 + 0.5 * r, rise);
      if (dx >= 0.0) { hem = max(hem, exp(-shore_square(dx / wide)) * select(0.35 * shore_smooth(len, 0.44 * len, a), 0.95, rise)); }
      if (dx > 0.0) {
        thick = max(thick, min(dx * dx / (9.0 * shore_square(a + 0.6)), 0.05 * max(r, 0.05) + 0.016 * dx) * shore_smooth(0.0, 1.5, a));
        let foam = (0.62 * exp(-dx / (2.0 + 5.0 * r)) + 0.22) * select(shore_smooth(1.05 * len, 0.35 * len, a), 1.0, rise);
        let nz = 1.0 + 1.5 * shore_look(vec3f(l.at.y / 2.1, dx / 3.2, shore_name(n)), sd + 81u) + 0.8 * shore_look(vec3f(l.at.y / 0.7, dx / 0.9, shore_name(n)), sd + 82u);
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
        * shore_smooth(0.0, 0.6, shore_look(vec3f(l.at.y / 0.8, shore_name(n), 0.4), sd + 83u) + 0.5));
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
  let reach = 1.1 * 0.5 * shore_runup(map, l.slope, hb).y * (1.0 + 0.16 * shore_look(vec3f(l.at.y / 19.0, 0.5, 0.5), sd + 84u) + 0.08 * shore_look(vec3f(l.at.y / 5.0, 0.5, 0.5), sd + 85u));
  o.wet = shore_smooth(1.04 * reach + 0.02, 0.96 * reach, e);
  // source: coast/breaking.rs, wet sand loses its shine in 5.5 s and shingle in 1.6
  o.shine = max(select(0.0, exp(-away / mix(5.5, 1.6, l.hard)), away < 900.0), 0.30 * shore_smooth(0.55 * reach, 0.1 * reach, e));
  return o;
}
