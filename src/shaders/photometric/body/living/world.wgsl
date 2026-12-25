// A planet with sea, weather and thick air, in place of a ball's own part of the trace (src/photometric/body/living/compose.ts puts it there).
// One ball at a time is alive: the one that `living` names. Everything else is drawn by the trace as before. Lengths in km, light as in trace.wgsl.
struct Living {
  body: u32, kind: u32, clouds: u32, waves: u32,   // its row; 0 ground, 1 giant; whether the cloud planes, the waves are there
  axes: array<vec4f, 3>,        // the view's axes on the ground's, as LandBody has them
  soak: vec4f, murk: vec4f,     // of its sea: light taken and sent back, per m; w: refractive index; warmth at which it freezes, K
  veil: vec4f, spent: vec4f,    // of cloud, by band: depth over that at 0.55 um; share of its light a deep cloud keeps. w: height the tables end, km; gravity over the Earth's
  wind: vec4f, seconds: vec4f,  // m/s: strong wind of the seas; -; mean warmth; - . seconds of its weather, of its waves (each within a day)
  band: vec4f,                  // giant: seed, -, -, radians that its fastest wind has gone round
  pale: vec4f, dark: vec4f, red: vec4f,   // giant: light sent back by zones, belts and red storms; w of the first: warmth of its tops, K
  gusts: vec4f, spare: vec4f,   // wind of the waves below the eye, m/s: steady, gusty; its way on their plane
  east: vec4f, north: vec4f,    // of the plane the waves are worked out in (view axes); w: the eye's place on it, m
  sand: vec4f,                  // what quartz sand sends back over the dry world's red sandstone, whose row it has
  // Three rows, 64 wide: 0 light taken by gas a km, by root of the height; 1 log of a black body's light at that height; 2 the same by warmth, 100 to 420 K. Here and not in a buffer of their own: the trace has few to give (tests/unit/body-budget.test.ts).
  tabs: array<vec4f, 192>,
}
@group(2) @binding(0) var<uniform> living: Living;
@group(0) @binding(25) var water_mirror: texture_storage_2d<rg32uint, write>;   // for engine/surface/mirror.wgsl; one texel where nobody asks
@group(2) @binding(1) var smooth_wrap: sampler;               // round the globe, not over the poles
@group(2) @binding(2) var t_weather: texture_2d_array<f32>;   // longitude by sine of latitude. 0: heaped, layered, high cloud, sea ice. 1: warmth over 400 K, rain over 8 m, wind over 40 m/s, -
@group(2) @binding(4) var t_cloud: texture_2d<f32>;           // cloud of this pixel for a sun of one unit, without the air before it; w: what passes
@group(2) @binding(5) var t_cloud_place: texture_2d<u32>;
// Rows of substances (land/relief.ts listOf; tests/unit/body-rows.test.ts holds them to it).
const SOIL_SANDSTONE = 1u;
const SOIL_STAINED = 3u;
const SOIL_LEAVES = 6u;
const SOIL_SNOW = 7u;
const LIFE_STEPS = 24u;
const LIFE_SUNS = 4u;
const PI_L = 3.14159265;

fn life_ground(v: vec3f) -> vec3f { return living.axes[0].xyz * v.x + living.axes[1].xyz * v.y + living.axes[2].xyz * v.z; }
fn life_view(v: vec3f) -> vec3f { return vec3f(dot(living.axes[0].xyz, v), dot(living.axes[1].xyz, v), dot(living.axes[2].xyz, v)); }
fn tab_at(row: i32, x: f32) -> vec3f { let q = clamp(x, 0.0, 1.0) * 62.999; let i = i32(q); return mix(living.tabs[64 * row + i].rgb, living.tabs[64 * row + i + 1].rgb, q - f32(i)); }
fn black(kelvin: f32) -> vec3f { return exp(tab_at(2, (kelvin - 100.0) / 320.0)); }
fn high_x(h: f32) -> f32 { return sqrt(max(h, 0.0) / living.veil.w); }
fn weather(p: vec3f, layer: i32) -> vec4f { return textureSampleLevel(t_weather, smooth_wrap, vec2f(atan2(p.y, p.x) / (2.0 * PI_L) + 0.5, 0.5 + 0.5 * p.z), layer, 0.0); }

