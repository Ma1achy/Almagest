struct Living {
  body: u32, kind: u32, clouds: u32, waves: u32,
  axes: array<vec4f, 3>,
  soak: vec4f, murk: vec4f,
  veil: vec4f, spent: vec4f,
  wind: vec4f, seconds: vec4f,
  band: vec4f, pale: vec4f, dark: vec4f, red: vec4f,
  gusts: vec4f, eye: vec4f,
  east: vec4f, north: vec4f,
  sand: vec4f,
  gas: vec4f,
  deep: vec4f, turquoise: vec4f, floe: vec4f,
  was: array<vec4f, 3>, moved: vec4f,
  over: array<vec4f, 3>,
  place_x: vec4f, place_y: vec4f,
  rims: array<vec4f, 12>,
  tabs: array<vec4f, 192>,
}
@group(2) @binding(0) var<uniform> living: Living;
@group(0) @binding(25) var water_mirror: texture_storage_2d<rgba32uint, write>;
@group(2) @binding(1) var smooth_wrap: sampler;
@group(2) @binding(2) var t_weather: texture_2d_array<f32>;
@group(2) @binding(4) var t_cloud: texture_2d_array<f32>;
@group(2) @binding(5) var t_cloud_place: texture_2d<u32>;
// source: makers/land/planet-sites/land/ground/relief.ts (listOf)
const SOIL_SANDSTONE = 1u;
const SOIL_STAINED = 3u;
const SOIL_LEAVES = 6u;
const SOIL_SNOW = 7u;
const LIFE_STEPS = 30u;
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

fn fresnel_(c0: f32, n: f32) -> f32 {
  let c = clamp(c0, 0.0, 1.0); let g = sqrt(max(n * n - 1.0 + c * c, 0.0)); let a = (g - c) / (g + c);
  let e = (c * (g + c) - 1.0) / (c * (g - c) + 1.0); return 0.5 * a * a * (1.0 + e * e);
}

// #import ./shade.wgsl
// #import ./air/rims.wgsl
// #import ./stream/index.wgsl
// #import ./stream/read.wgsl
// #import ./air/light.wgsl
// #import ./sea/light.wgsl
// #import ./ground/light.wgsl
// #import ./air/puffs.wgsl

struct Alive { light: vec3f, through: vec3f, dist: f32 }
// #import ./air/earth.wgsl
// #import ./sea/reflection.wgsl
const TURN_LAND = 0u;
const TURN_SEA = 1u;
const TURN_DEEP = 2u;
const TURN_AIR = 3u;
fn life(b: Ball, id: vec2u, d: vec3f, cos_t: f32, half2: f32, inside: f32, r_px: f32, pixel: f32) -> Alive {
  let eye = -b.dir * b.dist;
  let thin = 1.0 / (24.0 * r_px);
  let half_ = b.dist * sqrt(max(half2, 0.0));
  let round = b.power / max(b.dist * cos_t + half_, 1e-9);
  var c = clamp(0.5 + inside - thin, 0.0, 1.0);
  if (cos_t <= 0.0 && b.sin_a < 0.7) { c = 0.0; }
  var light = vec3f(0.0);
  var through = vec3f(0.0);
  var dist = 0.0;
  air_own = air_grain(id);
  if (living.clouds == 1u) { puffs_read(b, eye, d, id); }
  old_at = id;
  var parts: array<vec4f, 2>;
  var wets: array<StillWater, 3>;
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
    turns[TURN_LAND] = land.cover > 0.0 && (!sea || land.h > 0.0 || c <= 0.0);
    turns[TURN_SEA] = sea && c > 0.0 && (!turns[TURN_LAND] || land.cover < 1.0);
    if (living.clouds == 2u) { old_read(d, select(select(1e30, sea_far, c > 0.0), land.far, turns[TURN_LAND])); }
    if (b.land < 0.5 && !sea && c > 0.0) { parts[0] = vec4f(lit_face(b, normalize(eye + d * sea_far)), c); fars[0] = sea_far; }
  }
  for (var turn = 0u; turn < 4u; turn++) {
    if (!turns[turn]) { continue; }
    if (turn == TURN_AIR && living.clouds == 2u) { return old_life(b, eye, parts, fars, wets); }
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
      falls_lamps = q != 1u;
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
    let mirrors = wet.share > 0.0;
    var below: DeepLight;
    if (turn == TURN_DEEP) { below = deep_light(fall[0], at); }
    var airs: array<Haze, 6>;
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
      if (from_old) { water = old_sea_light(b, at, d, far, pixel); } else { water = life_sea(b, at, fall[0], wet, water); }
      let i = select(0u, 1u, turns[TURN_LAND]);
      parts[i] = vec4f(water, c); fars[i] = sea_far; wets[i] = mirrored;
      if (land.cover > 0.0) { wets[i].bed = max(land.far - sea_far, 0.0) * 1e3; }
      continue;
    }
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
        let puff = c_.cloud.rgb * cloud_suns(b, eye + d * place) * (1.0 - veil) / max(1.0 - c_.cloud.a, 1e-4) * living.spent.rgb + (1.0 - veil) * (1.0 - living.spent.rgb * 0.9) * exp(tab_at(1, high_x(h)));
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
