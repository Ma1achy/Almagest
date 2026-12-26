// Light in a sea, for whoever lights or looks through water: the planet's trace (kinds/planet/living/shaders/water.wgsl) and things (engine/surface/item-light.wgsl). The table is made by
// kinds/planet/living/water.ts and lies behind the air's. Lengths in m, light as elsewhere for a sun of one unit. Goes with body/light and body/air.
const WATER_STEPS = 24u;
const WATER_N = 1.34;
const W_DEPTHS = 16u;
const W_UPS = 16u;
const W_HEIGHTS = 6u;    // of the sun in the water; the sky's light is the source after them
const W_TABLE = 20u;     // rows before the slopes
const W_LEVEL = 3604u;   // where the light on level faces begins
const W_STEEP = 0.66564; // cosine of a sun on the horizon, in the water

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
// All light that goes this way at a depth but the suns' own beams; slope: of its way.
fn deep_all(l: DeepLight, which: u32, layer: f32, slope: f32) -> vec3f {
  var o = l.sky * deep_read(W_HEIGHTS, which, layer, slope);
  for (var k = 0u; k < min(view.sources, 4u); k++) {
    if (all(l.suns[k] <= vec3f(0.0))) { continue; }
    let x = clamp((l.high[k] - W_STEEP) / (1.0 - W_STEEP), 0.0, 0.99999) * f32(W_HEIGHTS - 1u);
    let i = u32(x);
    o += l.suns[k] * mix(deep_read(i, which, layer, slope), deep_read(i + 1u, which, layer, slope), fract(x));
  }
  return o;
}
fn deep_on_level(l: DeepLight, layer: f32, down: bool) -> vec3f {
  var o = l.sky * deep_level(W_HEIGHTS, layer, down);
  for (var k = 0u; k < min(view.sources, 4u); k++) {
    let x = clamp((l.high[k] - W_STEEP) / (1.0 - W_STEEP), 0.0, 0.99999) * f32(W_HEIGHTS - 1u);
    o += l.suns[k] * mix(deep_level(u32(x), layer, down), deep_level(u32(x) + 1u, layer, down), fract(x));
  }
  return o;
}
// What is left farther down than the solved layers of what they have at the deepest: light spread to all sides goes out by a law of its own (Kirk 1984).
fn deep_past(z: f32) -> vec3f {
  let a = air.water[0].rgb;
  let b = air.water[1].rgb + air.water[2].rgb;
  return exp(-max(z - air.water[1].w, 0.0) * 1.15 * sqrt(a * (a + 0.256 * b)));
}
// The eye under the mean sea, m; under 0 over it. The ball's row holds height times twice the radius, which keeps the half metre that 32 bits lose.
fn deep_eye_m(b: Ball) -> f32 { return -1000.0 * b.power / (b.dist + b.radius); }
fn deep_keeps() -> vec3f { return air.water[0].rgb + air.water[1].rgb + air.water[2].rgb * (1.0 - air.water[2].w); }   // lost of a wide thing; turns of a few degrees are its blur
struct DeepWay { light: vec3f, left: vec3f }
// Small lamps in the water (mist.wgsl has those in air), by `lamp` and `water_ray` of makers/alien-seas/core/planet-ocean/src/dive/trace.rs. p: m from the eye on the view's axes. Shadows as there.
fn deep_lamp_at(i: u32, p: vec3f) -> LampHere {
  let a = air.lamps[2u * i];
  let q = a.xyz - p;
  let far = dot(q, q);
  let way = q / sqrt(max(far, 1e-12));
  return LampHere(way, lamp_aims(i, way) * air.lamps[2u * i + 1u].rgb / (far + a.w * a.w) * exp(-deep_keeps() * sqrt(far)));
}
fn deep_lamps_on(p: vec3f, n: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < lamp_count(); i++) {
    let l = deep_lamp_at(i, p);
    var lit = l.light * max(dot(n, l.way), 0.0);
    // #place lamp_sea
    sum += lit;
  }
  return sum;
}
// Their light that the water of a ray turns to the eye, at places that see equal angles of each lamp: more of them for one that points somewhere.
fn deep_lamps_way(d: vec3f, end: f32) -> vec3f {
  let keeps = deep_keeps();
  var sum = vec3f(0.0);
  for (var i = 0u; i < lamps_in_air(); i++) {
    let a = air.lamps[2u * i];
    let along = dot(a.xyz, d);
    let side = sqrt(max(dot(a.xyz, a.xyz) - along * along, 0.0) + a.w * a.w + 1e-4);
    let looks = select(4u, 10u, bitcast<u32>(air.lamps[2u * i + 1u].w) != 0u);
    let low = atan(-along / side);
    let wide = (atan((end - along) / side) - low) / f32(looks);
    var here = vec3f(0.0);
    for (var j = 0u; j < looks; j++) {
      let turn = low + (f32(j) + 0.5) * wide;
      let mu = -sin(turn);
      let t = along + side * tan(turn);
      var lit = lamp_aims(i, normalize(a.xyz - d * t));
      // #place lamp_sea_air
      here += lit * (air.water[1].rgb * 0.06225 * (1.0 + 0.835 * mu * mu) + air.water[2].rgb * deep_grains(mu)) * exp(-keeps * (t + side / cos(turn)));
    }
    sum += air.lamps[2u * i + 1u].rgb * here * wide / side;
  }
  return sum;
}
// Water between the eye, `deep` m down, and `end` m along d, whose rise is `rise`. own: where in its steps this pixel looks.
fn deep_way(l: DeepLight, d: vec3f, deep: f32, rise: f32, end: f32, own: f32, steps: u32) -> DeepWay {
  let keeps = deep_keeps();
  // Light turned many times from the table, the suns' first turn here.
  var turn: array<vec3f, 4>;
  for (var k = 0u; k < min(view.sources, 4u); k++) { let c = dot(d, l.ways[k]); turn[k] = l.suns[k] * (air.water[1].rgb * 0.06225 * (1.0 + 0.835 * c * c) + air.water[2].rgb * deep_grains(c)); }
  var light = vec3f(0.0);
  var before = 0.0;
  for (var i = 0u; i < steps; i++) {
    let t = end * pow(f32(i + 1u) / f32(steps), 1.7);
    let dt = t - before;
    let m = before + dt * own;
    before = t;
    let z = max(deep - rise * m, 0.0);
    var s = deep_all(l, 1u, deep_layer(z), -rise) * deep_past(z);
    for (var k = 0u; k < min(view.sources, 4u); k++) { s += turn[k] * exp(-keeps * z / l.high[k]); }
    // The step's own loss, so that long steps in dark bands make no light.
    light += exp(-keeps * (t - dt)) * s * (1.0 - exp(-keeps * dt)) / keeps;
  }
  if (air.mist.z > 0.0) { light += deep_lamps_way(d, end); }
  return DeepWay(light, exp(-keeps * end));
}