// #import ./shade.wgsl

// As air_on (air.wgsl), with what the gases take and send out by their own warmth, so that it holds in every band, and the shadow of clouds in the haze.
fn life_air(b: Ball, eye: vec3f, d: vec3f, start: f32, end: f32, steps: u32) -> Haze {
  var o = Haze(vec3f(0.0), vec3f(1.0), vec3f(1.0));
  if (!has_air(b.id)) { return o; }
  let along = dot(eye, d);
  let side = eye - d * along;
  let top = b.radius + air.top;
  let half2 = top * top - dot(side, side);
  if (half2 <= 0.0) { return o; }
  let t0 = max(start, -along - sqrt(half2));
  let t1 = min(end, -along + sqrt(half2));
  if (t1 <= t0) { return o; }
  let inside = length(eye) < top;
  var before = t0;
  for (var i = 0u; i < steps; i++) {
    let x = f32(i + 1u) / f32(steps);
    let t = mix(t0, t1, select(x, x * x, inside));
    let dt = t - before;
    let p = side + d * (along + 0.5 * (t + before));
    before = t;
    let r = length(p);
    let h = r - b.radius;
    let n = p / r;
    let g = exp(-h / air.scale) * air.gas.rgb;
    let m = air_dust(h);
    let dip = b.radius / max(r, b.radius);
    let edge = -sqrt(max(1.0 - dip * dip, 0.0));
    let own = tab_at(0, high_x(h));
    var source = own * exp(tab_at(1, high_x(h)));
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
      let up = dot(n, sun_way(BodyPoint(b.id, n, 0.0, h), k));
      if (up < -0.4) { continue; }
      let l = light_at(BodyPoint(b.id, n, edge, h), k);
      let mu = dot(d, l.dir);
      source += l.light * shade_pass(p, l.dir, k) * air_beam(h, dot(n, l.dir), b.radius) * (g * 0.0596831 * (1.0 + mu * mu) + m * air.scatter.rgb * air_phase(mu));
      source += l.whole * air_later(h, up) * (g + m * (air.scatter.rgb + air.taken.rgb - air.dust.rgb));
    }
    let soft = g + m * air.taken.rgb + own;
    let left = exp(-soft * dt);
    o.light += o.soft * source * select((1.0 - left) / max(soft, vec3f(1e-12)), vec3f(dt), soft * dt < vec3f(1e-4));
    o.soft *= left;
    o.sharp *= exp(-(g + m * air.dust.rgb + own) * dt);
  }
  return o;
}
// What the gases above a height leave of the light that comes down at this cosine: a few steps, for sunlight at the ground.
fn life_down(h: f32, mu: f32) -> vec3f {
  var sum = vec3f(0.0);
  let c = max(mu, 0.02);
  for (var i = 0u; i < 6u; i++) { let x = (f32(i) + 0.5) / 6.0; let z = h + (living.veil.w - h) * x * x; sum += tab_at(0, high_x(z)) * (living.veil.w - h) * 2.0 * x / 6.0; }
  return exp(-sum / c);
}

// The share of a source's direct light that reaches a place past stones, trees and houses. p: metres from the eye, n: normal, both on the view's axes; src: its row in
// `sources`. All of it, until src/engine/light/view.wgsl brings the maps that say otherwise: that file then takes this function's place.
fn view_share(p: vec3f, n: vec3f, src: u32) -> f32 { return 1.0; }

