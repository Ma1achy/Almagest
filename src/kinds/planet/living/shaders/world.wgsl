// A planet with sea, weather and thick air, in place of a ball's own part of the trace (src/kinds/planet/living/compose.ts puts it there).
// One ball at a time is alive: the one that `living` names. Everything else is drawn by the trace as before. Lengths in km, light as in trace.wgsl.
struct Living {
  body: u32, kind: u32, clouds: u32, waves: u32,   // its row; 0 ground, 1 giant; 1: the cloud planes are there, 2: those of the old weather (kinds/weather/march/picture.wgsl); waves: 1 the sea's, 2 a river's (stream.wgsl)
  axes: array<vec4f, 3>,        // the view's axes on the ground's, as LandBody has them
  soak: vec4f, murk: vec4f,     // of its sea: light taken and sent back, per m; w: refractive index; warmth at which it freezes, K
  veil: vec4f, spent: vec4f,    // of cloud, by band: depth over that at 0.55 um; share of its light a deep cloud keeps. w: height the tables end, km; gravity over the Earth's
  wind: vec4f, seconds: vec4f,  // m/s: strong wind of the seas; -; mean warmth; - . seconds of its weather, of its waves (each within a day); 1: its water has a record of its own
  band: vec4f, pale: vec4f, dark: vec4f, red: vec4f,   // of a ball of gas (giant.wgsl)
  gusts: vec4f, eye: vec4f,     // wind of the waves below the eye, m/s: steady, gusty; its way on their plane. The eye over the mean sea, m; 1: near it or under
  east: vec4f, north: vec4f,    // of the plane the waves are worked out in (view axes); w: the eye's place on it, m
  sand: vec4f,                  // what quartz sand sends back over the dry world's red sandstone, whose row it has
  gas: vec4f,                   // of a ball of gas too
  deep: vec4f, turquoise: vec4f, floe: vec4f,   // of the old weather's sea: light sent back by deep and by shallow water, by ice
  was: array<vec4f, 3>, moved: vec4f,           // the old weather's picture: its axes (right, down, back) and its eye, km, on the axes of this view. w: its focal length, width, height, px; share of what is seen that is of this very view: 0 or 1, or between them, where t_cloud has this view's layers and in a strip under them the picture they come in over
  over: array<vec4f, 3>,                        // of the sky's dome that the old water mirrors: its east, north and up on the axes of this view; w of the first: 1: it is there
  place_x: vec4f, place_y: vec4f,   // axes of a place with floating islands (view axes); w: the eye's place on them, m
  rims: array<vec4f, 12>,       // those islands (rims.wgsl); all 0 without any
  // Three rows, 64 wide: 0 light taken by gas a km, by root of the height; 1 log of a black body's light at that height; 2 the same by warmth, 100 to 420 K. Here and not in a buffer of their own: the trace has few to give (tests/unit/body-budget.test.ts).
  tabs: array<vec4f, 192>,
}
@group(2) @binding(0) var<uniform> living: Living;
@group(0) @binding(25) var water_mirror: texture_storage_2d<rgba32uint, write>;   // for engine/surface/mirror.wgsl; one texel where nobody asks
@group(2) @binding(1) var smooth_wrap: sampler;               // round the globe, not over the poles
@group(2) @binding(2) var t_weather: texture_2d_array<f32>;   // longitude by sine of latitude. 0: heaped, layered, high cloud, sea ice. 1: warmth over 400 K, rain over 8 m, wind over 40 m/s, -
@group(2) @binding(4) var t_cloud: texture_2d_array<f32>;     // cloud of this pixel for a sun of one unit, without the air before it; w: what passes. Or the five layers of the old weather
@group(2) @binding(5) var t_cloud_place: texture_2d<u32>;
// Rows of substances (kinds/planet/land/relief.ts listOf; tests/unit/body-rows.test.ts holds them to it).
const SOIL_SANDSTONE = 1u;
const SOIL_STAINED = 3u;
const SOIL_LEAVES = 6u;
const SOIL_SNOW = 7u;
const LIFE_STEPS = 30u;
// Of those, for an eye low in the air, so many go evenly over the first km: shafts of light and the shadow of mountains in the haze are no longer than a valley.
const NEAR_STEPS = 18u;
const NEAR_KM = 12.0;
const LIFE_SUNS = 4u;
const PI_L = 3.14159265;

fn life_ground(v: vec3f) -> vec3f { return living.axes[0].xyz * v.x + living.axes[1].xyz * v.y + living.axes[2].xyz * v.z; }
fn life_view(v: vec3f) -> vec3f { return vec3f(dot(living.axes[0].xyz, v), dot(living.axes[1].xyz, v), dot(living.axes[2].xyz, v)); }
fn tab_at(row: i32, x: f32) -> vec3f { let q = clamp(x, 0.0, 1.0) * 62.999; let i = i32(q); return mix(living.tabs[64 * row + i].rgb, living.tabs[64 * row + i + 1].rgb, q - f32(i)); }
fn black(kelvin: f32) -> vec3f { return exp(tab_at(2, (kelvin - 100.0) / 320.0)); }
fn high_x(h: f32) -> f32 { return sqrt(max(h, 0.0) / living.veil.w); }
fn weather(p: vec3f, layer: i32) -> vec4f { return textureSampleLevel(t_weather, smooth_wrap, vec2f(atan2(p.y, p.x) / (2.0 * PI_L) + 0.5, 0.5 + 0.5 * p.z), layer, 0.0); }

// #import ./shade.wgsl
// #import ./rims.wgsl
// #import ./stream.wgsl
// #import ./stream-read.wgsl

