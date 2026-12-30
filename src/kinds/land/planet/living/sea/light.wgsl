struct StillWater { way: vec3f, share: f32, sky: vec3f, lets: f32, within: vec3f, bed: f32, fall: f32 }
var<private> mirrored: StillWater;
fn mirrored_less(w: f32) { mirrored.share *= w; mirrored.sky *= w; mirrored.lets *= w; mirrored.within *= w; }
fn mirrored_under() -> u32 { return (pack2x16float(vec2f(clamp(mirrored.bed, 0.0, 6e4), 0.0)) & 0xffffu) | (u32(clamp(mirrored.fall, 0.0, 1.0) * 255.0 + 0.5) << 16u) | (u32(clamp(mirrored.lets, 0.0, 1.0) * 255.0 + 0.5) << 24u); }
fn mirrored_word() -> u32 {
  let s = u32(clamp(sqrt(mirrored.share), 0.0, 1.0) * 255.0 + 0.5);
  if (s == 0u) { return 0u; }
  let n = mirrored.way / (abs(mirrored.way.x) + abs(mirrored.way.y) + abs(mirrored.way.z));
  let q = select(n.xy, (1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)), n.z < 0.0);
  let i = vec2u(clamp(q * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * 4095.0 + 0.5);
  return i.x | (i.y << 12u) | (s << 24u);
}
fn mirrored_seen(m: StillWater, pass_: vec3f) {
  let share = m.share * dot(pass_, vec3f(1.0 / 3.0));
  if (share > mirrored.share) { mirrored = StillWater(m.way, share, m.sky * pass_, m.lets * dot(pass_, vec3f(1.0 / 3.0)), m.within * pass_, m.bed, m.fall); }
}
fn stream_place(d: vec3f, far: f32) -> vec2f { return vec2f(dot(d, living.east.xyz), dot(d, living.north.xyz)) * far * 1e3 + vec2f(living.east.w, living.north.w); }
var<private> water_place: vec4f;
fn place_off(b: Ball, d: vec3f, far: f32) -> vec4f { if (b.land < 0.5) { return vec4f(0.0); } return vec4f((lands.bodies[ground].under * lands.bodies[ground].above + life_ground(d) * far) / b.radius, 1.0); }
fn land_in_water(b: Ball, up: vec3f, h: f32, r: vec3f) -> LandAhead {
  if (b.land < 0.5 || water_place.w < 0.5) { return LandAhead(); }
  let met = land_ahead(life_ground(up), water_place.xyz, h, life_ground(r));
  if (met.share <= 0.0 || (living.soak.w > 1.0 && met.h <= 0.0)) { return LandAhead(); }
  return met;
}
fn land_in_water_up(met: LandAhead) -> vec3f { return to_view(normalize(lands.bodies[ground].under + met.off)); }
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
var<private> foam_there: f32;
var<private> sea_tall_m: f32;
var<private> waves_far: f32;
var<private> deep_within: vec3f;
var<private> deep_water: vec4f;
var<private> water_air: vec4f;
var<private> water_lump: f32;
var<private> water_net: f32 = 1.0;
struct Wet { n: vec3f, deep: f32, bed: vec3f, rough: f32, warm: f32, silt: f32, foam: f32, share: f32, ice: f32 }
var<private> wet_bed: vec4f;
struct WaterWay { r: vec3f, fr: f32, v: f32, sd: f32 }
fn water_way(up: vec3f, n: vec3f, d: vec3f, rough: f32) -> WaterWay {
  let v = max(-dot(n, d), 0.02);
  let sd = sqrt(0.5 * rough);
  // source: after Bruneton et al. 2010
  let fr = clamp(fresnel(max(v, 0.0) + 0.7 * sd * (1.0 - v), living.soak.w), 0.0, 1.0);
  var r = reflect(d, normalize(n - 0.7 * sd * (1.0 - v) * normalize(d + up * 1e-4)));
  let ru = dot(r, up);
  if (ru < 0.02) { r = normalize(r + up * (0.04 - ru)); }
  return WaterWay(r, fr, v, sd);
}
fn water_old() -> bool { return living.clouds == 2u && living.over[0].w > 0.5; }
fn water_light(b: Ball, up: vec3f, wet: Wet, d: vec3f, f: Fall, h: f32, way: WaterWay, land: vec4f, sky: Haze, ahead: Haze, cloud: Mirrored) -> vec3f {
  let ior = living.soak.w;
  let n = wet.n; let deep = wet.deep; let bed = wet.bed; let rough = wet.rough; let warm = wet.warm; let silt = wet.silt; let foam = wet.foam;
  let v = way.v; let sd = way.sd; let r = way.r;
  var fr = way.fr;
  let old = water_old();
  var o = vec3f(0.0);
  if (old) {
    let l = light_at(BodyPoint(b.id, up, 0.0, h), 0u);
    let m = water_mirror(up, n, d, select(vec3f(0.5 * rough, 0.5 * rough, 0.0), waves_ways, waves_ways.x > 0.0), ior, l.dir, l.light * old_plane(2).rgb * old_plane(2).w, l.whole, l.width, living.east.xyz, living.north.xyz);
    o = m.rgb; fr = m.w;
    o = mix(o, fr * land.rgb, land.w);
    if (foam_there > 0.5 && deep > 10.0) {
      let e = living.east.xyz; let a = living.north.xyz; let nz = max(dot(n, up), 0.05); var froth = Froth(0.0, 0.0, 0.0, 0.0); if (foam_there > 1.5) { froth = froth_at(waves_rest, living.gusts.y, waves_over); }
      let own = old_wet(m, -vec2f(dot(n, e), dot(n, a)) / nz, -vec3f(dot(d, e), dot(d, a), dot(d, up)), vec3f(dot(l.dir, e), dot(l.dir, a), dot(l.dir, up)), waves_rest, waves_high, froth, f.beams[0], f.sky, sea_tall_m, waves_over, waves_far) + (1.0 - fr) * black(warm);
      let open = smoothstep(10.0, 28.0, deep); deep_within = max(own - o, vec3f(0.0)) * (1.0 - foam_cover);
      if (open >= 1.0) { let fall = max(-dot(d, up), 0.02); mirrored = StillWater(r, fr * (1.0 - foam_cover), o * (1.0 - foam_cover), 0.55 * (1.0 - fr) * (1.0 - foam_cover), deep_within, deep / fall, fall); return own; }
      deep_water = vec4f(own, open);
    }
  } else {
  o = fr * sky.light;
  if (land.w < 1.0 && cloud.place < 1e29) { o = fr * (ahead.light + ahead.soft * cloud.light + cloud.veil * max(sky.light - ahead.light, vec3f(0.0))); }
  o = mix(o, fr * land.rgb, land.w);
  }
  mirrored = StillWater(r, fr * (1.0 - foam), o * (1.0 - foam), 0.55 * (1.0 - fr) * (1.0 - foam), vec3f(0.0), max(deep, 0.0) / max(-dot(d, up), 0.02), max(-dot(d, up), 0.02));
  let a = living.soak.rgb + silt * vec3f(0.06, 0.18, 0.5) * select(0.0, 1.0, living.soak.g < 2.0);
  let s = living.murk.rgb + silt * vec3f(0.16, 0.12, 0.07) * select(0.0, 1.0, living.soak.g < 2.0);
  let whole = 0.33 * s / max(a + s, vec3f(1e-9));
  var lit = vec3f(0.0);
  var seen = whole + (bed - whole) * exp(-min(2.3 * (a + s) * max(deep, 0.0), vec3f(60.0)));
  if (living.seconds.z > 0.0) {
    // source: cloud/rivers-lakes draw.rs (path)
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
    down += f.beams[k] * c * (1.0 - fresnel(c, ior));
    // The sun on the slopes that mirror it: their share is a normal spread of slopes (Cox and Munk 1954), widened by the sun's own disc.
    if (old && k == 0u) { continue; }
    let half_ = normalize(l - d);
    let hn = dot(half_, n);
    if (hn > 0.05) {
      let var2 = rough + 2.2e-5;
      let t2 = (1.0 - hn * hn) / (hn * hn);
      let shape = exp(-min(t2 / var2, 60.0)) / (PI_L * var2 * hn * hn * hn * hn);
      let hid = 1.0 / (1.0 + sd * (0.5 / max(v, 0.03) * 0.2 + 0.1 / max(c, 0.03)));
      o += f.beams[k] * fresnel(dot(half_, l), ior) * shape * hid / (4.0 * max(v, 0.03 + 0.6 * sd));
    }
  }
  o += (1.0 - fr) * down / PI_L * seen * 0.55;
  mirrored.within = mix(mirrored.lets * down / PI_L * seen, deep_within, deep_water.a);
  if (living.seconds.z > 0.0) { let c = max(dot(n, f.ways[0]), 0.0); o += (1.0 - fr) * f.beams[0] * c * (1.0 - fresnel(c, ior)) / PI_L * lit * 0.55; }
  o += (1.0 - fr) * black(warm);
  let white = 0.55 * exp(-min(living.soak.rgb * 0.002, vec3f(30.0)));
  var on = f.sky;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { on += f.beams[k] * max(dot(up, f.ways[k]), 0.0); }
  if (living.seconds.z > 0.0) { return mix(o, vec3f(0.60, 0.605, 0.60) * (1.0 + 0.22 * water_lump) * on / PI_L, foam); }
  return mix(mix(o, white * on / PI_L + (1.0 - white) * black(warm), foam), deep_water.rgb, deep_water.a);
}
