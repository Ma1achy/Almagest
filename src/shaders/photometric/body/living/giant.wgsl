// A ball of gas: globe.py and scene.py `globe_light` of cloud/ringed-giants, over weather and columns of air worked out before (src/photometric/body/giants). It lies in the
// places of a living ground's textures: t_weather holds its map, longitude by latitude (0: place on the axis of cloud, on that of dye, slopes of its tops east and north; 1:
// clearings, haze in them), t_cloud the light of its columns, a tile of 80 by 32 for each pair of cloud and dye (across) and each angle between star and eye (down).
// In the uniform: band: turn of the map, equator over pole, how much its relief shows, how far white cloud casts a shadow; dark.w: 0 columns, 1 the closed form of beyond.py, 2 that of one with its own heat;
// red: rows of the map, steps of cloud and of dye less one, greatest slope; pale.w: warmth of its tops; gas: day, night, east shift of the hottest place, columns of clearings
// (0: none), or warmth of cloud and of gaps for the last, and the scale height of its air; sand: least and greatest warmth of the table of heat, width of its twilight, how far the day clears its cloud.
// Its axes are those of its ground with the second turned about: the scene's are mirrored against space, and its longitudes grow to the east.
fn giant_axes(v: vec3f) -> vec3f { return life_ground(v) * vec3f(1.0, -1.0, 1.0); }
fn giant_view(v: vec3f) -> vec3f { return life_view(v * vec3f(1.0, -1.0, 1.0)); }

struct GiantHit { cover: f32, far: f32, at: vec3f, n: vec3f, off: f32 }   // km; off: how far the ray passes from the middle, 1 at the edge; the place in its equatorial radii and its normal, on its axes
// It is flattened: along its pole all is drawn out until it is round, and the ray with it. All from the ray's way past the middle, which is exact from any distance.
fn giant_meet(b: Ball, id: vec2u, d: vec3f, pixel: f32) -> GiantHit {
  var o = GiantHit();
  let p = (vec2f(id) + 0.5 - 0.5 * view.size) / view.focal;
  var m = cross(d, b.dir);
  if (b.ahead > 0.5) {
    let k = vec3f(b.at, -1.0);
    let q = p - b.at;
    m = vec3f(-q.y, q.x, q.x * k.y - q.y * k.x) / (length(vec3f(p, 1.0)) * length(k));
  }
  let inv = living.band.y;
  let k = b.dist / b.radius;
  // life_ground alone: a cross product turns its sign with a mirrored axis.
  let g = life_ground(m);
  let c = vec3f(g.xy * inv, g.z) * k;
  let way = life_ground(d);
  let w = vec3f(way.xy, way.z * inv);
  let ww = dot(w, w);
  let off = length(c) / sqrt(ww);
  let wider = length(vec3f(c.xy * inv, c.z)) / max(length(c), 1e-12);
  let eye = life_ground(-b.dir) * k;
  let half_ = sqrt(max(1.0 - off * off, 0.0) / ww);
  let t = -dot(vec3f(eye.xy, eye.z * inv), w) / ww - half_;
  if (t <= 0.0) { return o; }
  o.cover = clamp(0.5 + (1.0 - off) * sqrt(ww) / (pixel * k * wider), 0.0, 1.0);
  var s = cross(w, c) / ww - half_ * w;
  if (off > 1.0) { s /= off; }
  o.off = off;
  o.far = t * b.radius;
  o.at = vec3f(s.x, -s.y, s.z / inv);
  o.n = normalize(vec3f(s.x, -s.y, s.z * inv));
  return o;
}

