struct Soil { sent: vec3f, inertia: f32, takes: array<vec4f, 2> }
struct LandBody {
  axes: array<vec4f, 3>,
  pole: vec3f, radius: f32,
  noon: vec3f, top: f32,
  bottom: f32, pixel: f32, levels: u32, shade: f32,
  under: vec3f, above: f32,
  texel: f32, surge: f32, width: f32, hot: f32,
  watts: array<vec4f, 8>,
  on: array<vec4f, 3>, cells: array<vec4u, 78>,
  soils: array<Soil, 8>,
  heat: array<array<vec4f, 2>, 2701>,
  glow: array<array<vec4f, 64>, 8>,
}
struct Lands {
  now: f32, mask: u32, pad0: f32, pad1: f32,
  paint: array<vec4f, 3>,
  bodies: array<LandBody>,
}
struct Head { mid: f32, names: u32, high: f32, steep: f32, rest: array<vec4f, 2>, name: u32, i: u32, j: u32, since: f32 }
struct Pages { table: array<u32, LAND_TABLE>, heads: array<Head> }
@group(0) @binding(8) var<storage, read> lands: Lands;
@group(0) @binding(9) var<storage, read> pages: Pages;
@group(0) @binding(10) var land_smooth: sampler;
@group(0) @binding(11) var land_height: texture_2d_array<f32>;
@group(0) @binding(12) var land_share: texture_2d_array<f32>;
@group(0) @binding(13) var land_state: texture_2d_array<f32>;
@group(0) @binding(14) var land_cover: texture_2d_array<f32>;

const LAND_PAINTED = 255u;   // source: planet/land/made/placed.ts (PAINTED)
var<private> ground: u32;

fn to_ground(v: vec3f) -> vec3f { return lands.bodies[ground].axes[0].xyz * v.x + lands.bodies[ground].axes[1].xyz * v.y + lands.bodies[ground].axes[2].xyz * v.z; }
fn to_view(v: vec3f) -> vec3f { return vec3f(dot(lands.bodies[ground].axes[0].xyz, v), dot(lands.bodies[ground].axes[1].xyz, v), dot(lands.bodies[ground].axes[2].xyz, v)); }

// #import ./pages.wgsl
// #import ./hit.wgsl

// source: makers/land/terrain/lava-places/heat.ts
struct Lie { slope: vec3f, spread: f32, sent: vec3f, high: f32, strewn: vec4f, soils: array<f32, 8>, grain: vec3f, sand: vec3f,
  lamp: vec2f, gloss: vec2f, closed: f32, melt: vec2f, open: f32, mean_open: f32 }