// Still the same for one pixel, even over neighbours: where in its step the shadow is asked for, so that coarse steps leave grain and no rings.
var<private> air_own: f32 = 0.5;
fn air_grain(id: vec2u) -> f32 { return fract(52.9829189 * fract(0.06711056 * f32(id.x) + 0.00583715 * f32(id.y))); }
// Does land stand between a place in the air (from the ball's centre, view axes, km) and a low sun? 1: no. A few looks along the way, each on ground averaged as widely as they lie apart.
const LAND_LOOKS = 4u;
const LAND_LOOK_KM = 9.0;
fn land_clear(b: Ball, p: vec3f, l: vec3f) -> f32 {
  if (b.land < 0.5) { return 1.0; }
  let r = length(p);
  let up = dot(p, l) / r;
  let over = lands.bodies[ground].top - (r - b.radius);
  if (over <= 0.0 || up > 0.5) { return 1.0; }
  let reach = min(over / max(up, 0.02), LAND_LOOK_KM);
  var open = 1.0;
  for (var i = 0u; i < LAND_LOOKS; i++) {
    let x = (f32(i) + 0.4 + 0.6 * air_own) / f32(LAND_LOOKS);
    let s = reach * x * sqrt(x);
    let q = p + l * s;
    let far = length(q);
    let off = life_ground(q / far) - lands.bodies[ground].under;
    let wide = reach * 0.3 * sqrt(x);
    let stands = land_h(off, land_level(wide, face_spot(off).front)) - (far - b.radius);
    // Its edge is as soft as the sun is wide, and as the look is coarse.
    open = min(open, smoothstep(0.02 * s + 0.01, -0.02 * s - 0.01, stands));
    if (open <= 0.0) { return 0.0; }
  }
  return open;
}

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
  let low = steps == LIFE_STEPS && length(eye) - b.radius < 3.0;
  let near = select(t0, min(t0 + NEAR_KM, t1), low);
  var before = t0;
  for (var i = 0u; i < steps; i++) {
    let x = f32(i + 1u) / f32(steps);
    var t = mix(t0, t1, select(x, x * x, inside));
    let close = low && i < NEAR_STEPS;
    if (close) { t = mix(t0, near, f32(i + 1u) / f32(NEAR_STEPS)); }
    else if (low) { let y = f32(i + 1u - NEAR_STEPS) / f32(steps - NEAR_STEPS); t = mix(near, t1, y * y); }
    let dt = t - before;
    if (dt <= 0.0) { continue; }
    let p = side + d * (along + 0.5 * (t + before));
    let asked = side + d * (along + mix(before, t, air_own));
    let last = before;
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
      var lit = shade_pass(select(p, asked, close), l.dir, k);
      if (close && k == 0u && lit > 0.003) {
        lit *= land_clear(b, asked, l.dir);
        if (air.mist.x > 0.0 && lit > 0.003) { lit *= exp(-0.45 * mist_depth((asked + b.dir * b.dist) * 1000.0, l.dir, 2u)); }
      }
      // #place life_haze
      source += l.light * lit * air_beam(h, dot(n, l.dir), b.radius) * (g * 0.0596831 * (1.0 + mu * mu) + m * air.scatter.rgb * air_phase(mu));
      source += l.later * air_later(h, up) * (g + m * (air.scatter.rgb + air.taken.rgb - air.dust.rgb));
    }
    let soft = g + m * air.taken.rgb + own;
    let left = exp(-soft * dt);
    o.light += o.soft * source * select((1.0 - left) / max(soft, vec3f(1e-12)), vec3f(dt), soft * dt < vec3f(1e-4));
    o.soft *= left;
    o.sharp *= exp(-(g + m * air.dust.rgb + own) * dt);
    if (mist_hits > 0u) { o = mist_met(o, last, t); }
  }
  if (air.mist.z > 0.0 && steps == LIFE_STEPS && start <= 0.0 && inside) { o.light += lamps_air((eye + b.dir * b.dist) * 1000.0, d, length(eye) - b.radius, end); }
  return o;
}
// The mist on a ray, under the clouds that hang over it.
fn life_mist(b: Ball, eye: vec3f, d: vec3f, end: f32) {
  mist_hits = 0u;
  if (air.mist.x < 1.0) { return; }
  // The nearest body tells for all: they hang together.
  let at = mist_mid(mist_body(0u)) / 1000.0 - b.dir * b.dist;
  let up = normalize(at);
  var dim = vec4f(1.0);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { dim[k] = shade_pass(at, sun_way(BodyPoint(b.id, up, 0.0, length(at) - b.radius), k), k); }
  mist_gather(b, eye, d, end, air_own, dim);
}
// What the gases above a height leave of the light that comes down at this cosine: a few steps, for sunlight at the ground.
fn life_down(h: f32, mu: f32) -> vec3f {
  var sum = vec3f(0.0);
  let c = max(mu, 0.02);
  for (var i = 0u; i < 6u; i++) { let x = (f32(i) + 0.5) / 6.0; let z = h + (living.veil.w - h) * x * x; sum += tab_at(0, high_x(z)) * (living.veil.w - h) * 2.0 * x / 6.0; }
  return exp(-sum / c);
}