fn giant_map(n: vec3f, layer: i32, level: f32) -> vec4f {
  return textureSampleLevel(t_weather, smooth_wrap, vec2f(atan2(n.y, n.x) / (2.0 * PI_L) + living.band.x, asin(clamp(n.z, -1.0, 1.0)) / PI_L + 0.5), layer, level);
}
fn giant_tile(column: f32, row: f32, f: vec2f) -> vec3f { return textureSampleLevel(t_cloud, smooth_wrap, (vec2f(column * 80.0, row * 32.0) + 0.5 + f) / vec2f(1920.0, 480.0), 0.0).rgb; }
struct GiantSeen { row: f32, part: f32, at: vec2f }   // which angle between star and eye, and the place on the disc by them
fn giant_between(m0: f32, m1: f32, between: f32) -> GiantSeen {
  let ca = clamp(between, -1.0, 1.0);
  let u = (m0 - m1 * ca) / sqrt(max(1.0 - ca * ca, 1e-12));
  let v = sqrt(max(1.0 - u * u - m1 * m1, 0.0));
  let a = degrees(acos(ca));
  const PHASES = array<f32, 15>(0.0, 6.0, 16.0, 30.0, 48.0, 66.0, 84.0, 102.0, 120.0, 135.0, 150.0, 162.0, 171.0, 177.0, 180.0);
  var k = 0u;
  while (k < 13u && PHASES[k + 1u] < a) { k++; }
  return GiantSeen(f32(k), (a - PHASES[k]) / (PHASES[k + 1u] - PHASES[k]), vec2f((asin(clamp(u, -1.0, 1.0)) / PI_L + 0.5) * 79.0, asin(min(v, 1.0)) / (0.5 * PI_L) * 31.0));
}
// Light of the column between those on the axes of cloud and dye, over a white face turned to the star and over giant_day.
fn giant_column(s: GiantSeen, cloud: f32, dye: f32) -> vec3f {
  let i = min(floor(cloud), living.red.y - 1.0);
  let j = min(floor(dye), living.red.z - 1.0);
  let first = i * (living.red.z + 1.0) + j;
  let next = first + living.red.z + 1.0;
  let f = vec2f(cloud - i, dye - j);
  let one = mix(mix(giant_tile(first, s.row, s.at), giant_tile(first + 1.0, s.row, s.at), f.y), mix(giant_tile(next, s.row, s.at), giant_tile(next + 1.0, s.row, s.at), f.y), f.x);
  let r = s.row + 1.0;
  return mix(one, mix(mix(giant_tile(first, r, s.at), giant_tile(first + 1.0, r, s.at), f.y), mix(giant_tile(next, r, s.at), giant_tile(next + 1.0, r, s.at), f.y), f.x), s.part);
}
// Share of the star's light, smooth over the edge of day.
fn giant_day(m0: f32) -> f32 { let x = m0 / 0.025; return 0.025 * (log(1.0 + exp(-abs(x))) + max(x, 0.0)); }
fn giant_heat(kelvin: f32) -> vec3f { return exp(tab_at(2, (kelvin - living.sand.x) / (living.sand.y - living.sand.x))); }

// A deep cloud that scatters evenly (Hapke's two streams), over the light on a face turned to the star, by pi: beyond.py `reflect`.
fn giant_deep(w: f32, mu: f32, mu0: f32, law: f32) -> f32 {
  let g = sqrt(max(1.0 - w, 0.0));
  let m = max(mu, 1e-3);
  return 0.25 * w * mu0 / (mu0 + m) * (law - 1.0 + (1.0 + 2.0 * m) / (1.0 + 2.0 * m * g) * (1.0 + 2.0 * mu0) / (1.0 + 2.0 * mu0 * g));
}
// A spectrum given at .40, .55 and .70 um, at wavelength l of the eight (rings/systems.ts LAM). Their weights in the channels are the last rows of tabs before its table of heat.
fn giant_share(three: vec3f, l: u32) -> f32 {
  let x = array<f32, 8>(0.0, 0.26666667, 0.53333333, 0.8, 1.06666667, 1.33333333, 1.6, 1.93333333)[l];
  return select(mix(three.y, three.z, x - 1.0), mix(three.x, three.y, x), x < 1.0);
}
fn giant_both(mu: f32, mu0: f32, clear_law: f32, cover: f32) -> vec3f {
  var o = vec3f(0.0);
  for (var l = 0u; l < 8u; l++) { o += living.tabs[120u + l].rgb * (giant_deep(giant_share(living.pale.rgb, l), mu, mu0, 1.0) * cover + giant_deep(giant_share(living.dark.rgb, l), mu, mu0, clear_law) * (1.0 - cover)); }
  return o;
}