struct Fall { beams: array<vec3f, 4>, ways: array<vec3f, 4>, sky: vec3f }   // sunlight on a face turned to it, and the light of the whole sky on level ground
// Light at a place `up` (unit, view axes) at height h; edge: sine of the height of the ground's edge for each sun.
fn falls(b: Ball, up: vec3f, h: f32, edge: vec4f, n: vec3f) -> Fall {
  var o: Fall;
  let p = up * (b.radius + h);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    let l = light_at(BodyPoint(b.id, up, edge[k], h), k);
    let free = light_at(BodyPoint(b.id, up, -1.0, h), k).light;
    let mu = dot(up, l.dir);
    let gone = life_down(h, mu);
    let c = cloud_over(p, l.dir, k);
    o.ways[k] = l.dir;
    if (has_air(b.id)) {
      let beam = air_beam(h, mu, b.radius);
      o.beams[k] = l.light * beam * gone * c.x;
      // Under cloud the beam comes down spread out; what a cloud sends back up is lost here.
      o.sky += free * gone * (air_sky(h, mu) * mix(1.0, c.y, 0.75) + beam * max(mu, 0.0) * max(c.y - c.x, 0.0));
    } else { o.beams[k] = l.light; }
    // Things in the way darken the direct light alone; the sky's is added after, and elsewhere.
    o.beams[k] *= view_share(1e3 * (p + b.dir * b.dist), n, k);
  }
  // The warmth of air and cloud comes down as well.
  let own = tab_at(0, high_x(h + 0.4)) * 2.0;
  o.sky += PI_L * (1.0 - exp(-own)) * exp(tab_at(1, high_x(h + 0.7)));
  return o;
}

fn fresnel_(c0: f32, n: f32) -> f32 {
  let c = clamp(c0, 0.0, 1.0); let g = sqrt(max(n * n - 1.0 + c * c, 0.0)); let a = (g - c) / (g + c);
  let e = (c * (g + c) - 1.0) / (c * (g - c) + 1.0); return 0.5 * a * a * (1.0 + e * e);
}
// What the water of this pixel mirrors, for the pass that puts things and land into it (engine/surface/mirror.wgsl): the way the ray goes on, how much of
// what comes from there reaches the eye, and the sky's light that is in the picture for it.
struct StillWater { way: vec3f, share: f32, sky: vec3f }
var<private> mirrored: StillWater;
fn mirrored_less(w: f32) { mirrored.share *= w; mirrored.sky *= w; }
// 12 bits for each of the two numbers of the way, 8 for the root of the share; 0: no water.
fn mirrored_word() -> u32 {
  let s = u32(clamp(sqrt(mirrored.share), 0.0, 1.0) * 255.0 + 0.5);
  if (s == 0u) { return 0u; }
  let n = mirrored.way / (abs(mirrored.way.x) + abs(mirrored.way.y) + abs(mirrored.way.z));
  let q = select(n.xy, (1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)), n.z < 0.0);
  let i = vec2u(clamp(q * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * 4095.0 + 0.5);
  return i.x | (i.y << 12u) | (s << 24u);
}
// Light a water surface sends to the eye. up: unit, view axes; n: its mean normal here; rough: spread of the slopes not drawn (both ways together);
// deep: m of water; bed: share of light the ground under it sends back; warm: K; near: how much air the mirrored sky needs (0: a table will do).
fn water_light(b: Ball, up: vec3f, n: vec3f, d: vec3f, f: Fall, h: f32, deep: f32, bed: vec3f, rough: f32, warm: f32, silt: f32, foam: f32) -> vec3f {
  let ior = living.soak.w;
  let v = max(-dot(n, d), 0.02);
  let sd = sqrt(0.5 * rough);
  // Slopes that face the eye are seen more: at a low look the mean mirror stands up (after Bruneton and others 2010).
  let fr = clamp(fresnel_(max(v, 0.0) + 0.7 * sd * (1.0 - v), ior), 0.0, 1.0);
  var r = reflect(d, normalize(n - 0.7 * sd * (1.0 - v) * normalize(d + up * 1e-4)));
  let ru = dot(r, up);
  if (ru < 0.02) { r = normalize(r + up * (0.04 - ru)); }
  let eye = up * (b.radius + h);
  let sky = life_air(b, eye, r, 0.0, 1e30, 10u);
  let cloud = cloud_mirror(b, eye, r, sd, f);
  var o = fr * sky.light;
  if (cloud.place < 1e29) {
    // The air before the cloud lies over it; the light of the air behind passes it.
    let ahead = life_air(b, eye, r, 0.0, cloud.place, 6u);
    o = fr * (ahead.light + ahead.soft * cloud.light + cloud.veil * max(sky.light - ahead.light, vec3f(0.0)));
  }
  mirrored = StillWater(r, fr * (1.0 - foam), o * (1.0 - foam));
  // Water sends back what its body scatters, and what of the ground shows through it.
  let a = living.soak.rgb + silt * vec3f(0.06, 0.18, 0.5) * select(0.0, 1.0, living.soak.g < 2.0);
  let s = living.murk.rgb + silt * vec3f(0.16, 0.12, 0.07) * select(0.0, 1.0, living.soak.g < 2.0);
  let whole = 0.33 * s / max(a + s, vec3f(1e-9));
  let seen = whole + (bed - whole) * exp(-min(2.3 * (a + s) * max(deep, 0.0), vec3f(60.0)));
  var down = f.sky * 0.94;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    let l = f.ways[k];
    if (all(f.beams[k] <= vec3f(0.0))) { continue; }
    let c = max(dot(n, l), 0.0);
    down += f.beams[k] * c * (1.0 - fresnel_(c, ior));
    // The sun on the slopes that mirror it: their share is a normal spread of slopes (Cox and Munk 1954), widened by the sun's own disc.
    let half_ = normalize(l - d);
    let hn = dot(half_, n);
    if (hn > 0.05) {
      let var2 = rough + 2.2e-5;
      let t2 = (1.0 - hn * hn) / (hn * hn);
      let shape = exp(-min(t2 / var2, 60.0)) / (PI_L * var2 * hn * hn * hn * hn);
      let hid = 1.0 / (1.0 + sd * (0.5 / max(v, 0.03) * 0.2 + 0.1 / max(c, 0.03)));
      o += f.beams[k] * fresnel_(dot(half_, l), ior) * shape * hid / (4.0 * max(v, 0.03 + 0.6 * sd));
    }
  }
  o += (1.0 - fr) * down / PI_L * seen * 0.55;
  o += (1.0 - fr) * black(warm);
  // Foam: many small drops, white where water does not swallow the light.
  let white = 0.55 * exp(-min(living.soak.rgb * 0.002, vec3f(30.0)));
  var on = f.sky;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * max(dot(up, f.ways[k]), 0.0); }
  return mix(o, white * on / PI_L + (1.0 - white) * black(warm), foam);
}