var<private> falls_lamps = true;
struct Fall { beams: array<vec3f, 4>, ways: array<vec3f, 4>, sky: vec3f, open: vec3f, lamps: vec3f }   // sunlight on a face turned to it, and the light of the whole sky on level ground, with that of lamps near by on the face; then the two apart
// Light at a place `up` (unit, view axes) at height h; edge: sine of the height of the ground's edge for each sun.
fn falls(b: Ball, up: vec3f, h: f32, edge: vec4f, n: vec3f) -> Fall {
  var o: Fall;
  let p = up * (b.radius + h);
  if (living.clouds == 2u) { o = old_falls(b, up, h, edge); } else { o = new_falls(b, up, h, edge); }
  // Things in the way darken the direct light alone; the sky's is added after, and elsewhere.
  let there = 1e3 * (p + b.dir * b.dist);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    // #place life_sun
    if (air.mist.x > 0.0 && air.body == b.id && any(o.beams[k] > vec3f(0.0))) { o.beams[k] *= exp(-0.45 * mist_depth(there, o.ways[k], 3u)); }
  }
  o.open = o.sky;
  if (falls_lamps && air.mist.z > 0.0 && air.body == b.id) { o.lamps = lamps_on(there, n); o.sky += o.lamps; }
  return o;
}
fn new_falls(b: Ball, up: vec3f, h: f32, edge: vec4f) -> Fall {
  var o: Fall;
  let p = up * (b.radius + h);
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    // With the ground's edge in its way, and then without: that one lights the sky.
    var l: Lit;
    var free = vec3f(0.0);
    for (var q = 0u; q < twice(); q++) {
      let one = light_at(BodyPoint(b.id, up, select(edge[k], -1.0, q == 1u), h), k);
      if (q == 0u) { l = one; } else { free = one.soft; }
    }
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
// And for what stands in it (engine/surface/under.wgsl): the light from within it, what of a thing's light its surface lets up; m to the bed on this ray; how steeply that goes down.
struct StillWater { way: vec3f, share: f32, sky: vec3f, lets: f32, within: vec3f, bed: f32, fall: f32 }
var<private> mirrored: StillWater;
fn mirrored_less(w: f32) { mirrored.share *= w; mirrored.sky *= w; mirrored.lets *= w; mirrored.within *= w; }
fn mirrored_under() -> u32 { return (pack2x16float(vec2f(clamp(mirrored.bed, 0.0, 6e4), 0.0)) & 0xffffu) | (u32(clamp(mirrored.fall, 0.0, 1.0) * 255.0 + 0.5) << 16u) | (u32(clamp(mirrored.lets, 0.0, 1.0) * 255.0 + 0.5) << 24u); }
// 12 bits for each of the two numbers of the way, 8 for the root of the share; 0: no water.
fn mirrored_word() -> u32 {
  let s = u32(clamp(sqrt(mirrored.share), 0.0, 1.0) * 255.0 + 0.5);
  if (s == 0u) { return 0u; }
  let n = mirrored.way / (abs(mirrored.way.x) + abs(mirrored.way.y) + abs(mirrored.way.z));
  let q = select(n.xy, (1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)), n.z < 0.0);
  let i = vec2u(clamp(q * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * 4095.0 + 0.5);
  return i.x | (i.y << 12u) | (s << 24u);
}
// The hit's place on the maker's axes, m: `east` and `north` are its axes, and w the eye's place on them.
fn stream_place(d: vec3f, far: f32) -> vec2f { return vec2f(dot(d, living.east.xyz), dot(d, living.north.xyz)) * far * 1e3 + vec2f(living.east.w, living.north.w); }
// Where this water lies: from the place under the eye, on the ground's axes, exact; w: 1 where that is said. Set before water_light, for the land that it mirrors.
var<private> water_place: vec4f;
// The way from the place under the eye to what the eye sees `far` km off along d, over the radius, without taking two like numbers from each other.
fn place_off(b: Ball, d: vec3f, far: f32) -> vec4f { if (b.land < 0.5) { return vec4f(0.0); } return vec4f((lands.bodies[ground].under * lands.bodies[ground].above + life_ground(d) * far) / b.radius, 1.0); }
// Land that water mirrors: its light through the air before it; w: share of the ray that it stops. Where the picture itself shows that land it comes over this (engine/surface/mirror.wgsl): this is what stands there for a
// hill beside the picture, or behind another.
// First where it is; the light that falls there is asked for with that of the water itself, and the air on the way with the sky's (life).
fn land_in_water(b: Ball, up: vec3f, h: f32, r: vec3f) -> LandAhead {
  if (b.land < 0.5 || water_place.w < 0.5) { return LandAhead(); }
  let met = land_ahead(life_ground(up), water_place.xyz, h, life_ground(r));
  // What lies under the sea is water, and mirrors the sky.
  if (met.share <= 0.0 || (living.soak.w > 1.0 && met.h <= 0.0)) { return LandAhead(); }
  return met;
}
fn land_in_water_up(met: LandAhead) -> vec3f { return to_view(normalize(lands.bodies[ground].under + met.off)); }
// What it sends on, before the air. f: the light there.
fn land_in_water_light(b: Ball, met: LandAhead, lie: Lie, r: vec3f, f: Fall) -> vec3f {
  let there = normalize(lands.bodies[ground].under + met.off);
  let n = normalize(there - lie.slope);
  var on = f.sky * 0.5 * (1.0 + dot(n, there));
  for (var k = 0u; k < min(view.sources, ABOUT_SUNS); k++) {
    let c = land_law(to_view(n), f.ways[k], -r, 0.3);
    if (c > 0.0) { on += f.beams[k] * c * about_lit(b.id, k, met.off, met.h, to_ground(f.ways[k]), max(0.06 * met.far, 0.004)); }
  }
  let sent = max(lie.sent + lie.soils[SOIL_SANDSTONE] * living.sand.rgb, vec3f(0.0));
  return sent * on / PI_L;
}
// Light a water surface sends to the eye. up: unit, view axes; n: its mean normal here; rough: spread of the slopes not drawn (both ways together);
// deep: m of water; bed: share of light the ground under it sends back; warm: K; near: how much air the mirrored sky needs (0: a table will do).
var<private> foam_there: f32;      // the old sea: 1 its water, 2 its foam as well
var<private> sea_tall: f32;        // its height under this wind, m
var<private> waves_far: f32;       // m to the water
var<private> deep_within: vec3f;   // what of it comes from within, not off the surface
var<private> deep_water: vec4f;    // its light where the bed still shows a little; w: its share
// Set before water_light by who knows more of the water: light from air beaten into it, and the share that turns back there; lumps of its foam.
var<private> water_air: vec4f;
var<private> water_lump: f32;
// Of the first sun's light on the bed, how much more or less than under still water.
var<private> water_net: f32 = 1.0;
// What is known of water before any light is asked for. n: its mean normal, view axes; share: of the pixel, 0: there is none; ice: of the water.
struct Wet { n: vec3f, deep: f32, bed: vec3f, rough: f32, warm: f32, silt: f32, foam: f32, share: f32, ice: f32 }
// Where the bed that shows through it lies, if that has to be asked: off, as land_lie takes it; w: its level, under 0: `bed` is known.
var<private> wet_bed: vec4f;
// The way its mirror sends the look on, and how much of that it sends.
struct WaterWay { r: vec3f, fr: f32, v: f32, sd: f32 }
fn water_way(up: vec3f, n: vec3f, d: vec3f, rough: f32) -> WaterWay {
  let v = max(-dot(n, d), 0.02);
  let sd = sqrt(0.5 * rough);
  // Slopes that face the eye are seen more: at a low look the mean mirror stands up (after Bruneton and others 2010).
  let fr = clamp(fresnel_(max(v, 0.0) + 0.7 * sd * (1.0 - v), living.soak.w), 0.0, 1.0);
  var r = reflect(d, normalize(n - 0.7 * sd * (1.0 - v) * normalize(d + up * 1e-4)));
  let ru = dot(r, up);
  if (ru < 0.02) { r = normalize(r + up * (0.04 - ru)); }
  return WaterWay(r, fr, v, sd);
}
fn water_old() -> bool { return living.clouds == 2u && living.over[0].w > 0.5; }
// land: that it mirrors; w: share of the ray it stops. sky: the air on that way; cloud: what hangs there; ahead: the air before the cloud.
fn water_light(b: Ball, up: vec3f, wet: Wet, d: vec3f, f: Fall, h: f32, way: WaterWay, land: vec4f, sky: Haze, ahead: Haze, cloud: Mirrored) -> vec3f {
  let ior = living.soak.w;
  let n = wet.n; let deep = wet.deep; let bed = wet.bed; let rough = wet.rough; let warm = wet.warm; let silt = wet.silt; let foam = wet.foam;
  let v = way.v; let sd = way.sd; let r = way.r;
  var fr = way.fr;
  let old = water_old();
  var o = vec3f(0.0);
  if (old) {
    let l = light_at(BodyPoint(b.id, up, 0.0, h), 0u);
    let m = old_mirror(up, n, d, select(vec3f(0.5 * rough, 0.5 * rough, 0.0), waves_ways, waves_ways.x > 0.0), ior, l.dir, l.light * old_plane(2).rgb * old_plane(2).w, l.whole, l.width);
    o = m.rgb; fr = m.w;
    o = mix(o, fr * land.rgb, land.w);
    // The old sea's own water, crests and foam, where the bed is out of sight.
    if (foam_there > 0.5 && deep > 10.0) {
      let e = living.east.xyz; let a = living.north.xyz; let nz = max(dot(n, up), 0.05); var froth = Froth(0.0, 0.0, 0.0, 0.0); if (foam_there > 1.5) { froth = froth_at(waves_rest, living.gusts.y, waves_over); }
      let own = old_wet(m, -vec2f(dot(n, e), dot(n, a)) / nz, -vec3f(dot(d, e), dot(d, a), dot(d, up)), vec3f(dot(l.dir, e), dot(l.dir, a), dot(l.dir, up)), waves_rest, waves_high, froth, f.beams[0], f.sky, sea_tall, waves_over, waves_far) + (1.0 - fr) * black(warm);
      let open = smoothstep(10.0, 28.0, deep); deep_within = max(own - o, vec3f(0.0)) * (1.0 - foam_cover);
      if (open >= 1.0) { let fall = max(-dot(d, up), 0.02); mirrored = StillWater(r, fr * (1.0 - foam_cover), o * (1.0 - foam_cover), 0.55 * (1.0 - fr) * (1.0 - foam_cover), deep_within, deep / fall, fall); return own; }
      deep_water = vec4f(own, open);
    }
  } else {
  o = fr * sky.light;
  // The air before the cloud lies over it; the light of the air behind passes it. Behind a hill no cloud is asked for.
  if (land.w < 1.0 && cloud.place < 1e29) { o = fr * (ahead.light + ahead.soft * cloud.light + cloud.veil * max(sky.light - ahead.light, vec3f(0.0))); }
  o = mix(o, fr * land.rgb, land.w);
  }
  mirrored = StillWater(r, fr * (1.0 - foam), o * (1.0 - foam), 0.55 * (1.0 - fr) * (1.0 - foam), vec3f(0.0), max(deep, 0.0) / max(-dot(d, up), 0.02), max(-dot(d, up), 0.02));
  // Water sends back what its body scatters, and what of the ground shows through it.
  let a = living.soak.rgb + silt * vec3f(0.06, 0.18, 0.5) * select(0.0, 1.0, living.soak.g < 2.0);
  let s = living.murk.rgb + silt * vec3f(0.16, 0.12, 0.07) * select(0.0, 1.0, living.soak.g < 2.0);
  let whole = 0.33 * s / max(a + s, vec3f(1e-9));
  var lit = vec3f(0.0);   // what the bed alone sends back
  var seen = whole + (bed - whole) * exp(-min(2.3 * (a + s) * max(deep, 0.0), vec3f(60.0)));
  if (living.seconds.z > 0.0) {
    // Water with a record of its own: down along the bent ray of the first sun, up along the eye's; what deep water sends back is counted over the surface already (cloud/rivers-lakes, draw.rs path).
    let up_v = sqrt(1.0 - (1.0 - v * v) / (ior * ior));
    let l0 = max(dot(up, f.ways[0]), 0.05);
    let up_l = sqrt(1.0 - (1.0 - l0 * l0) / (ior * ior));
    let k = max(a + s, vec3f(0.0)) * max(deep, 0.0);
    lit = bed / (0.55 * ior * ior) * exp(-min(k * (1.0 / up_v + 1.0 / up_l), vec3f(60.0)));
    seen = whole / 0.55 * (1.0 - exp(-min(2.0 * k / up_v, vec3f(60.0)))) + lit;
    lit *= (water_net - 1.0) * (1.0 - water_air.w);
    seen = mix(seen, water_air.rgb / 0.55, water_air.w);
  }
  var down = f.sky * 0.94;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    let l = f.ways[k];
    if (all(f.beams[k] <= vec3f(0.0))) { continue; }
    let c = max(dot(n, l), 0.0);
    down += f.beams[k] * c * (1.0 - fresnel_(c, ior));
    // The sun on the slopes that mirror it: their share is a normal spread of slopes (Cox and Munk 1954), widened by the sun's own disc.
    if (old && k == 0u) { continue; }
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
  mirrored.within = mix(mirrored.lets * down / PI_L * seen, deep_within, deep_water.a);
  if (living.seconds.z > 0.0) { let c = max(dot(n, f.ways[0]), 0.0); o += (1.0 - fr) * f.beams[0] * c * (1.0 - fresnel_(c, ior)) / PI_L * lit * 0.55; }
  o += (1.0 - fr) * black(warm);
  // Foam: many small drops, white where water does not swallow the light.
  let white = 0.55 * exp(-min(living.soak.rgb * 0.002, vec3f(30.0)));
  var on = f.sky;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * max(dot(up, f.ways[k]), 0.0); }
  if (living.seconds.z > 0.0) { return mix(o, vec3f(0.60, 0.605, 0.60) * (1.0 + 0.22 * water_lump) * on / PI_L, foam); }
  return mix(mix(o, white * on / PI_L + (1.0 - white) * black(warm), foam), deep_water.rgb, deep_water.a);
}