fn giant_light(b: Ball, hit: GiantHit, d: vec3f, foot: f32) -> vec3f {
  let n = hit.n;
  let v = giant_axes(-d);
  let m1 = dot(n, v);
  let level = max(log2(foot * living.red.x / (PI_L * sqrt(max(m1, 0.06)))), 0.0);
  let raw = giant_map(n, 0, level);
  let c = max(length(n.xy), 1e-6);
  let r = length(hit.at);
  let place = BodyPoint(b.id, giant_view(hit.at / r), -1.0, (r - 1.0) * b.radius);
  var o = vec3f(0.0);
  if (living.dark.w > 0.5) {
    // Unlike any near by: cover of cloud and noise from the map, light in closed form, and its own heat.
    let cloud = raw.x * 4.0 - 1.5;
    let noise = raw.y * 8.0 - 4.0;
    var hot = 0.0;
    if (view.sources > 0u) {
      let s = giant_axes(sun_way(place, 0u));
      hot = c * cos(atan2((n.y * s.x - n.x * s.y) / max(length(s.xy), 1e-6), dot(n, s)) - living.gas.z);
    }
    let f = smoothstep(-0.15, 1.15, cloud - living.sand.w * smoothstep(-0.15, 0.55, hot + 0.10 * noise));
    let low = sqrt(max(m1, 0.0));
    var warm = living.pale.w;
    if (living.dark.w > 1.5) { warm = (living.gas.x + (living.gas.y - living.gas.x) * pow(1.0 - f, 1.3) * (0.90 + 0.10 * low)) * (0.93 + 0.07 * low); }
    else if (living.gas.x > 0.0) {
      let night4 = living.gas.y * living.gas.y * living.gas.y * living.gas.y;
      let day4 = living.gas.x * living.gas.x * living.gas.x * living.gas.x;
      warm = pow(night4 + (day4 - night4) * pow(max(hot, 0.0), 1.3), 0.25) * (0.94 + 0.06 * low) * (1.0 + 0.025 * noise) + select(0.0, 330.0 * (1.0 - f) * smoothstep(0.0, 0.5, 0.3 - hot), hot < 0.3);
    }
    for (var i = 0u; i < min(view.sources, LIFE_SUNS); i++) {
      let l = light_at(place, i);
      let s = giant_axes(l.dir);
      let x = dot(n, s) / living.sand.z;
      let m0 = living.sand.z * (log(1.0 + exp(-abs(x))) + max(x, 0.0));
      let back = dot(v, s);
      o += l.light / PI_L * giant_both(m1, m0, 0.75 * (1.0 + back * back), f);
    }
    return o + giant_heat(warm);
  }
  let cloud = raw.x * living.red.y;
  let dye = raw.y * living.red.z;
  let rise = (raw.zw * 2.0 - 1.0) * living.red.w;
  var hole = vec4f(0.0);
  if (living.gas.w > 0.0) { hole = giant_map(n, 1, level); }
  for (var i = 0u; i < min(view.sources, LIFE_SUNS); i++) {
    let l = light_at(place, i);
    let s = giant_axes(l.dir);
    let m0 = dot(n, s);
    if (all(l.light <= vec3f(0.0)) || m0 < -0.4) { continue; }
    let seen = giant_between(m0, m1, dot(v, s));
    var sent = giant_column(seen, cloud, dye);
    if (hole.x > 0.0) {
      // Dry air that sinks: no cloud, blue over a dark deep.
      let at = living.gas.w;
      let one = mix(giant_tile(at, seen.row, seen.at), giant_tile(at + 1.0, seen.row, seen.at), hole.y);
      sent = mix(sent, mix(one, mix(giant_tile(at, seen.row + 1.0, seen.at), giant_tile(at + 1.0, seen.row + 1.0, seen.at), hole.y), seen.part), hole.x);
    }
    var day = giant_day(m0);
    if (c > 1e-3) {
      // Light on slopes, gone before the day's edge and the limb.
      let q = clamp((m0 - 0.04) / 0.25, 0.0, 1.0) * clamp((m1 - 0.1) / 0.3, 0.0, 1.0);
      day *= clamp(1.0 - living.band.z * q * (rise.x * (n.x * s.y - n.y * s.x) / c + rise.y * (c * s.z - n.z * dot(n.xy, s.xy) / c)) / max(m0, 0.06), 0.35, 1.7);
    }
    if (living.band.w > 0.0 && m0 > 0.03) {
      // White cloud high above the deck throws its shadow down-sun.
      for (var e = 0; e < 3; e++) {
        let q = living.band.w * (0.55 + 0.45 * f32(e)) / max(m0, 0.12);
        let h = giant_map(normalize(n + (s - m0 * n) * q), 0, level).x * living.red.y;
        day *= 1.0 - 0.10 * clamp((h - cloud - 0.5) / 1.6, 0.0, 1.0) * clamp((m1 - 0.08) / 0.25, 0.0, 1.0) * clamp((m0 - 0.1) / 0.3, 0.0, 1.0);
      }
    }
    o += l.light / PI_L * sent * day;
  }
  // Light of its rings on it, by the cloud's own colour at a middling angle: 15 latitudes by 8 hours from noon.
  if (view.sources > 0u) {
    let s = giant_axes(sun_way(place, 0u));
    let q = vec2f(acos(clamp(dot(n.xy, s.xy) / max(c * length(s.xy), 1e-9), -1.0, 1.0)) / PI_L * 6.999, clamp(asin(clamp(n.z, -1.0, 1.0)) / PI_L + 0.5, 0.0, 1.0) * 13.999);
    let i = vec2u(q);
    let f = fract(q);
    let at = 8u * i.y + i.x;
    let shine = mix(mix(living.tabs[at].rgb, living.tabs[at + 1u].rgb, f.x), mix(living.tabs[at + 8u].rgb, living.tabs[at + 9u].rgb, f.x), f.y);
    if (any(shine > vec3f(0.0))) { o += shine * giant_column(GiantSeen(4.0, 0.0, vec2f(39.75, 5.905)), cloud, dye) * (0.75 + 0.25 * m1) * (1.0 - exp(-4.0 * max(m1, 0.0))); }
  }
  // What it does not send back it gives off as warmth; where cloud is thin that comes from below, and is warmer.
  let white = giant_column(GiantSeen(1.0, 0.0, vec2f(39.5, 0.0)), cloud, dye);
  return o + clamp(1.0 - white, vec3f(0.0), vec3f(1.0)) * giant_heat(living.pale.w + 7.0 * (1.0 - raw.x));
}
// Air over the edge of one without columns: light that grazes a shell which thins outward.
fn giant_rim(b: Ball, hit: GiantHit, d: vec3f) -> vec3f {
  if (living.dark.w < 0.5 || living.band.y > 1.0 || hit.off <= 1.0 || hit.off > 1.26) { return vec3f(0.0); }
  let v = giant_axes(-d);
  let tau = 1.2 * exp(-min((hit.off - 1.0) / living.gas.w, 50.0));
  let wide = sqrt(4.0 * living.gas.w);
  var clear = vec3f(0.0);
  for (var l = 0u; l < 8u; l++) { clear += living.tabs[120u + l].rgb * giant_share(living.dark.rgb, l); }
  var o = vec3f(0.0);
  for (var i = 0u; i < min(view.sources, LIFE_SUNS); i++) {
    let l = light_at(BodyPoint(b.id, giant_view(hit.n), -1.0, 0.0), i);
    let s = giant_axes(l.dir);
    let c = dot(v, s);
    o += l.light / PI_L * 0.25 * (1.0 - exp(-tau)) * clear * (0.75 * (1.0 + c * c) + 6.0 * exp(-(1.0 + c) / 0.12)) * smoothstep(-wide, wide, dot(hit.n, s));
  }
  return o;
}