// Two numbers of the ground's state, as the pages keep them (living/relief.ts): soaked; share and depth of fresh water.
fn land_wet(off: vec3f, level: f32) -> vec2f {
  let f = face_spot(off);
  let l = u32(level);
  let t = level - f32(l);
  let a = page_spot(f, l);
  var o = read_page(land_state, a, a.node).yz;
  if (t > 0.02) { let c = page_spot(f, l + 1u); o = mix(o, read_page(land_state, c, c.node).yz, t); }
  return o;
}

fn life_land(b: Ball, hit: LandHit, d: vec3f) -> vec3f {
  let p = to_ground(hit.at);
  let lie = land_lie(hit.off, hit.level);
  let n = normalize(p - lie.slope);
  let n_view = to_view(normalize(p - lie.slope - lie.grain));
  var edge = vec4f(0.0);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { edge[k] = land_edge(p, hit.off, hit.h, to_ground(sun_way(BodyPoint(b.id, hit.at, 0.0, hit.h), k)), lie.slope, hit.level); }
  let f = falls(b, hit.at, hit.h, edge, n_view);
  let state = land_wet(hit.off, hit.level);
  let spread = min(0.5 * lie.spread + 0.5 * dot(lie.strewn, vec4f(1.0)), 0.6);
  // Leaves stand up and shade one another: rougher than bare ground.
  let rough = min(spread + 0.35 * lie.soils[SOIL_LEAVES], 0.8);
  var on = f.sky * 0.5 * (1.0 + dot(n, p));
  if (lands.bodies[ground].width != 0.0) {
    // Ground of an old maker (land/made.ts): its own law, its own sky over each slope, and light from the ground round it, as land_light has them.
    let level = falls(b, hit.at, hit.h, vec4f(-1.0), hit.at);
    let near = select(vec2f(0.6, 0.5), vec2f(0.55, 1.0), lands.bodies[ground].width < -1.5);
    on = f.sky * (1.0 - lie.closed) + lie.closed * lie.sent * near.y * f.sky;
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * made_law(n_view, f.ways[k], -d, min(lie.spread, 0.5), vec3f(1.0), lands.bodies[ground].surge, lands.bodies[ground].width) + lie.closed * lie.sent * near.x * level.beams[k] * max(dot(hit.at, level.ways[k]), 0.0); }
  } else { for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * land_law(n_view, f.ways[k], -d, rough); } }
  // Soaked soil is darker: light goes round in the water between its grains (Lekner and Dorf 1988). Leaves and snow are not soil.
  let soil = clamp(1.0 - lie.soils[SOIL_LEAVES] - lie.soils[SOIL_SNOW], 0.0, 1.0);
  let sent = max(lie.sent + lie.soils[SOIL_SANDSTONE] * lie.sand * living.sand.rgb, vec3f(0.0)) * mix(vec3f(1.0), vec3f(0.45) + 0.5 * lie.sent, state.x * soil * 0.8);
  let place = heat_place(n);
  let cool = living.wind.w * max(hit.h, 0.0);
  var glow = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) { if (lie.soils[i] > 0.0) { glow += lie.soils[i] * glow_at(i, level_heat(place, i) - cool).rgb; } }
  var o = sent * on / PI_L + glow;
  let share = clamp(2.0 * state.y, 0.0, 1.0);
  if (share > 0.004) {
    let q = max(2.0 * state.y - 1.0, 0.0);
    let cold = level_heat(place, SOIL_STAINED) - cool;
    let ice = smoothstep(living.murk.w - 2.0, living.murk.w - 9.0, cold);
    // An old landform with water (land/made.ts, `wet`) has painted what is seen down through it: its light comes back whole, as from no depth.
    let shown = lands.bodies[ground].width == -1.0 && lands.bodies[ground].surge > 0.5;
    var w = water_light(b, hit.at, hit.at, d, f, hit.h, select(60.0 * q * q + 0.6, 0.0, shown), select(lie.sent, lie.sent / 0.55, shown), 0.004, cold, 0.55, 0.0);
    if (ice > 0.0) { w = mix(w, lands.bodies[ground].soils[SOIL_SNOW].sent * 0.8 * on / PI_L + glow_at(SOIL_SNOW, cold).rgb, ice); }
    mirrored_less(share * (1.0 - ice));
    o = mix(o, w, share);
  }
  return o;
}

