// The sea from inside: a ray through water in place of air, to the surface from below or to the floor (sea.wgsl has the light in it). From makers/alien-seas/core/planet-ocean/src/dive/trace.rs (cloud/alien-seas-2). Lengths in m.
// An eye over the waves pays one comparison a ray.
var<private> deep_own: f32 = 0.5;   // where in its steps this pixel looks
fn deep_eye(up: vec3f) -> bool {
  if (air.water[0].w < 0.5) { return false; }
  var wave = 0.0;
  if (living.waves == 1u && living.eye.x > -12.0) { wave = moved(vec2f(living.east.w, living.north.w), 0.05).x; }
  return living.eye.x < wave;
}
fn deep_light(f: Fall, up: vec3f) -> DeepLight {
  var o: DeepLight;
  o.sky = f.open / PI_L;   // the lamps that hang in the water are asked there, not at its surface
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    let c = dot(f.ways[k], up);
    let into = refract(-f.ways[k], up, 1.0 / WATER_N);
    let down = max(-dot(into, up), W_STEEP);
    o.ways[k] = -into;
    o.high[k] = down;
    o.suns[k] = f.beams[k] * max(c, 0.0) * (1.0 - deep_mirror(c, WATER_N)) / down;
  }
  return o;
}
// What a ray under water meets, before any light is asked for (life). at: 0 open water, 1 the surface, 2 the floor; end: m to it; n, sd: the surface's mean normal from below, and the spread of the slopes not drawn.
struct Dive { up: vec3f, deep: f32, rise: f32, end: f32, at: u32, hit: LandHit, n: vec3f, sd: f32 }
fn deep_dive(b: Ball, eye: vec3f, d: vec3f, id: vec2u, half2: f32, r_px: f32, cos_t: f32) -> Dive {
  let up = normalize(eye);
  deep_own = fract(52.9829189 * fract(0.06711056 * f32(id.x) + 0.00583715 * f32(id.y)));
  let keeps = deep_keeps();
  let deep = max(-living.eye.x, 0.0);
  let rise = dot(d, up);
  // As far as anything is seen through it.
  var end = min(9.0 / max(min(keeps.r, min(keeps.g, keeps.b)), 0.01), 400.0);
  var at = 0u;
  var hit = LandHit();
  if (b.land > 0.5) {
    ground = u32(b.land) - 1u;
    hit = land_hit(d * (b.dist * cos_t) - b.dir * b.dist, d, b.dist * cos_t, b.power, half2 * b.dist * b.dist, 1.0 / (24.0 * r_px));
    if (hit.cover > 0.5 && hit.far * 1000.0 < end) { end = hit.far * 1000.0; at = 2u; }
  }
  let x = vec2f(living.east.w, living.north.w);
  let run = vec2f(dot(d, living.east.xyz), dot(d, living.north.xyz));
  if (rise > 0.001) {
    // Up to the wave that is there: twice from the last guess.
    var t = deep / rise;
    if (living.waves == 1u && t < 2.0 * end) { for (var i = 0u; i < 3u; i++) { t = max((deep + moved(x + run * t, max(t / view.focal, 0.01)).x) / rise, 0.001); } }
    if (t < end) { end = t; at = 1u; }
  }
  var o = Dive(up, deep, rise, end, at, hit, -up, 0.0);
  if (at != 1u) { return o; }
  let blow = max(weather(life_ground(up), 1).z * 40.0, 1.0);
  let e_view = living.east.xyz;
  let n_view = living.north.xyz;
  let fp = max(end / view.focal, 0.002);
  var left = 0.003 + 0.00512 * blow;
  if (living.waves == 1u) {
    let flat_ = vec2f(dot(d, e_view), dot(d, n_view));
    let w = slopes(x + run * end, fp, min(fp / max(dot(d, up), 0.06), 14.0 * fp), normalize(select(flat_, vec2f(1.0, 0.0), dot(flat_, flat_) < 1e-10)), false);
    o.n = -normalize(up - e_view * w.s.x - n_view * w.s.y);
    left = clamp(w.v.x + w.v.y, 1e-5, 0.3);
  }
  o.sd = sqrt(0.5 * left);
  return o;
}
// The surface from below: the sky pressed into a circle, and outside it the water mirrored. The slopes that are not drawn, as three faces round the mean one.
// back: the share a face mirrors, bounced: the way of that; q: the way out through it; asks: the sky's own table would do for its colour, but the clouds and the low light want the march, once.
struct DeepFace { back: f32, bounced: vec3f, q: vec3f, asks: bool }
fn deep_face(D: Dive, d: vec3f, i: u32) -> DeepFace {
  let up = D.up;
  let side = normalize(cross(up, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(up.z) < 0.9)));
  let on = cross(up, side);
  let a = 2.0944 * f32(i) + 6.2832 * deep_own;
  let m = normalize(D.n + 1.41421 * D.sd * (cos(a) * side + sin(a) * on));
  let c = -dot(d, m);
  var o = DeepFace(1.0, d, up, false);
  if (c > 0.0) {
    o.back = deep_mirror(c, 1.0 / WATER_N);
    o.bounced = d + 2.0 * c * m;
    if (o.back < 1.0) {
      var q = normalize(refract(d, m, WATER_N));
      let rise = dot(q, up);
      if (rise < 0.004) { q = normalize(q + up * (0.004 - rise)); }
      o.q = q;
      o.asks = i == 0u || D.sd > 0.03;
    }
  }
  return o;
}
// Light that one such face sends down the ray. haze, cloud: on its way out, where they were asked for.
fn deep_out(l: DeepLight, f: Fall, D: Dive, face: DeepFace, haze: Haze, cloud: Mirrored) -> vec3f {
  var o = vec3f(0.0);
  if (face.back < 1.0) {
    var sky = l.sky;
    if (face.asks) {
      sky = haze.light;
      if (cloud.place < 1e29) { sky = cloud.light + cloud.veil * haze.light; }
    }
    // The suns' discs, as wide as the slopes smear them.
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
      let wide = 0.0033 + 1.2 * D.sd + 1.0 / view.focal;
      let g = 1.0 - dot(face.q, f.ways[k]);
      if (g < 12.0 * wide * wide) { sky += f.beams[k] * exp(-g / (wide * wide)) / (PI_L * wide * wide); }
    }
    o += (1.0 - face.back) * WATER_N * WATER_N * sky / 3.0;
  }
  if (face.back > 0.003) { o += face.back / 3.0 * deep_all(l, 0u, 0.0, max(-dot(face.bounced, D.up), 0.02)); }
  return o;
}
// The ray whole: what it meets (surface: the light of the surface; lie: the matter of the floor), and the water before it.
fn deep_done(b: Ball, l: DeepLight, D: Dive, lie: Lie, d: vec3f, surface: vec3f) -> Alive {
  let up = D.up; let hit = D.hit; let end = D.end;
  let keeps = deep_keeps();
  var seen = surface;
  let z_end = max(D.deep - D.rise * end, 0.0);
  if (D.at == 2u) {
    let n = normalize(to_view(normalize(to_ground(hit.at) - lie.slope - lie.grain)));
    let sent = max(lie.sent + lie.soils[SOIL_SANDSTONE] * lie.sand * living.sand.rgb, vec3f(0.0));
    let layer = deep_layer(z_end);
    let tilt = 0.5 + 0.5 * dot(n, up);
    var on = deep_past(z_end) * (deep_on_level(l, layer, true) * tilt + deep_on_level(l, layer, false) * (1.0 - tilt));
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += l.suns[k] * exp(-keeps * z_end / l.high[k]) * max(dot(n, l.ways[k]), 0.0); }
    if (air.mist.z > 0.0) { on += deep_lamps_on(d * end, n); }
    seen = sent * on / PI_L;
  } else if (D.at == 0u) { seen = deep_past(z_end) * deep_all(l, 0u, deep_layer(z_end), -D.rise); }
  let water = deep_way(l, d, D.deep, D.rise, end, deep_own, WATER_STEPS);
  return Alive(water.light + seen * water.left, vec3f(0.0), end / 1000.0);
}