// Two numbers of the ground's state, as the pages keep them (kinds/planet/living/relief.ts): soaked; share and depth of fresh water.
fn land_wet(off: vec3f, level: f32) -> vec2f {
  let f = face_spot(off);
  let l = u32(level);
  let t = level - f32(l);
  let a = page_spot(f, l);
  var o = read_page(land_state, a, a.node).yz;
  if (t > 0.02) { let c = page_spot(f, l + 1u); o = mix(o, read_page(land_state, c, c.node).yz, t); }
  return o;
}

// Smooth noise over the ground, about -1 to 1: where a skin of water gathers. Its cells are those of the pages of one level: whole numbers and the place in one, so
// that it lies still and is exact to the millimetre wherever the eye is.
fn wet_hash(p: vec2i, s: u32) -> f32 { var h = (bitcast<u32>(p.x) * 374761393u) ^ (bitcast<u32>(p.y) * 668265263u) ^ (s * 1274126177u); h = (h ^ (h >> 13u)) * 1274126177u; return f32((h ^ (h >> 16u)) & 0xffffu) / 32767.5 - 1.0; }
fn wet_noise(spot: FaceSpot, level: u32) -> f32 {
  let cell = lands.bodies[ground].cells[3u * level + (spot.face >> 1u)];
  let g = bitcast<vec2f>(cell.zw) + spot.du * (0.5 * f32(1u << level));
  let k = floor(g);
  let a = bitcast<vec2i>(cell.xy) + vec2i(k);
  let f = g - k;
  let u = f * f * (3.0 - 2.0 * f);
  let s = 64u * spot.face + level;
  return mix(mix(wet_hash(a, s), wet_hash(a + vec2i(1, 0), s), u.x), mix(wet_hash(a + vec2i(0, 1), s), wet_hash(a + vec2i(1, 1), s), u.x), u.y);
}
// Water on soaked soil (photo-real/src/draw.rs, after rain): x how whole its skin is, thickest on what lies level; y the share that stands in shallow pools.
fn wet_skin(off: vec3f, soaked: f32, up: f32, far: f32) -> vec2f {
  let film = smoothstep(0.12, 0.33, soaked);
  if (film <= 0.0) { return vec2f(0.0); }
  let level = smoothstep(0.965, 0.99, up);
  // Pools are some 2 m wide. Past where a pixel shows one, or where the eye is too high for the cells to be told, their mean share.
  let f = face_spot(off);
  let wide = u32(clamp(floor(log2(2e3 * lands.bodies[ground].radius / 1.5)), 0.0, f32(lands.bodies[ground].levels)));
  var seen = 0.0;
  var hold = 0.0;
  if (f.near) {
    seen = smoothstep(1.5, 0.4, 1e3 * far * lands.bodies[ground].pixel);
    if (seen > 0.0) { hold = 0.5 + 0.55 * wet_noise(f, wide) + 0.25 * wet_noise(f, min(wide + 2u, lands.bodies[ground].levels)); }
  }
  let pool = film * level * mix(0.3, smoothstep(0.55, 0.75, hold), seen);
  return vec2f(film * max(0.45 + 0.55 * smoothstep(0.2, 0.9, up), pool), pool);
}

