fn land_wet(off: vec3f, level: f32) -> vec2f {
  let f = face_spot(off);
  let l = u32(level);
  let t = level - f32(l);
  let a = page_spot(f, l);
  var o = read_page(land_state, a, a.node).yz;
  if (t > 0.02) { let c = page_spot(f, l + 1u); o = mix(o, read_page(land_state, c, c.node).yz, t); }
  return o;
}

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
fn wet_skin(off: vec3f, soaked: f32, up: f32, far: f32) -> vec2f {
  let film = smoothstep(0.12, 0.33, soaked);
  if (film <= 0.0) { return vec2f(0.0); }
  let level = smoothstep(0.965, 0.99, up);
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
  o.rough = min(o.spread + 0.35 * lie.soils[SOIL_LEAVES], 0.8);
  // Soaked soil is darker: light goes round in the water between its grains (Lekner and Dorf 1988). Leaves and snow are not soil.
  o.soil = clamp(1.0 - lie.soils[SOIL_LEAVES] - lie.soils[SOIL_SNOW], 0.0, 1.0);
  o.skin = wet_skin(hit.off, o.state.x * o.soil, dot(o.n, p), hit.far);
  o.place = heat_place(o.n);
  o.cool = living.wind.w * max(hit.h, 0.0);
  return o;
}
fn land_water(b: Ball, hit: LandHit, d: vec3f, e: Earth) -> Wet {
  let state = e.state; let skin = e.skin;
  let stands = clamp(2.0 * state.y, 0.0, 1.0);
  let share = max(stands, skin.y);
  if (share <= 0.004) { return Wet(); }
  let q = max(2.0 * state.y - 1.0, 0.0);
  let cold = level_heat(e.place, SOIL_STAINED) - e.cool;
  let ice = smoothstep(living.murk.w - 2.0, living.murk.w - 9.0, cold);
  let shown = lands.bodies[ground].width == -1.0 && lands.bodies[ground].surge > 0.5;
  var top = hit.at;
  water_place = vec4f(hit.off, 1.0);
  var foam = 0.0;
  var fine = 0.004;
  let bed = e.lie.sent;
  water_air = vec4f(0.0); water_lump = 0.0; water_net = 1.0;
  if (living.waves == 2u && stands > 0.0) {
    let here = stream_place(d, hit.far);
    let k = stream_look(here, max(1e3 * hit.far * lands.bodies[ground].pixel, 5e-4));
    let lean = k.slope + stream_tilt();
    top = normalize(hit.at - living.east.xyz * lean.x - living.north.xyz * lean.y);
    if (dot(top, d) > -0.02) { top = normalize(top - d * (dot(top, d) + 0.02)); }
    foam = clamp(k.foam, 0.0, 1.0); fine = max(k.spread, 2e-6); water_lump = k.lump; water_air = stream_beaten(k.air);
    let into = refract(d, top, 1.0 / living.soak.w);
    let fall = max(-dot(into, hit.at), 0.15);
    let along = (into + hit.at * fall) * (min(60.0 * q * q, 6.0) / fall);
    let there = hit.off + to_ground(along) * (1e-3 / b.radius);
    water_net = stream_net(here + vec2f(dot(along, living.east.xyz), dot(along, living.north.xyz)));
    if (!shown && land_wet(there, hit.level).y > 0.02) { wet_bed = vec4f(there, hit.level); }
  }
  return Wet(top, select(select(0.03, 60.0 * q * q + 0.6 * (1.0 - living.seconds.z), stands >= skin.y), 0.0, shown), select(bed, e.lie.sent / 0.55, shown), fine, cold, 0.55 * (1.0 - living.seconds.z), foam, share, ice);
}
fn life_land(b: Ball, hit: LandHit, d: vec3f, e: Earth, f: Fall, level: Fall, round: About, wet: Wet, water: vec3f) -> vec3f {
  let p = to_ground(hit.at);
  let lie = e.lie; let n = e.n; let n_view = e.n_view; let state = e.state; let skin = e.skin; let spread = e.spread; let rough = e.rough; let soil = e.soil; let place = e.place; let cool = e.cool;
  var on = vec3f(0.0);
  if (lands.bodies[ground].width == 0.0) {
    on = f.open * round.sky;
    if (round.near > 0.0 && any(round.back > vec3f(0.0))) { on += about_light(round, level.beams[0], level.beams[1], f.open); }
  }
  if (lands.bodies[ground].width == 0.0 && lie.closed > 0.0) {
    var about = f.open;
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { about += f.beams[k] * max(dot(hit.at, f.ways[k]), 0.0); }
    let left = 1.0 - lie.closed;
    on = on * left + about * lie.closed * 0.45 * left / (1.0 - 0.45 * lie.closed);
  }
  if (lands.bodies[ground].width == 0.0) { on += f.lamps; }
  if (lands.bodies[ground].width != 0.0) {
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
  let rimmed = living.rims[1].x > 0.0;
  var s = waves_at(b, at, d, far, pixel, blow, select(deep, 3000.0, rimmed));
  foam_load(); sea_tall_m = foam.page3.w; foam_there = select(0.0, foam.on, living.waves != 0u && living.clouds == 2u && waves_over > 0.0); waves_far = 1e3 * far; deep_water = vec4f(0.0);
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
fn life_sea(b: Ball, at: vec3f, f: Fall, wet: Wet, water: vec3f) -> vec3f {
  let ice = wet.ice; let kelvin = wet.warm;
  var o = water;
  if (ice > 0.003) {
    var on = f.sky;
    for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * max(dot(at, f.ways[k]), 0.0); }
    let snow = select(vec3f(0.7), lands.bodies[ground].soils[SOIL_SNOW].sent, b.land > 0.5);
    mirrored_less(1.0 - ice);
    o = mix(o, snow * 0.85 * on / PI_L + (1.0 - snow) * black(kelvin - 4.0), ice);
  }
  return o;
}
