// A ball of gas: belts and zones drawn out by its winds, storms in their shear, and a haze that the edge of the disc shows.
fn swirl3(c: vec3i, s: u32) -> u32 { var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (bitcast<u32>(c.z) * 0xcb1ab31fu) ^ (s * 0x9e3779b9u); h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; return h ^ (h >> 15u); }
fn lean(c: vec3i, s: u32, f: vec3f) -> f32 { let h = swirl3(c, s); return dot(vec3f(vec3u(h, h >> 10u, h >> 20u) & vec3u(1023u)) * (2.0 / 1023.0) - 1.0, f); }
fn swirl(p: vec3f, s: u32) -> f32 {
  let b = floor(p); let x = p - b; let c = vec3i(b); let w = x * x * x * (x * (x * 6.0 - 15.0) + 10.0); let o = vec2i(0, 1);
  let q = mix(mix(lean(c, s, x), lean(c + o.yxx, s, x - vec3f(o.yxx)), w.x), mix(lean(c + o.xyx, s, x - vec3f(o.xyx)), lean(c + o.yyx, s, x - vec3f(o.yyx)), w.x), w.y);
  let r = mix(mix(lean(c + o.xxy, s, x - vec3f(o.xxy)), lean(c + o.yxy, s, x - vec3f(o.yxy)), w.x), mix(lean(c + o.xyy, s, x - vec3f(o.xyy)), lean(c + o.yyy, s, x - vec3f(1.0)), w.x), w.y);
  return 3.52 * mix(q, r, w.z);
}
// Its cloud tops at a place (unit, ground axes): x 0 pale zones to 1 dark belts, y strength of red storms, z height of the tops (bright, high) about 0. foot: a pixel over the radius.
fn belts(p: vec3f, foot: f32) -> vec3f {
  let seed = u32(living.band.x);
  let lat = asin(clamp(p.z, -1.0, 1.0));
  // Winds go east and west by turns and are strongest at the equator: each latitude has turned by its own angle.
  let jets = 11.0 + f32(seed % 5u);
  let blow = 0.35 * cos(jets * lat) + 0.9 * exp(-lat * lat * 40.0);
  let turned = living.band.w * blow;
  let c = cos(turned); let s = sin(turned);
  let q = vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
  // Waves drawn out along the wind: eight times as long as wide, finer in three steps, and folded where the shear is strong.
  let shear = sin(jets * lat);
  var wind_ = 0.0; var a = 0.5; var f = 3.0;
  var warp = vec3f(0.0);
  for (var i = 0u; i < 6u; i++) {
    let on = smoothstep(0.6, 0.2, foot * f * 3.0);
    if (on <= 0.0) { break; }
    let r = vec3f(q.xy * f, q.z * f * (4.0 - 0.45 * f32(i))) + warp;
    let n = swirl(r, seed + i);
    wind_ += on * a * n;
    warp += 0.55 * vec3f(n, -n, 0.6 * n);
    a *= 0.62; f *= 2.15;
  }
  let edge = lat + 0.028 * wind_ * (0.5 + abs(shear)) + 0.006 * swirl(vec3f(p.z * 20.0, 0.0, 0.5), seed + 40u);
  let rows = 0.62 * sin(jets * edge + 0.7) + 0.42 * sin(2.0 * jets * edge * 1.13 + f32(seed % 7u)) + 0.42 * swirl(vec3f(edge * 21.0, 0.5, 0.5), seed + 41u) + 0.3 * swirl(vec3f(edge * 55.0, 0.5, 0.5), seed + 42u);
  var dark = smoothstep(-0.7, 0.95, rows + 0.55 * wind_ * (0.3 + abs(shear))) * mix(1.0, 0.55, smoothstep(0.8, 1.3, abs(lat)));
  var red = 0.0;
  var high = 0.35 * wind_;
  // Ovals that roll between two winds: a few large ones, each at its own latitude, white or red.
  for (var k = 0u; k < 9u; k++) {
    let h = swirl3(vec3i(i32(k), 3, 9), seed + 50u);
    let u = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
    let row = (floor(u.x * 8.0) - 3.5) * 3.14159265 / jets * 0.92;
    let wide = select(0.035 + 0.045 * u.z, 0.2, k == 0u);
    let lon = 6.2831853 * u.y + living.band.w * 0.3 * (0.35 * cos(jets * row));
    let mid = vec3f(cos(row) * cos(lon), cos(row) * sin(lon), sin(row));
    if (dot(mid, p) < 0.8) { continue; }
    let e = vec3f(-sin(lon), cos(lon), 0.0);
    let x = dot(p, e) / wide; let y = (lat - row) / (wide * 0.52);
    let r = sqrt(x * x + y * y);
    if (r > 2.4) { continue; }
    let spin = 5.0 * exp(-r * 1.1) ;
    let ang = atan2(y, x) + spin;
    let arm = select(0.0, 0.5 * swirl(vec3f(r * 5.0, 2.0 * cos(ang), 2.0 * sin(ang)), seed + 60u + k), foot < wide * 0.2);
    let in_ = smoothstep(1.05, 0.85, r + 0.06 * arm);
    let rim = exp(-pow((r - 1.18) / 0.2, 2.0));
    dark = mix(dark, select(0.05, 0.5, k == 0u) + 0.25 * arm, in_);
    dark *= 1.0 - 0.75 * rim;
    red = max(red, in_ * select(0.0, 0.85 + 0.3 * arm, k == 0u || k == 5u));
    high += 0.6 * in_;
  }
  return vec3f(clamp(dark, 0.0, 1.0), clamp(red, 0.0, 1.0), high);
}
fn giant_light(b: Ball, at: vec3f, d: vec3f, foot: f32) -> vec3f {
  let p = life_ground(at);
  let k = belts(p, foot);
  var back = mix(living.pale.rgb, living.dark.rgb, k.x);
  // Haze over the poles hides the belts and is greyer.
  let polar = smoothstep(0.75, 0.98, abs(p.z));
  back = mix(back, 0.72 * dot(back, vec3f(0.33)) * vec3f(0.92, 1.0, 1.08), 0.6 * polar);
  back = mix(back, living.red.rgb, k.y) * (1.0 + 0.13 * k.z);
  let v = max(-dot(at, d), 0.02);
  // Deep haze and cloud darken to the edge more slowly than matt ground (Minnaert 1941); near the poles the haze is grey-blue.
  let m = 0.92;
  var o = vec3f(0.0);
  for (var i = 0u; i < min(view.sources, LIFE_SUNS); i++) {
    let l = light_at(BodyPoint(b.id, at, 0.0, 0.0), i);
    let c = max(dot(at, l.dir), 0.0);
    if (c <= 0.0) { continue; }
    o += l.light * ring_pass(at * b.radius, l.dir) * pow(c, m) * pow(v, m - 1.0) * back / PI_L;
  }
  // Belts are holes in the upper cloud: warmer light from below.
  return o + (1.0 - back) * black(living.pale.w + 7.0 * k.x - 3.0 * k.z);
}