// Ground before any light is asked for.
struct Earth { lie: Lie, n: vec3f, n_view: vec3f, edge: vec4f, state: vec2f, skin: vec2f, spread: f32, rough: f32, soil: f32, place: Places, cool: f32 }
fn land_known(b: Ball, hit: LandHit, lie: Lie) -> Earth {
  var o: Earth;
  let p = to_ground(hit.at);
  o.lie = lie;
  o.n = normalize(p - lie.slope);
  o.n_view = to_view(normalize(p - lie.slope - lie.grain));
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { o.edge[k] = land_edge(p, hit.off, hit.h, to_ground(sun_way(BodyPoint(b.id, hit.at, 0.0, hit.h), k)), lie.slope, hit.level); }
  o.state = land_wet(hit.off, hit.level);
  o.spread = min(0.5 * lie.spread + 0.5 * dot(lie.strewn, vec4f(1.0)), 0.6);
  // Leaves stand up and shade one another: rougher than bare ground.
  o.rough = min(o.spread + 0.35 * lie.soils[SOIL_LEAVES], 0.8);
  // Soaked soil is darker: light goes round in the water between its grains (Lekner and Dorf 1988). Leaves and snow are not soil.
  o.soil = clamp(1.0 - lie.soils[SOIL_LEAVES] - lie.soils[SOIL_SNOW], 0.0, 1.0);
  o.skin = wet_skin(hit.off, o.state.x * o.soil, dot(o.n, p), hit.far);
  o.place = heat_place(o.n);
  o.cool = living.wind.w * max(hit.h, 0.0);
  return o;
}
// The water that stands on it.
fn land_water(b: Ball, hit: LandHit, d: vec3f, e: Earth) -> Wet {
  let state = e.state; let skin = e.skin;
  let stands = clamp(2.0 * state.y, 0.0, 1.0);
  let share = max(stands, skin.y);
  if (share <= 0.004) { return Wet(); }
  let q = max(2.0 * state.y - 1.0, 0.0);
  let cold = level_heat(e.place, SOIL_STAINED) - e.cool;
  let ice = smoothstep(living.murk.w - 2.0, living.murk.w - 9.0, cold);
  // Where a planet's water has a record of its own (living.seconds.z), it has that depth and no silt besides.
  // An old landform with water (kinds/planet/land/made.ts, `wet`) has painted what is seen down through it: its light comes back whole, as from no depth.
  let shown = lands.bodies[ground].width == -1.0 && lands.bodies[ground].surge > 0.5;
  var top = hit.at;       // the way the surface looks
  water_place = vec4f(hit.off, 1.0);
  var foam = 0.0;
  var fine = 0.004;       // spread of the slopes no pixel parts
  let bed = e.lie.sent;
  water_air = vec4f(0.0); water_lump = 0.0; water_net = 1.0;
  if (living.waves == 2u && stands > 0.0) {
    let here = stream_place(d, hit.far);
    let k = stream_look(here, max(1e3 * hit.far * lands.bodies[ground].pixel, 5e-4));
    let lean = k.slope + stream_tilt();
    top = normalize(hit.at - living.east.xyz * lean.x - living.north.xyz * lean.y);
    if (dot(top, d) > -0.02) { top = normalize(top - d * (dot(top, d) + 0.02)); }
    foam = clamp(k.foam, 0.0, 1.0); fine = max(k.spread, 2e-6); water_lump = k.lump; water_air = stream_beaten(k.air);
    // The bed lies where the bent ray meets it, so that it sways under the ripples.
    let into = refract(d, top, 1.0 / living.soak.w);
    let fall = max(-dot(into, hit.at), 0.15);
    let along = (into + hit.at * fall) * (min(60.0 * q * q, 6.0) / fall);
    let there = hit.off + to_ground(along) * (1e-3 / b.radius);
    water_net = stream_net(here + vec2f(dot(along, living.east.xyz), dot(along, living.north.xyz)));
    if (!shown && land_wet(there, hit.level).y > 0.02) { wet_bed = vec4f(there, hit.level); }
  }
  return Wet(top, select(select(0.03, 60.0 * q * q + 0.6 * (1.0 - living.seconds.z), stands >= skin.y), 0.0, shown), select(bed, e.lie.sent / 0.55, shown), fine, cold, 0.55 * (1.0 - living.seconds.z), foam, share, ice);
}
// Light the ground sends to the eye, its water with it. f: the light on it; level: on level ground there, with nothing in the way, where that was asked for; round: the land about it.
fn life_land(b: Ball, hit: LandHit, d: vec3f, e: Earth, f: Fall, level: Fall, round: About, wet: Wet, water: vec3f) -> vec3f {
  let p = to_ground(hit.at);
  let lie = e.lie; let n = e.n; let n_view = e.n_view; let state = e.state; let skin = e.skin; let spread = e.spread; let rough = e.rough; let soil = e.soil; let place = e.place; let cool = e.cool;
  var on = vec3f(0.0);
  if (lands.bodies[ground].width == 0.0) {
    // The part of the sky that the land about it leaves, and what that land gives on (land-about.wgsl).
    on = f.open * round.sky;
    if (round.near > 0.0 && any(round.back > vec3f(0.0))) { on += about_light(round, level.beams[0], level.beams[1], f.open); }
  }
  if (lands.bodies[ground].width == 0.0 && lie.closed > 0.0) {
    // Under trees: what they leave of the sky, and light that goes about under them, as on what stands there (engine/surface/more.ts).
    var about = f.open;
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { about += f.beams[k] * max(dot(hit.at, f.ways[k]), 0.0); }
    let left = 1.0 - lie.closed;
    on = on * left + about * lie.closed * 0.45 * left / (1.0 - 0.45 * lie.closed);
  }
  // Lamps near by shine on the ground itself: neither walls nor leaves take a share of the sky from them.
  if (lands.bodies[ground].width == 0.0) { on += f.lamps; }
  if (lands.bodies[ground].width != 0.0) {
    // Ground of an old maker (kinds/planet/land/made.ts): its own law, its own sky over each slope, and light from the ground round it, as land_light has them.
    let near = select(vec2f(0.6, 0.5), vec2f(0.55, 1.0), lands.bodies[ground].width < -1.5);
    on = f.sky * (1.0 - lie.closed) + lie.closed * lie.sent * near.y * f.sky;
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * made_law(n_view, f.ways[k], -d, min(lie.spread, 0.5), vec3f(1.0), lands.bodies[ground].surge, lands.bodies[ground].width) + lie.closed * lie.sent * near.x * level.beams[k] * max(dot(hit.at, level.ways[k]), 0.0); }
  } else { for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * land_law(n_view, f.ways[k], -d, rough); } }
  // #place life_lit
  let sent = max(lie.sent + lie.soils[SOIL_SANDSTONE] * lie.sand * living.sand.rgb, vec3f(0.0)) * mix(vec3f(1.0), vec3f(0.45) + 0.5 * lie.sent, state.x * soil * 0.8);
  // #place life_sent
  var glow = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) { if (lie.soils[i] > 0.0) { glow += lie.soils[i] * glow_at(i, level_heat(place, i) - cool).rgb; } }
  var o = sent * on / PI_L + glow;
  if (air.mist.x > 0.0 && air.body == b.id && hit.far < 0.3) { for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { if (any(f.beams[k] > vec3f(0.0))) { o += f.beams[k] * law_glint(d * hit.far * 1e3, n_view, d, f.ways[k], 0.00465, 1e3 * hit.far * lands.bodies[ground].pixel); } } }
  if (skin.x > 0.01) {
    // A thin mirror on each grain: the sun on the slopes that face half way, as wide as the slopes that no pixel parts, and the sky's light by the same share.
    let v = max(-dot(n_view, d), 0.02);
    let a = 0.16 * (1.0 - skin.y) + 0.012 + 0.5 * spread;
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
      let nl = dot(n_view, f.ways[k]);
      if (nl <= 0.0) { continue; }
      let half_ = normalize(f.ways[k] - d);
      let nh = max(dot(n_view, half_), 0.0);
      let z = nh * nh * (a * a - 1.0) + 1.0;
      o += f.beams[k] * skin.x * fresnel_(dot(half_, f.ways[k]), 1.333) * a * a / (PI_L * z * z) * 0.25 / ((max(nl, 0.05) * 0.9 + 0.1) * (v * 0.9 + 0.1)) * nl;
    }
    let mirror = skin.x * fresnel_(v, 1.333);
    o = o * (1.0 - mirror) + mirror * f.sky / PI_L;
  }
  if (wet.share > 0.0) {
    let share = wet.share; let ice = wet.ice;
    var w = water;
    if (ice > 0.0) { w = mix(w, lands.bodies[ground].soils[SOIL_SNOW].sent * 0.8 * on / PI_L + glow_at(SOIL_SNOW, wet.warm).rgb, ice); }
    // #place life_drowned
    mirrored_less(share * (1.0 - ice));
    o = mix(o, w, share);
  }
  return o;
}

