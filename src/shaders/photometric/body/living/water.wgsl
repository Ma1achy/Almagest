// The sea from inside: a ray through water in place of air, to the surface from below or to the floor. The light turned more than once is solved beforehand
// (living/water.ts), layer by layer; the first turn of each sun is marched here. From planet-ocean/src/dive/trace.rs (cloud/alien-seas-2). Lengths in m.
// An eye over the waves pays one comparison a ray.
const WATER_STEPS = 24u;
const WATER_N = 1.34;
const W_DEPTHS = 16u;
const W_UPS = 16u;
const W_HEIGHTS = 6u;    // of the sun in the water; the sky's light is the source after them
const W_TABLE = 20u;     // rows before the slopes
const W_LEVEL = 3604u;   // where the light on level faces begins
const W_STEEP = 0.66564; // cosine of a sun on the horizon, in the water

fn deep_eye(up: vec3f) -> bool {
  if (air.water[0].w < 0.5) { return false; }
  var wave = 0.0;
  if (living.waves != 0u && living.eye.x > -12.0) { wave = moved(vec2f(living.east.w, living.north.w), 0.05).x; }
  return living.eye.x < wave;
}
// Share mirrored; n: index beyond over index here.
fn deep_mirror(c0: f32, n: f32) -> f32 {
  let c = clamp(c0, 0.0, 1.0);
  let g2 = n * n - 1.0 + c * c;
  if (g2 <= 0.0) { return 1.0; }
  let g = sqrt(g2);
  let a = (g - c) / (g + c);
  let e = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + e * e);
}
fn deep_layer(z: f32) -> f32 { return clamp(sqrt(max(z, 0.0) / air.water[1].w), 0.0, 0.99999) * f32(W_DEPTHS - 1u); }
// Of source `s`, a depth and the slope of the light's way: 0 radiance, 1 light turned a metre.
fn deep_read(s: u32, which: u32, layer: f32, slope: f32) -> vec3f {
  let k = u32(layer);
  let u = clamp((slope + 1.0) * 0.5 * f32(W_UPS) - 0.5, 0.0, f32(W_UPS) - 1.001);
  let a = u32(u);
  let o = W_TABLE + (which * (W_HEIGHTS + 1u) + s) * W_DEPTHS * W_UPS + k * W_UPS + a;
  let f = vec2f(u - f32(a), layer - f32(k));
  return mix(mix(air.water[o].rgb, air.water[o + 1u].rgb, f.x), mix(air.water[o + W_UPS].rgb, air.water[o + W_UPS + 1u].rgb, f.x), f.y);
}
fn deep_level(s: u32, layer: f32, down: bool) -> vec3f {
  let k = u32(layer);
  let o = W_LEVEL + 2u * (s * W_DEPTHS + k) + select(1u, 0u, down);
  return mix(air.water[o].rgb, air.water[o + 2u].rgb, fract(layer));
}
fn deep_grains(c: f32) -> f32 {
  let x = min(sqrt(acos(clamp(c, -1.0, 1.0)) / 3.14159265) * 63.0, 62.999);
  let i = u32(x);
  return mix(air.water[4u + (i >> 2u)][i & 3u], air.water[4u + ((i + 1u) >> 2u)][(i + 1u) & 3u], fract(x));
}
// The light just under the surface: each sun's way and its strength on a face turned to it, and the sky's radiance.
struct DeepLight { ways: array<vec3f, 4>, suns: array<vec3f, 4>, high: array<f32, 4>, sky: vec3f }
fn deep_light(b: Ball, up: vec3f) -> DeepLight {
  var o: DeepLight;
  let f = falls(b, up, 0.0, vec4f(0.0), up);
  o.sky = f.sky / PI_L;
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
// All light that goes this way at a depth but the suns' own beams; slope: of its way.
fn deep_all(l: DeepLight, which: u32, layer: f32, slope: f32) -> vec3f {
  var o = l.sky * deep_read(W_HEIGHTS, which, layer, slope);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    if (all(l.suns[k] <= vec3f(0.0))) { continue; }
    let x = clamp((l.high[k] - W_STEEP) / (1.0 - W_STEEP), 0.0, 0.99999) * f32(W_HEIGHTS - 1u);
    let i = u32(x);
    o += l.suns[k] * mix(deep_read(i, which, layer, slope), deep_read(i + 1u, which, layer, slope), fract(x));
  }
  return o;
}
fn deep_on_level(l: DeepLight, layer: f32, down: bool) -> vec3f {
  var o = l.sky * deep_level(W_HEIGHTS, layer, down);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    let x = clamp((l.high[k] - W_STEEP) / (1.0 - W_STEEP), 0.0, 0.99999) * f32(W_HEIGHTS - 1u);
    o += l.suns[k] * mix(deep_level(u32(x), layer, down), deep_level(u32(x) + 1u, layer, down), fract(x));
  }
  return o;
}
// The surface from below: the sky pressed into a circle, and outside it the water mirrored. t: m to it; x: the place on the waves' plane.
fn deep_surface(b: Ball, l: DeepLight, eye: vec3f, up: vec3f, d: vec3f, t: f32, x: vec2f, blow: f32) -> vec3f {
  let e_view = living.east.xyz;
  let n_view = living.north.xyz;
  let fp = max(t / view.focal, 0.002);
  var n = -up;
  var left = 0.003 + 0.00512 * blow;
  if (living.waves != 0u) {
    let flat_ = vec2f(dot(d, e_view), dot(d, n_view));
    let o = slopes(x, fp, min(fp / max(dot(d, up), 0.06), 14.0 * fp), normalize(select(flat_, vec2f(1.0, 0.0), dot(flat_, flat_) < 1e-10)), false);
    n = -normalize(up - e_view * o.s.x - n_view * o.s.y);
    left = clamp(o.v.x + o.v.y, 1e-5, 0.3);
  }
  let sd = sqrt(0.5 * left);
  let p = up * (b.radius + 0.0001);
  let f = falls(b, up, 0.0, vec4f(0.0), up);
  var o = vec3f(0.0);
  // The slopes that are not drawn, as three faces round the mean one.
  let side = normalize(cross(up, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(up.z) < 0.9)));
  let on = cross(up, side);
  for (var i = 0u; i < 3u; i++) {
    let a = 2.0944 * f32(i) + 6.2832 * air_own;
    let m = normalize(n + 1.41421 * sd * (cos(a) * side + sin(a) * on));
    let c = -dot(d, m);
    var back = 1.0;
    var bounced = d;
    if (c > 0.0) {
      back = deep_mirror(c, 1.0 / WATER_N);
      bounced = d + 2.0 * c * m;
      if (back < 1.0) {
        var q = normalize(refract(d, m, WATER_N));
        let rise = dot(q, up);
        if (rise < 0.004) { q = normalize(q + up * (0.004 - rise)); }
        // The sky's own table would do for its colour; the clouds and the low light want the march, once.
        var sky = l.sky;
        if (i == 0u || sd > 0.03) {
          life_mist(b, p, q, 1e30);
          let haze = life_air(b, p, q, 0.0, 1e30, 8u);
          let cloud = cloud_mirror(b, p, q, sd, f);
          sky = haze.light;
          if (cloud.place < 1e29) { sky = cloud.light + cloud.veil * haze.light; }
        }
        // The suns' discs, as wide as the slopes smear them.
        for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
          let wide = 0.0033 + 1.2 * sd + 1.0 / view.focal;
          let g = 1.0 - dot(q, f.ways[k]);
          if (g < 12.0 * wide * wide) { sky += f.beams[k] * exp(-g / (wide * wide)) / (PI_L * wide * wide); }
        }
        o += (1.0 - back) * WATER_N * WATER_N * sky / 3.0;
      }
    }
    if (back > 0.003) { o += back / 3.0 * deep_all(l, 0u, 0.0, max(-dot(bounced, up), 0.02)); }
  }
  return o;
}
fn deep_look(b: Ball, eye: vec3f, d: vec3f, id: vec2u, half2: f32, r_px: f32, cos_t: f32) -> Alive {
  let up = normalize(eye);
  let l = deep_light(b, up);
  let keeps = air.water[0].rgb + air.water[1].rgb + air.water[2].rgb * (1.0 - air.water[2].w);   // lost of a wide thing; turns of a few degrees are its blur
  let deep = max(-living.eye.x, 0.0);
  let rise = dot(d, up);
  // As far as anything is seen through it.
  var end = min(9.0 / max(min(keeps.r, min(keeps.g, keeps.b)), 0.01), 400.0);
  var at = 0u;   // 0 open water, 1 the surface, 2 the floor
  var hit = LandHit();
  if (b.land > 0.5) {
    ground = u32(b.land) - 1u;
    hit = land_hit(d * (b.dist * cos_t) - b.dir * b.dist, d, b.dist * cos_t, b.power, half2 * b.dist * b.dist, 1.0 / (24.0 * r_px));
    if (hit.cover > 0.5 && hit.far * 1000.0 < end) { end = hit.far * 1000.0; at = 2u; }
  }
  var x = vec2f(living.east.w, living.north.w);
  let run = vec2f(dot(d, living.east.xyz), dot(d, living.north.xyz));
  if (rise > 0.001) {
    // Up to the wave that is there: twice from the last guess.
    var t = deep / rise;
    if (living.waves != 0u && t < 2.0 * end) { for (var i = 0u; i < 3u; i++) { t = max((deep + moved(x + run * t, max(t / view.focal, 0.01)).x) / rise, 0.001); } }
    if (t < end) { end = t; at = 1u; }
  }
  var seen = vec3f(0.0);
  let z_end = max(deep - rise * end, 0.0);
  if (at == 1u) {
    let blow = max(weather(life_ground(up), 1).z * 40.0, 1.0);
    seen = deep_surface(b, l, eye, up, d, end, x + run * end, blow);
  } else if (at == 2u) {
    let lie = land_lie(hit.off, hit.level);
    let n = normalize(to_view(normalize(to_ground(hit.at) - lie.slope - lie.grain)));
    let sent = max(lie.sent + lie.soils[SOIL_SANDSTONE] * lie.sand * living.sand.rgb, vec3f(0.0));
    let layer = deep_layer(z_end);
    let tilt = 0.5 + 0.5 * dot(n, up);
    var on = deep_on_level(l, layer, true) * tilt + deep_on_level(l, layer, false) * (1.0 - tilt);
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += l.suns[k] * exp(-keeps * z_end / l.high[k]) * max(dot(n, l.ways[k]), 0.0); }
    seen = sent * on / PI_L;
  } else { seen = deep_all(l, 0u, deep_layer(z_end), -rise); }
  // Along the way: light turned many times from the table, the suns' first turn here.
  var turn: array<vec3f, 4>;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { let c = dot(d, l.ways[k]); turn[k] = l.suns[k] * (air.water[1].rgb * 0.06225 * (1.0 + 0.835 * c * c) + air.water[2].rgb * deep_grains(c)); }
  var light = vec3f(0.0);
  var before = 0.0;
  for (var i = 0u; i < WATER_STEPS; i++) {
    let t = end * pow(f32(i + 1u) / f32(WATER_STEPS), 1.7);
    let dt = t - before;
    let m = before + dt * air_own;
    before = t;
    let z = max(deep - rise * m, 0.0);
    var s = deep_all(l, 1u, deep_layer(z), -rise);
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { s += turn[k] * exp(-keeps * z / l.high[k]); }
    // The step's own loss, so that long steps in dark bands make no light.
    light += exp(-keeps * (t - dt)) * s * (1.0 - exp(-keeps * dt)) / keeps;
  }
  return Alive(light + seen * exp(-keeps * end), vec3f(0.0), end / 1000.0);
}