// source: makers/land/planet-sites/made/placed.ts (way), makers/life/flora/sites/grown.ts (LIES)
fn painted_soil(way: u32) -> u32 {
  var soil = 3u;
  switch way {
    case 2u: { soil = 7u; }
    case 6u, 7u, 10u: { soil = 6u; }
    case 11u: { soil = 4u; }
    case 12u: { soil = 0u; }
    default: {}
  }
  return select(3u, soil, any(lands.bodies[ground].soils[soil].sent > vec3f(0.0)));
}
fn lie_on(o: ptr<function, Lie>, f: FaceSpot, s: PageSpot, w: f32) {
  let here = read_page(land_height, s, s.node);
  let du = read_page(land_height, s, s.node + vec2f(0.5, 0.0)).x - read_page(land_height, s, s.node - vec2f(0.5, 0.0)).x;
  let dv = read_page(land_height, s, s.node + vec2f(0.0, 0.5)).x - read_page(land_height, s, s.node - vec2f(0.0, 0.5)).x;
  (*o).slope += w * 1e-3 * s.scale / (f.front * lands.bodies[ground].radius) * (du * (f.u - f.uv.x * f.w) + dv * (f.v - f.uv.y * f.w));
  let state = read_page(land_state, s, s.node);
  let names = pages.heads[s.page].names;
  let painted = (names & 255u) == LAND_PAINTED;
  let hot = lands.bodies[ground].hot;
  let made = lands.bodies[ground].width != 0.0;
  var cover: vec4f;
  if (hot != 0.0 || painted || !made) { cover = read_page(land_cover, s, s.node); }
  if (hot != 0.0) {
    let open = state.z;
    let rough = cover.x;
    (*o).melt += w * vec2f(here.y, open * open);
    (*o).spread += w * rough * rough;
  } else { (*o).spread += w * here.y; }
  (*o).high += w * (pages.heads[s.page].mid + 1e-3 * here.x);
  let share = read_page(land_share, s, s.node);
  let fifth = state.w;
  let rest = max(1.0 - fifth - dot(share, vec4f(1.0)), 0.0);
  if (made || painted) { (*o).closed += w * select(state.y, state.w, painted); }
  if (painted) {
    let c = share.rgb * share.rgb;
    (*o).sent += w * (c.r * lands.paint[0].rgb + c.g * lands.paint[1].rgb + c.b * lands.paint[2].rgb);
    (*o).soils[painted_soil(u32(textureLoad(land_share, vec2i(s.corner + s.node), s.layer, 0).w * 255.0 + 0.5) >> 4u)] += w;
    (*o).strewn += w * cover * cover;
    if (hot < 0.0) { (*o).lamp += w * vec2f(state.y + (share.w - 0.50196) / 255.0 * step(0.002, state.y), cover.w); (*o).gloss += w * cover.zy; }
    return;
  }
  for (var k = 0u; k < 13u; k++) {
    var soil = k;
    var part = 0.0;
    if (k < 4u) { soil = ((names >> (8u * k)) & 255u) - 1u; part = share[k]; }
    else if (k == 4u) { soil = (pages.heads[s.page].name >> 16u) & 255u; part = fifth; }
    else { soil = k - 5u; part = rest * pages.heads[s.page].rest[soil / 4u][soil % 4u]; }
    if (part <= 0.0) { continue; }
    part *= w;
    (*o).sent += part * lands.bodies[ground].soils[soil].sent;
    (*o).soils[min(soil, 7u)] += part;
  }
  if (!made) { (*o).strewn += w * cover * cover; }
}
fn land_lie(off: vec3f, level: f32) -> Lie {
  let f = face_spot(off);
  var o = Lie();
  let l = u32(level);
  let t = level - f32(l);
  for (var n = 0u; n < 2u; n++) {
    var left = select(1.0 - t, t, n == 1u);
    if (left < 0.02) { continue; }
    var s = page_spot(f, l + n);
    for (var k = 0u; k < LAND_UNDER; k++) {
      let w = left * select(page_shown(s), 1.0, k == LAND_UNDER - 1u);
      if (w > 0.0) { lie_on(&o, f, s, w); }
      left -= w;
      if (left <= 0.0) { break; }
      s = page_spot(f, s.level - 1u);
    }
  }
  o.sand = vec3f(1.0);
  o.open = 1.0;
  o.mean_open = 1.0;
  // #place lie
  return o;
}

// #import ./laws.wgsl

fn melt_shines(kelvin: f32) -> f32 { return 0.95 - 0.15 * clamp((kelvin - 1000.0) / 443.0, 0.0, 1.0); }

var<private> land_gloss: vec4f;

