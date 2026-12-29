// The air of one sphere: src/photometric/body/air.ts, which makes these tables, explains it. Lengths in km; all light for a sun of one unit.
struct AirData {
  body: u32, top: f32, scale: f32, low: f32,   // row of the sphere; the air ends this high (0: no air)
  gas: vec4f, dust: vec4f, scatter: vec4f,     // for each km at the ground: gas; dust, taken and scattered
  taken: vec4f, ground: vec4f,                 // dust without the light it throws straight on; mean ground
  phase: array<vec4f, 96>,
  depth: array<vec4f, 3072>,                   // 32 heights x 96
  later: array<vec4f, 384>,                    // 12 x 32
  sky: array<vec4f, 288>,                      // 6 x 48
  mist: vec4f,                                 // bodies of mist in the list; seconds within the hour (mist.wgsl); lamps in the list
  mists: array<vec4f, 384>,                    // 64, six rows each
  lamps: array<vec4f, 512>,                    // small lamps of things: place from the eye, m, on the view's axes, and width; light a square metre gets a metre off (lamps_on)
  water: array<vec4f, 3828>,                   // light in a sea, for an eye under it; its fourth number is 0 without one
  store: array<u32>,                           // the grid of the cloud over an old place, if there is one (mist.wgsl, mist_store)
}
@group(0) @binding(15) var<storage, read> air: AirData;

const AIR_STEPS = 24u;

fn has_air(body: u32) -> bool { return air.top > 0.0 && air.body == body; }
// Over a place whose old picture says how its haze lies (heaps.wgsl) the same depth lies so, thicker below: `falls` km up it is 1/e.
fn air_dust(h: f32) -> f32 {
  if (air.mist.x > 0.0 && air.mists[0].w == 9.0) { let falls = air.mists[2].w; return air.scale / falls * exp(-max(h - air.mists[3].w, -0.05) / falls); }
  return exp(-h / air.scale + 0.03 * (1.0 - exp(max(h, 0.0) / air.scale)));
}

// Share of a sun's light that comes down to height h, the sun's middle at this cosine from straight up.
fn air_beam(h: f32, mu: f32, radius: f32) -> vec3f {
  if (h >= air.top) { return vec3f(1.0); }
  let low = radius + air.low;
  let r = max(radius + h, low);
  let e = -sqrt(max(1.0 - (low / r) * (low / r), 0.0));
  let y = sqrt((r - low) / (air.top - air.low)) * 31.0;
  let x = sqrt(clamp((mu - e) / (1.0 - e), 0.0, 1.0)) * 95.0;
  let i = min(u32(y), 30u);
  let j = min(u32(x), 94u);
  let o = i * 96u + j;
  let f = vec2f(x - f32(j), y - f32(i));
  return exp(-mix(mix(air.depth[o].rgb, air.depth[o + 1u].rgb, f.x), mix(air.depth[o + 96u].rgb, air.depth[o + 97u].rgb, f.x), f.y));
}
// Light scattered more than once, the same in all directions, per steradian.
fn air_later(h: f32, mu: f32) -> vec3f {
  let y = sqrt(clamp(h / air.top, 0.0, 1.0)) * 11.0;
  let x = clamp((mu + 0.4) / 1.4, 0.0, 1.0) * 31.0;
  let i = min(u32(y), 10u);
  let j = min(u32(x), 30u);
  let o = i * 32u + j;
  let f = vec2f(x - f32(j), y - f32(i));
  return mix(mix(air.later[o].rgb, air.later[o + 1u].rgb, f.x), mix(air.later[o + 32u].rgb, air.later[o + 33u].rgb, f.x), f.y);
}
// Light of the whole sky on level ground.
fn air_sky(h: f32, mu: f32) -> vec3f {
  let y = clamp(h / (3.0 * air.scale), 0.0, 1.0) * 5.0;
  let x = clamp((mu + 0.3) / 1.3, 0.0, 1.0) * 47.0;
  let i = min(u32(y), 4u);
  let j = min(u32(x), 46u);
  let o = i * 48u + j;
  let f = vec2f(x - f32(j), y - f32(i));
  return mix(mix(air.sky[o].rgb, air.sky[o + 1u].rgb, f.x), mix(air.sky[o + 48u].rgb, air.sky[o + 49u].rgb, f.x), f.y);
}
fn air_phase(mu: f32) -> vec3f {
  let x = min(sqrt(acos(clamp(mu, -1.0, 1.0)) / 3.14159265) * 95.0, 94.999);
  return mix(air.phase[u32(x)].rgb, air.phase[u32(x) + 1u].rgb, fract(x));
}

struct Haze { light: vec3f, soft: vec3f, sharp: vec3f }   // sent to the eye; what passes of a wide thing behind, and of a disc
// The air on a ray from the eye, at `eye` from the sphere's centre, between two distances.
fn air_on(b: Ball, eye: vec3f, d: vec3f, start: f32, end: f32) -> Haze {
  var o = Haze(vec3f(0.0), vec3f(1.0), vec3f(1.0));
  let along = dot(eye, d);
  let side = eye - d * along;
  let top = b.radius + air.top;
  let half2 = top * top - dot(side, side);
  if (half2 <= 0.0) { return o; }
  let t0 = max(start, -along - sqrt(half2));
  let t1 = min(end, -along + sqrt(half2));
  if (t1 <= t0) { return o; }
  mist_gather(b, eye, d, end, 0.5, vec4f(1.0));
  // In the air the steps grow with the distance; from outside they are even.
  let inside = length(eye) < top;
  // #place haze
  var before = t0;
  for (var i = 0u; i < AIR_STEPS; i++) {
    let x = f32(i + 1u) / f32(AIR_STEPS);
    let t = mix(t0, t1, select(x, x * x, inside));
    let dt = t - before;
    let p = side + d * (along + 0.5 * (t + before));
    let last = before;
    before = t;
    let r = length(p);
    let h = r - b.radius;
    let n = p / r;
    let g = exp(-h / air.scale) * air.gas.rgb;
    let m = air_dust(h);
    let dip = b.radius / max(r, b.radius);
    let edge = -sqrt(max(1.0 - dip * dip, 0.0));
    var source = vec3f(0.0);
    for (var k = 0u; k < min(view.sources, 8u); k++) {
      let up = dot(n, sun_way(BodyPoint(b.id, n, 0.0, h), k));
      if (up < -0.4) { continue; }
      var l = light_at(BodyPoint(b.id, n, edge, h), k);
      // #place haze_sun
      l.light *= heaps_shaft(b.id, k, side + d * (along + last), d * dt, 0.5);
      let mu = dot(d, l.dir);
      source += l.light * air_beam(h, dot(n, l.dir), b.radius) * (g * 0.0596831 * (1.0 + mu * mu) + m * air.scatter.rgb * air_phase(mu));
      source += l.later * air_later(h, up) * (g + m * (air.scatter.rgb + air.taken.rgb - air.dust.rgb));
    }
    let soft = g + m * air.taken.rgb;
    let left = exp(-soft * dt);
    o.light += o.soft * source * select((1.0 - left) / max(soft, vec3f(1e-12)), vec3f(dt), soft * dt < vec3f(1e-4));
    o.soft *= left;
    o.sharp *= exp(-(g + m * air.dust.rgb) * dt);
    if (mist_hits > 0u) { o = mist_met(o, last, t); }
  }
  if (air.mist.z > 0.0 && air.body == b.id && start <= 0.0 && inside) { o.light += lamps_air((eye + b.dir * b.dist) * 1000.0, d, length(eye) - b.radius, end); }
  return o;
}