// The sea where a ray meets it, before any light is asked for.
fn sea_known(b: Ball, at: vec3f, d: vec3f, far: f32, pixel: f32) -> Wet {
  let p = life_ground(at);
  let w1 = weather(p, 1);
  let ice = weather(p, 0).w;
  var deep = 3000.0;
  let bed = vec3f(0.2);
  if (b.land > 0.5) {
    let off = p - lands.bodies[ground].under;
    let level = land_level(lands.bodies[ground].texel * max(far * lands.bodies[ground].pixel, 1e-7), face_spot(off).front);
    deep = max(-1e3 * land_h(off, level), 0.0);
    if (deep < 60.0) { wet_bed = vec4f(off, level); }
  }
  water_place = place_off(b, d, far);
  let kelvin = w1.x * 400.0;
  let blow = max(w1.z * 40.0, 1.0);
  // Round islands that float their own bench and lee stand in for a shore's shoals and surf.
  let rimmed = living.rims[1].x > 0.0;
  var s = waves_at(b, at, d, far, pixel, blow, select(deep, 3000.0, rimmed));
  foam_load(); sea_tall = foam.page3.w; foam_there = select(0.0, foam.on, living.waves != 0u && living.clouds == 2u && waves_over > 0.0); waves_far = 1e3 * far; deep_water = vec4f(0.0);
  var rim = vec3f(1.0, 1.0, 0.0);
  if (rimmed) {
    rim = rims_at(vec2f(dot(d, living.place_x.xyz), dot(d, living.place_y.xyz)) * far * 1e3 + vec2f(living.place_x.w, living.place_y.w), deep, 1e3 * far * pixel / max(-dot(at, d), 0.05), blow);
    s = vec4f(normalize(mix(at, s.xyz, rim.x)), s.w * rim.x);
    waves_left = waves_left * rim.x * rim.x * rim.y * rim.y + 2e-5;
  }
  // Whitecaps by wind (Monahan and O'Muircheartaigh 1980), and the surf where the ground comes up.
  let caps = max(min(3.84e-6 * pow(blow, 3.41) * rim.x + s.w, 0.8), rim.z);
  let silt = select(0.35 * exp(-deep / 12.0), 0.0, rimmed);
  return Wet(s.xyz, deep, bed, waves_left, kelvin, silt, caps, 1.0, ice);
}
// Light it sends to the eye: floes on its water.
fn life_sea(b: Ball, at: vec3f, f: Fall, wet: Wet, water: vec3f) -> vec3f {
  let ice = wet.ice; let kelvin = wet.warm;
  var o = water;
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
// The clouds' heights count from the ball and know no hills: ground higher than a cloud's foot would cut it along a contour. Over a texel so wide that the two are one place the cloud
// lies on the ground instead; near by a mountain stands through its clouds. Here: up to which ground, km over the ball, each does so.
var<private> puff_tall: array<f32, 4>;
fn puff_place(i: u32, far: f32, ground: f32) -> f32 { let t = puff_places[i]; if (t < far || ground > puff_tall[i]) { return t; } return far * (1.0 - 1e-5); }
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
    puff_rays[i] = textureLoad(t_cloud, vec2u(texel), 0, 0);
    let place = cloud_place(textureLoad(t_cloud_place, vec2u(texel), 0).x);
    puff_places[i] = cloud_on_ray(b, eye, d, uv, place);
    puff_tall[i] = length(eye + way * place) - b.radius + min(0.1 * place * view.size.x / (across.x * view.focal), 10.0);
    puff_shares[i] = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
  }
}
// far: km to the surface; 1e29 and more: the open sky.
fn puffs_before(far: f32, ground: f32) -> Puffs {      // ground: km over the ball that the surface lies
  let sky = far > 1e29;
  var sum = vec4f(0.0);
  var all = 0.0;
  var place = vec2f(0.0);
  for (var i = 0u; i < 4u; i++) {
    if (sky && puff_ends[i]) { continue; }
    let w = puff_shares[i];
    all += w;
    let t = puff_place(i, far, ground);
    if (t >= far) { sum.a += w; continue; }
    let v = puff_rays[i];
    sum += w * v;
    place += w * max(1.0 - v.a, 0.0) * vec2f(t, 1.0);
  }
  if (all < 1e-3 || place.y < 1e-6) { return Puffs(vec4f(0.0, 0.0, 0.0, 1.0), 1e30); }
  return Puffs(sum / all, place.x / place.y);
}