fn land_light(hit: LandHit, body: u32, d: vec3f) -> vec3f {
  let p = to_ground(hit.at);
  let lie = land_lie(hit.off, hit.level);
  let n = normalize(p - lie.slope);
  let n_view = to_view(n);
  let n_seen = to_view(normalize(p - lie.slope - lie.grain));
  let spread = min(0.5 * lie.spread + 0.5 * dot(lie.strewn, vec4f(1.0)), 0.6);
  let own = lands.bodies[ground].width != 0.0;
  let near = select(vec2f(0.6, 0.5), vec2f(0.55, 1.0), lands.bodies[ground].width < -1.5);
  var soil = lie.sent;
  if (lands.bodies[ground].width > 0.0) { soil = hapke_w(clamp(lie.sent, vec3f(0.0), vec3f(0.999))); }
  var made = vec3f(0.0);
  var shine = vec3f(0.0);
  var even = vec3f(0.0);
  var glint = vec3f(0.0);
  var lit = vec3f(0.0);
  var watts: array<vec2f, 8>;   // of each source: what falls here, and what would with nothing in the way
  var about = About();
  var free: array<vec3f, ABOUT_SUNS>;
  var above = vec3f(0.0);
  var sun_cavity = vec3f(0.0);
  let micro_open = clamp(lie.open, 0.0, 1.0);
  // source: Kajiya 1986; Stewart & Langer 1997, cavity horizon sine and energy-conserving multi-bounce radiosity V / (1 - (1 - V) * rho)
  let micro_horizon = sqrt(max(1.0 - micro_open, 0.0));
  let cavity_closed = 1.0 - micro_open;
  let cavity_albedo = clamp(lie.sent, vec3f(0.0), vec3f(0.999));
  let cavity_denom = max(vec3f(1.0) - cavity_closed * cavity_albedo, vec3f(1e-3));
  let cavity_sky = vec3f(micro_open) / cavity_denom;
  if (!own) {
    var ways: array<vec3f, ABOUT_SUNS>;
    for (var k = 0u; k < min(view.sources, ABOUT_SUNS); k++) { ways[k] = to_ground(sun_way(BodyPoint(body, hit.at, 0.0, hit.h), k)); }
    about = land_about(body, p, hit.off, hit.h, n, ways, land_texel(hit));
  }
  for (var k = 0u; k < min(view.sources, 8u); k++) {
    let sun = to_ground(sun_way(BodyPoint(body, hit.at, 0.0, hit.h), k));
    let edge = land_edge(p, hit.off, hit.h, sun, lie.slope, hit.level);
    var l: Lit;
    var open_ = vec3f(0.0);
    for (var q = 0u; q < twice(); q++) {
      if (q == 1u && !has_air(body) && !own && (k >= ABOUT_SUNS || about.near <= 0.0)) { break; }
      let one = light_at(BodyPoint(body, hit.at, select(edge, -1.0, q == 1u), hit.h), k);
      if (q == 0u) { l = one; } else { open_ = one.light; }
    }
    var beam = vec3f(1.0);
    if (has_air(body)) {
      beam = air_beam(hit.h, dot(hit.at, l.dir), lands.bodies[ground].radius);
      let sky = open_ * air_sky(hit.h, dot(p, sun));
      if (own) { lit += sky * (1.0 - lie.closed) * cavity_sky + lie.closed * lie.sent * (max(dot(p, sun), 0.0) * near.x * beam * open_ + near.y * sky); }
      else { above += sky; }
    }
    if (k < ABOUT_SUNS && about.near > 0.0) { free[k] = beam * open_; }
    // #place beam
    if (own && !has_air(body)) { lit += lie.closed * lie.sent * max(dot(p, sun), 0.0) * near.x * open_; }
    // #place sun_next
    let micro_sun = select(smoothstep(micro_horizon * 0.4, min(micro_horizon * 1.15 + 0.08, 1.0), max(dot(n_view, l.dir), 0.0)), 1.0, micro_open >= 0.999);
    sun_cavity += l.light * beam * max(dot(n_view, l.dir), 0.0);
    if (own) {
      even += l.whole * beam * max(dot(hit.at, l.dir), 0.0);
      if (lands.bodies[ground].hot < -2.0 && lie.melt.x > 1350.0) {
        let wide = select(0.21, 0.05, lands.bodies[ground].hot < -2.8);
        let off = acos(clamp(dot(hit.at, normalize(l.dir - d)), -1.0, 1.0)) / wide;
        glint += 0.05 * exp(-off * off) / (12.5663706 * wide * wide) * l.light * beam;
      }
      if (lie.gloss.x > 0.02) {
        let nh = dot(n_view, normalize(l.dir - d));
        let c = nh * nh * (0.09 - 1.0) + 1.0;
        shine += 0.05 * 0.09 / (3.14159265 * c * c) / (4.0 * max(-dot(n_view, d), 1e-3) + 0.2) * l.light * beam * step(0.0, dot(n_view, l.dir));
      }
      made += l.light * beam * micro_sun * made_law(n_seen, l.dir, -d, min(lie.spread, 0.5), soil, lands.bodies[ground].surge, lands.bodies[ground].width);
    } else if (lands.bodies[ground].surge < 0.0) {
      made += l.light * beam * micro_sun * land_airless(n_seen, l.dir, -d, lie.sent);
    } else {
      lit += l.light * beam * micro_sun * land_law(n_seen, l.dir, -d, spread);
    }
    // #place sun_done
    let whole = l.whole.y * lands.bodies[ground].watts[k].x;
    watts[k] = whole * vec2f(max(dot(n_view, l.dir), 0.0) * l.share.y, max(dot(n, sun), 0.0));
  }
  if (!own) {
    let cavity_sun_bounce = (cavity_closed * micro_open * cavity_albedo) / cavity_denom;
    lit += above * about.sky * cavity_sky + cavity_sun_bounce * sun_cavity + about_light(about, free[0], free[1], above);
  }
  if (air.mist.z > 0.0 && hit.far < 2.0 && (air.top <= 0.0 || air.body == body)) { lit += lamps_on(d * hit.far * 1000.0, n_view); }
  // #place ground_more
  var sent = lie.sent * (lit / 3.14159265) + made / 3.14159265;
  if (lie.lamp.x > 0.0) { sent += lie.sent / 3.14159265 * exp(30.0 * lie.lamp.x - 26.0) * glow_at(7u, 600.0 * pow(6.5, lie.lamp.y)).rgb; }
  land_gloss = vec4f(0.0);
  if (lie.gloss.x > 0.02) {
    let m = max(-dot(n_view, d), 1e-3);
    let r = d + 2.0 * m * n_view;
    land_gloss = vec4f(r, min(mix(0.5, 0.6, lie.gloss.y), 0.045 + 0.955 * pow(1.0 - min(m, 1.0), 5.0)) * lie.gloss.x * (1.0 - lie.closed) * smoothstep(mix(-0.1, 0.15, lie.gloss.y), mix(0.3, 0.6, lie.gloss.y), dot(r, hit.at)));
    sent += lie.gloss.x * shine;
  }
  if (lands.bodies[ground].hot <= -2.0) {
    let cool = -2.0 - lands.bodies[ground].hot;
    let mv = max(dot(hit.at, -d), 0.12);
    let cover = select(0.0, 1.0 - exp(-2.5 * lie.melt.y / mv), cool > 0.0);
    let own = lie.melt.x;
    let top = max(400.0, own * cool);
    let cloud = select(vec3f(0.50, 0.46, 0.40), vec3f(0.45, 0.42, 0.38), cool > 0.8);
    let shown = cloud.r * lands.paint[0].rgb + cloud.g * lands.paint[1].rgb + cloud.b * lands.paint[2].rgb;
    return (1.0 - cover) * (sent + glint + melt_shines(own) * glow_at(7u, own).rgb) + cover * (shown * even / 3.14159265 + melt_shines(top) * glow_at(7u, top).rgb);
  }
  if (lands.bodies[ground].hot < 0.0) { return sent + select(0.0, 0.12 + 0.88 * lie.melt.y, lie.melt.x > 700.0) * glow_at(7u, lie.melt.x).rgb; }
  if (lands.bodies[ground].hot > 0.0) {
    let up = select(0.0, dot(p, to_ground(sun_way(BodyPoint(body, hit.at, 0.0, hit.h), 0u))), view.sources > 0u);
    let base = max(lands.bodies[ground].hot * pow(max(up + 0.03, 0.0), 0.25), 45.0);
    let melt = pow(pow(1420.0 * pow(1.0 + 0.50118723 * 3.6 / 1.2, -0.105), 4.0) + pow(base, 4.0), 0.25);
    return sent + 0.93 * (lie.melt.y * glow_at(7u, melt).rgb + (1.0 - lie.melt.y) * glow_at(7u, lie.melt.x).rgb);
  }
  // Every soil glows at its own heat. A slope has the days of the level ground that faces the same way, and so its heat, kept through
  // the night too. A shadow cools it as a sudden loss of light does after `shade` seconds (a steady loss of heat into deep ground: Carslaw and Jaeger 1959, 2.9).
  let place = heat_place(n);
  var glow = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) {
    if (lie.soils[i] <= 0.0) { continue; }
    let flat_heat = level_heat(place, i);
    var lost = 0.0;
    for (var k = 0u; k < min(view.sources, 8u); k++) { lost += lands.bodies[ground].soils[i].takes[k / 4u][k % 4u] * max(watts[k].y - watts[k].x, 0.0); }
    let gives = glow_at(i, flat_heat).a * 5.670374419184432e-8;
    let lead = 0.886227 * lands.bodies[ground].soils[i].inertia / sqrt(lands.bodies[ground].shade);
    var warm = flat_heat;
    let whole = gives * warm * warm * warm * warm + lead * warm - lost;
    for (var step = 0u; step < 4u && lost > 0.0; step++) {
      let cube = gives * warm * warm * warm;
      warm = max((3.0 * cube * warm + whole) / (4.0 * cube + lead), 20.0);
    }
    glow += lie.soils[i] * glow_at(i, warm).rgb;
  }
  return sent + glow;
}