fn life_sea(b: Ball, at: vec3f, d: vec3f, far: f32, pixel: f32) -> vec3f {
  let p = life_ground(at);
  let w1 = weather(p, 1);
  let ice = weather(p, 0).w;
  let f = falls(b, at, 0.0, vec4f(0.0), at);
  var deep = 3000.0;
  var bed = vec3f(0.2);
  if (b.land > 0.5) {
    let off = p - lands.bodies[ground].under;
    let level = land_level(lands.bodies[ground].texel * max(far * lands.bodies[ground].pixel, 1e-7), face_spot(off).front);
    deep = max(-1e3 * land_h(off, level), 0.0);
    if (deep < 60.0) { let lie = land_lie(off, level); bed = max(lie.sent + lie.soils[SOIL_SANDSTONE] * lie.sand * living.sand.rgb, vec3f(0.0)); }
  }
  let kelvin = w1.x * 400.0;
  let blow = max(w1.z * 40.0, 1.0);
  let s = waves_at(b, at, d, far, pixel, blow, deep);
  // Whitecaps by wind (Monahan and O'Muircheartaigh 1980), and the surf where the ground comes up.
  let caps = min(3.84e-6 * pow(blow, 3.41) + s.w, 0.8);
  let silt = 0.35 * exp(-deep / 12.0);
  var o = water_light(b, at, s.xyz, d, f, 0.0, deep, bed, waves_left, kelvin, silt, caps);
  if (ice > 0.003) {
    // Floes: snow on top, dark water in the leads between.
    var on = f.sky;
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * max(dot(at, f.ways[k]), 0.0); }
    let snow = select(vec3f(0.7), lands.bodies[ground].soils[SOIL_SNOW].sent, b.land > 0.5);
    mirrored_less(1.0 - ice);
    o = mix(o, snow * 0.85 * on / PI_L + (1.0 - snow) * black(kelvin - 4.0), ice);
  }
  return o;
}

