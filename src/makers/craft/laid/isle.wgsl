// Ground of islands that float on a sea: `Isle::ground` of makers/alien-seas/core/planet-ocean/src/isle/see.rs (cloud/sea-islands 1f6bc9b04), line by line, in three of its eight bands. A row, by src/makers/alien-seas/isles.ts: 0 kind, 1 body (0 crust,
// 1 raft, 2 peat, 3 disc), 2 seed, then colours, each in one number: 3 lime, 4 worn, 5 cinder, 6 sand, 7 soil, 8 moss, 9 film, 10 turf, 11 pink, 12 deep, 13 rust. Its corners bring metres in from the shore, the
// windward share, and the share of loose sand. l: on the place's axes, 0 the level of the sea.
fn isle_paint(o: u32) -> vec3f { let v = u32(old_f(o)); let c = vec3f(f32(v >> 16u), f32((v >> 8u) & 255u), f32(v & 255u)) / 255.0; return c * c; }
// Gradient noise in the plane, rms 0.36.
fn isle_grad(p: vec2f, s: u32) -> f32 {
  let c = floor(p);
  let i = vec2i(c);
  let f = p - c;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = 0.0;
  for (var q = 0; q < 4; q++) {
    let o = vec2i(q & 1, q >> 1u);
    let t = f32(sea_hash(i.x + o.x, i.y + o.y, 0, s) >> 28u) * 0.39269908;
    let k = mix(vec2f(1.0) - w, w, vec2f(o));
    r += k.x * k.y * dot(vec2f(cos(t), sin(t)), f - vec2f(o));
  }
  return 1.45 * r;
}
var<private> isle_at: vec3f;
var<private> isle_fp: f32;
var<private> isle_seed: u32;
fn isle_no(l: f32, k: u32) -> f32 {
  let f = old_smooth(0.8, 0.3, isle_fp / l);
  if (f <= 0.0) { return 0.0; }
  return f * sea_grad(isle_at / l, isle_seed + k);
}
fn isle_matter(o: u32, q: vec2f, loose: f32, p: vec3f, n0: vec3f, fp: f32) -> Matter {
  let body = u32(old_f(o + 1u));
  let s = u32(old_f(o + 2u)) + 400u;
  isle_at = p; isle_fp = fp; isle_seed = s;
  let z = p.z;
  let e = q.x;
  let w = q.y;
  let sand = old_smooth(0.35, 0.65, loose + 0.35 * isle_no(2.2, 1u) + 0.2 * isle_no(0.5, 2u)) * old_smooth(0.45, 0.75, n0.z) * select(0.0, 1.0, loose > 0.0);
  // Relief finer than the triangles, deep on rock, ripples on sand.
  var n = n0;
  var by = array<vec2f, 4>(vec2f(0.62, 0.55), vec2f(0.21, 0.50), vec2f(0.07, 0.42), vec2f(0.022, 0.32));
  for (var i = 0; i < 4; i++) {
    let l = by[i].x;
    let f = old_smooth(0.6, 0.15, fp / l);
    if (f <= 0.0) { continue; }
    let a = p / l;
    let c = sea_grad(a, s + 7u);
    let g = (vec3f(sea_grad(a + vec3f(0.25, 0.0, 0.0), s + 7u), sea_grad(a + vec3f(0.0, 0.25, 0.0), s + 7u), sea_grad(a + vec3f(0.0, 0.0, 0.25), s + 7u)) - c) * 4.0;
    n = normalize(n - (g - n * dot(g, n)) * (f * by[i].y * mix(1.0, select(0.22, 0.45, l < 0.05), sand)));
  }
  if (sand > 0.3) {
    let l = select(0.12, 0.32, z < -0.4);
    let f = old_smooth(0.4, 0.1, fp / l) * sand * select(0.20 * old_smooth(-0.15, 0.35, isle_grad(p.xy / 4.3, s + 9u)), 0.30, z < -0.4);
    if (f > 0.0) { let a = cos((p.x + 0.35 * p.y + 0.8 * isle_grad(p.xy / 1.9, s + 8u)) / l * 6.2831853); n = normalize(n + vec3f(a, 0.35 * a, 0.0) * f); }
  }
  let lime = isle_paint(o + 3u);
  let worn = isle_paint(o + 4u);
  let cinder = isle_paint(o + 5u);
  let grit = isle_paint(o + 6u);
  let earth = isle_paint(o + 7u);
  let moss = isle_paint(o + 8u);
  let film = isle_paint(o + 9u);
  let pink = isle_paint(o + 11u);
  let red = isle_paint(o + 13u);
  let pits = old_smooth(0.0, 0.35, isle_no(0.16, 11u) + 0.6 * isle_no(0.055, 12u));
  let beds = isle_no(7.0, 13u) + 0.6 * sea_grad(vec3f(p.xy / 40.0, z / 0.75), s + 14u) * old_smooth(0.6, 0.2, fp);
  var rock = mix(lime, worn, old_sat(0.45 + 0.55 * isle_no(2.6, 15u) + 0.4 * isle_no(0.4, 16u) + 0.35 * (1.0 - abs(n0.z))));
  rock = mix(rock, cinder, select(0.75 * old_smooth(0.18, 0.42, beds), old_sat(0.42 + 0.7 * isle_no(1.6, 17u)), body == 1u));
  rock *= (1.0 - 0.35 * pits) * (1.0 + 0.35 * isle_no(0.9, 18u) + 0.25 * isle_no(0.13, 19u));
  if (body == 2u) { rock = earth; }
  if (body == 3u) { rock = mix(lime, pink, 0.35 * old_smooth(0.75, 1.0, fract(e / 2.9)) + 0.25 * max(isle_no(1.4, 20u), 0.0) + 0.62 * old_smooth(5.0, 0.0, e) * select(0.0, 1.0, z > -3.0)); }
  var shine = 0.0;
  var width = 0.35;
  let dry = z + 0.45 * isle_no(3.0, 21u) + 0.18 * isle_no(0.5, 22u);
  var r = rock;
  if (z > -0.25) {
    let live = old_smooth(0.62, 0.86, n0.z + 0.25 * isle_no(1.1, 23u)) * old_smooth(1.9, 3.4, dry - 1.4 * w + 0.03 * e) * (1.0 - sand) * old_smooth(3.0, 8.0, e) * select(1.0, 0.6, body == 1u);
    // The splash zone: a black film low down, rust lichen above, and streaks where rain runs off the cliff.
    r = mix(r, film, 0.86 * old_smooth(1.5, 0.35, dry) * old_smooth(0.65, 0.9, 1.0 - 0.4 * sand));
    r = mix(r, red, 0.62 * old_smooth(0.12, 0.34, isle_no(0.55, 24u) + 0.5 * isle_no(0.14, 25u)) * old_smooth(1.0, 2.2, dry) * old_smooth(7.5, 3.0, dry));
    r = mix(r, film, 0.45 * old_smooth(0.05, 0.4, sea_grad(vec3f(p.xy / 1.1, z / 9.0), s + 26u)) * (1.0 - abs(n0.z)));
    r = mix(r, mix(earth, moss, old_sat(0.55 + 0.9 * isle_no(1.7, 27u) + 0.6 * isle_no(0.3, 28u))) * (1.0 + 0.4 * isle_no(0.09, 29u)), live);
    let speck = old_smooth(0.30, 0.42, isle_no(0.024, 44u)) * 0.7;
    r = mix(r, mix(grit * max(1.0 + 0.16 * isle_no(1.2, 30u) + 0.16 * isle_no(0.17, 42u) + 0.14 * isle_no(0.03, 31u) + 0.35 * isle_no(0.011, 43u), 0.3), cinder, speck), sand);
    let line = old_smooth(0.10, 0.02, abs(dry - 1.05 - 0.25 * isle_grad(p.xy / 6.0, s + 32u))) * old_smooth(-0.1, 0.3, isle_no(0.12, 33u) + 0.3);
    r = mix(r, moss, 0.65 * line * sand);
    let wet = old_smooth(0.75, 0.25, dry);
    r *= 1.0 - 0.48 * wet;
    shine = 0.035 * wet;
    width = 0.16;
  } else {
    let lit = exp(0.045 * z) * old_smooth(-0.35, 0.35, n0.z + 0.25);
    r = mix(rock, pink, 0.75 * old_smooth(-0.15, 0.25, isle_no(1.4, 34u) + 0.6 * isle_no(0.35, 35u)));
    r = mix(r, isle_paint(o + 10u), 0.85 * old_smooth(-0.25, 0.15, isle_no(0.8, 36u) + 0.5 * isle_no(0.2, 37u)) * lit);
    r = mix(r, isle_paint(o + 12u), (1.0 - lit) * 0.75 * old_smooth(-0.3, 0.2, isle_no(1.0, 38u)));
    r = mix(r, red, 0.6 * old_smooth(0.14, 0.32, isle_no(0.5, 39u)));
    r = mix(r, grit * (1.0 + 0.12 * isle_no(0.7, 40u)), sand);
  }
  r = clamp(r, vec3f(0.004), vec3f(0.92));
  let m = OldMat(4u, 0u, 0u, r, vec3f(0.0), width, shine, 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0));
  let hide = old_matter(m, Dressed(r, vec3f(0.0), n, width), vec3f(0.0));
  tissue.front = max(shine, 0.004);
  tissue.plain = n0;
  return hide;
}