// Of two waters in one pixel the one that shows more is kept. pass_: what air and cloud before it let through.
fn mirrored_seen(m: StillWater, pass_: vec3f) {
  let share = m.share * dot(pass_, vec3f(1.0 / 3.0));
  if (share > mirrored.share) { mirrored = StillWater(m.way, share, m.sky * pass_, m.lets * dot(pass_, vec3f(1.0 / 3.0)), m.within * pass_, m.bed, m.fall); }
}
struct Alive { light: vec3f, through: vec3f, dist: f32 }
// #import ./old-weather.wgsl
// #import ./old-water.wgsl
// The whole of a living ball on one ray, in turns: its ground, its sea, or the sea from inside, and last the air and cloud before them. Each turn is lit by the same calls of falls and
// life_air, written once: a driver compiles all they hold (every cloud, mist and lamp) again at each place that calls them.
const TURN_LAND = 0u;
const TURN_SEA = 1u;
const TURN_DEEP = 2u;
const TURN_AIR = 3u;
fn life(b: Ball, id: vec2u, d: vec3f, cos_t: f32, half2: f32, inside: f32, r_px: f32, pixel: f32) -> Alive {
  let eye = -b.dir * b.dist;
  let thin = 1.0 / (24.0 * r_px);
  let half_ = b.dist * sqrt(max(half2, 0.0));
  let round = b.power / max(b.dist * cos_t + half_, 1e-9);     // to the sphere of level 0
  var c = clamp(0.5 + inside - thin, 0.0, 1.0);
  if (cos_t <= 0.0 && b.sin_a < 0.7) { c = 0.0; }
  var light = vec3f(0.0);
  var through = vec3f(0.0);
  var dist = 0.0;
  air_own = air_grain(id);
  if (living.clouds == 1u) { puffs_read(b, eye, d, id); }
  old_at = id;
  var parts: array<vec4f, 2>;      // light and cover of what is met, near first
  var wets: array<StillWater, 3>;    // what the water in each mirrors; the last has none
  mirrored = StillWater();
  var fars = vec2f(1e30);
  var turns = array<bool, 4>(false, false, false, true);
  var land = LandHit();
  var sea_far = 0.0;
  var dive = Dive();
  if (living.eye.y > 0.0 && deep_eye(normalize(eye))) { turns[TURN_DEEP] = true; dive = deep_dive(b, eye, d, id, half2, r_px, cos_t); }
  else if (living.kind == 1u) {
    let g = giant_meet(b, id, d, pixel);
    if (g.cover > 0.0) { parts[0] = vec4f(giant_light(b, g, d, pixel * g.far / b.radius), g.cover); fars.x = g.far; }
    light += (1.0 - g.cover) * giant_rim(b, g, d) + giant_tail(b, g, d, id);
  } else {
    if (b.land > 0.5) {
      ground = u32(b.land) - 1u;
      land = land_hit(d * (b.dist * cos_t) - b.dir * b.dist, d, b.dist * cos_t, b.power, half2 * b.dist * b.dist, thin);
    }
    let sea = living.soak.w > 1.0;
    sea_far = select(b.dist * cos_t, round, half2 > 0.0);
    // Land above the sea comes first; the sea covers what lies lower.
    turns[TURN_LAND] = land.cover > 0.0 && (!sea || land.h > 0.0 || c <= 0.0);
    turns[TURN_SEA] = sea && c > 0.0 && (!turns[TURN_LAND] || land.cover < 1.0);
    if (living.clouds == 2u) { old_read(d, select(select(1e30, sea_far, c > 0.0), land.far, turns[TURN_LAND])); }
    if (b.land < 0.5 && !sea && c > 0.0) { parts[0] = vec4f(lit_face(b, normalize(eye + d * sea_far)), c); fars[0] = sea_far; }
  }
  for (var turn = 0u; turn < 4u; turn++) {
    if (!turns[turn]) { continue; }
    if (turn == TURN_AIR && living.clouds == 2u) { return old_life(b, eye, parts, fars, wets); }
    // What is there, without light.
    let hit = land;
    let far = sea_far;
    let from_old = turn == TURN_SEA && living.clouds == 2u && living.eye.x > OLD_SEA_M;
    var earth: Earth;
    var wet = Wet();
    var at = normalize(eye);
    var high = 0.0;
    var way: WaterWay;
    var met = LandAhead();
    wet_bed = vec4f(-1.0);
    if (turn == TURN_LAND) { at = hit.at; high = hit.h; }
    else if (turn == TURN_SEA) { at = normalize(eye + d * sea_far); if (!from_old) { wet = sea_known(b, at, d, far, pixel); } }
    // The ground's matter where it is seen: 0 where the ray meets it, 1 the bed through water, 2 the land that the water mirrors.
    var floor_: Lie;
    var over: Lie;
    for (var q = 0u; q < 3u; q++) {
      var off = vec4f(hit.off, hit.level);
      if (q == 0u) { if (turn == TURN_DEEP && dive.at == 2u) { off = vec4f(dive.hit.off, dive.hit.level); } else if (turn != TURN_LAND) { continue; } }
      else if (q == 1u) { if (wet_bed.w < 0.0) { continue; } off = wet_bed; }
      else {
        if (wet.share <= 0.0) { break; }
        way = water_way(at, wet.n, d, wet.rough); met = land_in_water(b, at, high, way.r);
        if (met.share <= 0.0) { break; }
        off = vec4f(met.off, met.level);
      }
      let lie = land_lie(off.xyz, off.w);
      if (q == 2u) { over = lie; }
      else if (q == 1u) { wet.bed = select(max(lie.sent + lie.soils[SOIL_SANDSTONE] * lie.sand * living.sand.rgb, vec3f(0.0)), lie.sent, turn == TURN_LAND); }
      else if (turn == TURN_DEEP) { floor_ = lie; }
      else { earth = land_known(b, hit, lie); wet = land_water(b, hit, d, earth); }
    }

    // The light that falls: 0 on it, 1 on level ground there with nothing in the way, for what the land round it gives on, 2 on the land that its water mirrors.
    var fall: array<Fall, 3>;
    var about = About();
    var asked = array<bool, 3>(turn != TURN_AIR && !from_old, false, met.share > 0.0);
    for (var q = 0u; q < 3u; q++) {
      if (!asked[q]) { continue; }
      var place = at;
      var h = high;
      var edge = vec4f(-1.0);
      var n = at;
      if (q == 0u) {
        edge = vec4f(0.0);
        if (turn == TURN_LAND) {
          edge = earth.edge; n = earth.n_view;
          // #place life_ground
        } else if (turn == TURN_SEA) {
          // #place life_sea
        }
      } else {
        if (q == 2u) { place = land_in_water_up(met); h = met.h; n = place; }
        // #place life_round
      }
      falls_lamps = q != 1u;   // of that light only the beams are taken
      let f = falls(b, place, h, edge, n);
      fall[q] = f;
      if (q == 0u && turn == TURN_LAND) {
        asked[1] = lands.bodies[ground].width != 0.0;
        if (!asked[1]) {
          var ways: array<vec3f, ABOUT_SUNS>;
          for (var k = 0u; k < min(view.sources, ABOUT_SUNS); k++) { ways[k] = to_ground(f.ways[k]); }
          about = land_about(b.id, to_ground(hit.at), hit.off, hit.h, earth.n, ways, land_texel(hit));
          asked[1] = about.near > 0.0 && any(about.back > vec3f(0.0));
        }
      }
    }

    // Before the air is asked for: which parts the eye's own ray shows, and the cloud before each.
    var shows = array<f32, 3>(0.0, 0.0, 0.0);
    var puffs: array<Puffs, 3>;
    if (turn == TURN_AIR) {
      var shut = 1.0;
      mirrored = StillWater();
      for (var i = 0u; i < 3u; i++) {
        let last = i == 2u;
        let cover = select(parts[min(i, 1u)].a, 1.0, last);
        puffs[i] = Puffs(vec4f(0.0, 0.0, 0.0, 1.0), 1e30);
        if (cover <= 0.0 || shut <= 0.0) { continue; }
        shows[i] = shut * cover;
        shut *= 1.0 - cover;
        let end = select(fars[min(i, 1u)], 1e30, last);
        if (living.clouds == 1u) { puffs[i] = puffs_before(end, select(length(eye + d * end) - b.radius, 1e9, last)); }
      }
    }
    // The rays: the one that water sends on; three from under the sea out through its surface; the eye's own. On each its mist, its cloud and its air.
    let mirrors = wet.share > 0.0;
    var below: DeepLight;
    if (turn == TURN_DEEP) { below = deep_light(fall[0], at); }
    var airs: array<Haze, 6>;    // water: the sky, the air before its cloud, before its land. The eye's: for each part the air before its cloud, and before it
    var cloud = Mirrored(vec3f(0.0), vec3f(1.0), 1e30);
    var seen = vec3f(0.0);
    let rays = select(select(0u, 1u, mirrors || turn == TURN_AIR), select(0u, 3u, dive.at == 1u), turn == TURN_DEEP);
    for (var j = 0u; j < rays; j++) {
      var from_ = at * (b.radius + high);
      var go = way.r;
      var mist_end = 1e30;
      var sd = way.sd;
      var face = DeepFace();
      if (turn == TURN_DEEP) { face = deep_face(dive, d, j); from_ = at * (b.radius + 0.0001); go = face.q; sd = dive.sd; }
      if (turn == TURN_AIR) { from_ = eye; go = d; mist_end = select(select(1e30, fars[1], parts[1].a > 0.5), fars[0], parts[0].a > 0.5); }
      if (turn != TURN_DEEP || face.asks) {
        life_mist(b, from_, go, mist_end);
        if (turn == TURN_DEEP || (mirrors && !water_old() && met.share < 1.0)) { cloud = cloud_mirror(b, from_, go, sd, fall[0]); }
        for (var k = 0u; k < 6u; k++) {
          var end = 1e30;
          var steps = LIFE_STEPS;
          if (turn == TURN_AIR) {
            let i = k / 2u;
            if (shows[i] <= 0.0) { continue; }
            if (i < 2u) { end = fars[i]; }
            if ((k & 1u) == 0u) { if (puffs[i].cloud.a >= 0.9999 || puffs[i].place >= end) { continue; } end = puffs[i].place; }
          } else if (turn == TURN_DEEP) { if (k > 0u) { break; } steps = 8u; }
          else if (k == 0u) { if (water_old()) { continue; } steps = 10u; }
          else if (k == 1u) { if (cloud.place >= 1e29) { continue; } end = cloud.place; steps = 6u; }
          else if (k == 2u) { if (met.share <= 0.0) { continue; } end = met.far; steps = 6u; }
          else { break; }
          airs[k] = life_air(b, from_, go, 0.0, end, steps);
        }
      }
      if (turn == TURN_DEEP) { seen += deep_out(below, fall[0], dive, face, airs[0], cloud); }
    }
    if (turn == TURN_DEEP) { return deep_done(b, below, dive, floor_, d, seen); }

    if (turn != TURN_AIR) {
      var water = vec3f(0.0);
      if (mirrors) {
        var stands = vec4f(0.0);
        if (met.share > 0.0) { stands = vec4f(airs[2].light + airs[2].soft * land_in_water_light(b, met, over, way.r, fall[2]), met.share); }
        water = water_light(b, at, wet, d, fall[0], high, way, stands, airs[0], airs[1], cloud);
      }
      if (turn == TURN_LAND) { parts[0] = vec4f(life_land(b, hit, d, earth, fall[0], fall[1], about, wet, water), land.cover); fars[0] = land.far; wets[0] = mirrored; mirrored = StillWater(); continue; }
      if (from_old) { water = old_sea(b, at, d, far, pixel); } else { water = life_sea(b, at, fall[0], wet, water); }
      let i = select(0u, 1u, turns[TURN_LAND]);
      parts[i] = vec4f(water, c); fars[i] = sea_far; wets[i] = mirrored;
      if (land.cover > 0.0) { wets[i].bed = max(land.far - sea_far, 0.0) * 1e3; }
      continue;
    }
    // Air and cloud before each part, and past the ball.
    for (var i = 0u; i < 3u; i++) {
      let last = i == 2u;
      let w = shows[i];
      if (w <= 0.0) { continue; }
      let part = select(parts[min(i, 1u)], vec4f(0.0, 0.0, 0.0, 1.0), last);
      let end = select(fars[min(i, 1u)], 1e30, last);
      let c_ = puffs[i];
      let haze = airs[2u * i + 1u];
      if (c_.cloud.a < 0.9999 && c_.place < end) {
        let place = c_.place;
        let ahead = airs[2u * i];
        let veil = cloud_veil(c_.cloud.a);
        let h = length(eye + d * place) - b.radius;
        // The march knows one depth and no loss: other bands take their own share of both.
        let puff = c_.cloud.rgb * cloud_suns(b, eye + d * place) * (1.0 - veil) / max(1.0 - c_.cloud.a, 1e-4) * living.spent.rgb + (1.0 - veil) * (1.0 - living.spent.rgb * 0.9) * exp(tab_at(1, high_x(h)));
        // The air behind is what the whole way has less what lies before: a cloud that thins to nothing leaves the clear sky, with no line where it ends.
        light += w * (ahead.light + ahead.soft * puff + veil * (max(haze.light - ahead.light, vec3f(0.0)) + haze.soft * part.rgb));
        mirrored_seen(wets[i], w * veil * haze.soft);
        if (last) { through += w * veil * haze.sharp; if (dist == 0.0) { dist = place; } }
      } else {
        light += w * (haze.light + haze.soft * part.rgb);
        // #place life_seen
        mirrored_seen(wets[i], w * haze.soft);
        if (last) { through += w * haze.sharp; }
      }
      if (dist == 0.0 && !last) { dist = end; }
    }
  }
  return Alive(light, through, dist);
}