// The planes of the cloud may be coarser than the picture. Their distance belongs to the ray through the middle of their own pixel; what two rays side by side
// share is the height of the cloud. So this pixel's own ray is brought to that height: else the ground beside it would seem to lie before the cloud.
fn cloud_on_ray(b: Ball, eye: vec3f, d: vec3f, uv: vec2f, place: f32) -> f32 {
  let there = normalize(vec3f((uv - 0.5) * view.size / view.focal, -1.0));
  let r = length(eye + there * place);
  let e = (b.dist - r) * (b.dist + r);
  let c = dot(eye, d);
  let q = c * c - e;
  if (q <= 0.0) { return place; }
  let root = sqrt(q);
  // From above, down to it; from below, up to it.
  let t = select(-e / (c + root), select(place, e / (-c + root), c < 0.0), e > 0.0);
  return select(place, t, t > 0.0 && abs(t - place) < 0.5 * place);
}

// Cloud of one pixel as seen before a surface, from the four pixels of the planes round it. Each has a ray of its own: what it met beyond the surface is
// not before it, and past the ball's edge the rays that ended on the ball say nothing of the sky. Without this the light over the horizon runs into the sea.
struct Puffs { cloud: vec4f, place: f32 }
var<private> puff_rays: array<vec4f, 4>;
var<private> puff_places: array<f32, 4>;     // brought to this pixel's own ray
var<private> puff_shares: array<f32, 4>;
var<private> puff_ends: array<bool, 4>;      // the ray ended on the ball
fn puffs_read(b: Ball, eye: vec3f, d: vec3f, id: vec2u) {
  let across = vec2f(textureDimensions(t_cloud_place));
  let q = (vec2f(id) + 0.5) / view.size * across - 0.5;
  let low = floor(q);
  let f = q - low;
  for (var i = 0u; i < 4u; i++) {
    let o = vec2f(f32(i & 1u), f32(i >> 1u));
    let texel = clamp(low + o, vec2f(0.0), across - 1.0);
    let uv = (texel + 0.5) / across;
    let way = normalize(vec3f((uv - 0.5) * view.size / view.focal, -1.0));
    let to = dot(eye, way);
    puff_ends[i] = to < 0.0 && to * to > (b.dist - b.radius) * (b.dist + b.radius);
    puff_rays[i] = textureLoad(t_cloud, vec2u(texel), 0);
    puff_places[i] = cloud_on_ray(b, eye, d, uv, cloud_place(textureLoad(t_cloud_place, vec2u(texel), 0).x));
    puff_shares[i] = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
  }
}
// far: km to the surface; 1e29 and more: the open sky.
fn puffs_before(far: f32) -> Puffs {
  let sky = far > 1e29;
  var sum = vec4f(0.0);
  var all = 0.0;
  var place = vec2f(0.0);
  for (var i = 0u; i < 4u; i++) {
    if (sky && puff_ends[i]) { continue; }
    let w = puff_shares[i];
    all += w;
    if (puff_places[i] >= far) { sum.a += w; continue; }
    let v = puff_rays[i];
    sum += w * v;
    place += w * max(1.0 - v.a, 0.0) * vec2f(puff_places[i], 1.0);
  }
  if (all < 1e-3 || place.y < 1e-6) { return Puffs(vec4f(0.0, 0.0, 0.0, 1.0), 1e30); }
  return Puffs(sum / all, place.x / place.y);
}

// Of two waters in one pixel the one that shows more is kept. pass_: what air and cloud before it let through.
fn mirrored_seen(m: StillWater, pass_: vec3f) {
  let share = m.share * dot(pass_, vec3f(1.0 / 3.0));
  if (share > mirrored.share) { mirrored = StillWater(m.way, share, m.sky * pass_); }
}
struct Alive { light: vec3f, through: vec3f, dist: f32 }
// The whole of a living ball on one ray.
fn life(b: Ball, id: vec2u, d: vec3f, cos_t: f32, half2: f32, inside: f32, r_px: f32, pixel: f32) -> Alive {
  let eye = -b.dir * b.dist;
  let thin = 1.0 / (24.0 * r_px);
  let half_ = b.dist * sqrt(max(half2, 0.0));
  let round = b.power / max(b.dist * cos_t + half_, 1e-9);     // to the sphere of level 0
  var c = clamp(0.5 + inside - thin, 0.0, 1.0);
  if (cos_t <= 0.0 && b.sin_a < 0.7) { c = 0.0; }
  var light = vec3f(0.0);
  var left = 1.0;
  var dist = 0.0;
  if (living.clouds != 0u) { puffs_read(b, eye, d, id); }
  var parts: array<vec4f, 2>;      // light and cover of what is met, near first
  var wets: array<StillWater, 3>;    // what the water in each mirrors; the last has none
  mirrored = StillWater();
  var fars = vec2f(1e30);
  if (living.kind == 1u) {
    if (c > 0.0) { let at = normalize(eye + d * select(b.dist * cos_t, round, half2 > 0.0)); parts[0] = vec4f(giant_light(b, at, d, pixel * b.dist / b.radius), c); fars.x = select(b.dist * cos_t, round, half2 > 0.0); }
  } else {
    var land = LandHit();
    if (b.land > 0.5) {
      ground = u32(b.land) - 1u;
      land = land_hit(d * (b.dist * cos_t) - b.dir * b.dist, d, b.dist * cos_t, b.power, half2 * b.dist * b.dist, thin);
    }
    let sea = living.soak.w > 1.0;
    let sea_far = select(b.dist * cos_t, round, half2 > 0.0);
    var first = 0u;
    // Land above the sea comes first; the sea covers what lies lower.
    if (land.cover > 0.0 && (!sea || land.h > 0.0 || c <= 0.0)) { parts[0] = vec4f(life_land(b, land, d), land.cover); fars[0] = land.far; first = 1u; wets[0] = mirrored; mirrored = StillWater(); }
    if (sea && c > 0.0 && (first == 0u || land.cover < 1.0)) { parts[first] = vec4f(life_sea(b, normalize(eye + d * sea_far), d, sea_far, pixel), c); fars[first] = sea_far; wets[first] = mirrored; }
    if (b.land < 0.5 && !sea && c > 0.0) { parts[0] = vec4f(leaving(b, normalize(eye + d * sea_far), 1.0), c); fars[0] = sea_far; }
  }
  // Air and cloud before each part, and past the ball.
  var shut = 1.0;
  var through = vec3f(0.0);
  mirrored = StillWater();
  for (var i = 0u; i < 3u; i++) {
    let last = i == 2u;
    let part = select(parts[min(i, 1u)], vec4f(0.0, 0.0, 0.0, 1.0), last);
    if (part.a <= 0.0 || shut <= 0.0) { continue; }
    let far = select(fars[min(i, 1u)], 1e30, last);
    let w = shut * part.a;
    shut *= 1.0 - part.a;
    var c_ = Puffs(vec4f(0.0, 0.0, 0.0, 1.0), 1e30);
    if (living.clouds != 0u) { c_ = puffs_before(far); }
    if (c_.cloud.a < 0.9999 && c_.place < far) {
      let place = c_.place;
      let cloud = c_.cloud;
      let ahead = life_air(b, eye, d, 0.0, place, LIFE_STEPS);
      let veil = cloud_veil(cloud.a);
      let h = length(eye + d * place) - b.radius;
      // The march knows one depth and no loss: other bands take their own share of both.
      let puff = cloud.rgb * cloud_suns(b, eye + d * place) * (1.0 - veil) / max(1.0 - cloud.a, 1e-4) * living.spent.rgb + (1.0 - veil) * (1.0 - living.spent.rgb * 0.9) * exp(tab_at(1, high_x(h)));
      // The air behind is what the whole way has less what lies before: a cloud that thins to nothing leaves the clear sky, with no line where it ends.
      let haze = life_air(b, eye, d, 0.0, far, LIFE_STEPS);
      light += w * (ahead.light + ahead.soft * puff + veil * (max(haze.light - ahead.light, vec3f(0.0)) + haze.soft * part.rgb));
      mirrored_seen(wets[i], w * veil * haze.soft);
      if (last) { through += w * veil * haze.sharp; if (dist == 0.0) { dist = place; } }
    } else {
      let haze = life_air(b, eye, d, 0.0, far, LIFE_STEPS);
      light += w * (haze.light + haze.soft * part.rgb);
      mirrored_seen(wets[i], w * haze.soft);
      if (last) { through += w * haze.sharp; }
    }
    if (dist == 0.0 && !last) { dist = far; }
  }
  return Alive(light, through, dist);
}
