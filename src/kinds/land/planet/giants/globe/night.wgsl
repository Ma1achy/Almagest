// source: e0d9805e3 kinds/planet/living/shaders/giant.wgsl, itself bands.py `night` of cloud/planet-giants
fn gas_told(list: u32, i: u32) -> f32 { return volume_store[list + (i >> 2u)][i & 3u]; }
fn gas_hash(p: vec3i, s: i32) -> u32 {
  var h = bitcast<u32>(p.x * 374761393 + p.y * 668265263 + p.z * 1440662683 + s * 1274126177);
  h = (h ^ (h >> 15u)) * 2246822519u;
  h = (h ^ (h >> 13u)) * 3266489917u;
  return h ^ (h >> 16u);
}
fn gas_fbm(at: vec3f, s: i32) -> f32 {
  var p = at;
  var o = 0.0;
  var a = 1.0;
  for (var k = 0; k < 4; k++) {
    let i = vec3i(floor(p));
    let f = p - floor(p);
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    for (var c = 0u; c < 8u; c++) {
      let e = vec3u(c >> 2u, (c >> 1u) & 1u, c & 1u);
      let g = gas_hash(i + vec3i(e), s + 101 * k) % 12u;
      let q = f - vec3f(e);
      let x = select(1.0, -1.0, (g & 1u) == 1u);
      let y = select(1.0, -1.0, (g & 2u) == 2u);
      let way = select(select(vec3f(0.0, x, y), vec3f(x, 0.0, y), g < 8u), vec3f(x, y, 0.0), g < 4u);
      let w = mix(1.0 - u, u, vec3f(e));
      o += a * w.x * w.y * w.z * dot(way, q);
    }
    a *= 0.55;
    p = 2.03 * p + vec3f(17.3, -5.1, 9.7);
  }
  return o * 3.75 / 1.19242;
}
fn gas_aurora(n: vec3f, m1: f32) -> f32 {
  var o = 0.0;
  for (var k = 0; k < 2; k++) {
    let c = select(vec3f(0.11451956, 0.04168171, -0.99254615), vec3f(-0.27563736, 0.0, 0.96126170), k == 0);
    let to = dot(n, c);
    if (to < 0.9) { continue; }
    let e = n - to * c;
    let w = atan2(dot(e, vec3f(c.y, -c.x, 0.0)), e.z);
    let d = degrees(acos(clamp(to, -1.0, 1.0))) - select(11.0, 13.5, k == 0) - 1.6 * cos(2.0 * w);
    if (d > 5.0) { continue; }
    let ring = vec2f(cos(w), sin(w));
    let wide = d / (0.45 + 0.25 * clamp(gas_fbm(vec3f(ring * 3.0, 0.0), 5), 0.0, 2.0));
    o += exp(-wide * wide) * max(1.0 + 0.7 * gas_fbm(vec3f(ring * 3.0, 0.0), 5) + 0.35 * gas_fbm(vec3f(ring * 40.0, d * 0.6), 9), 0.15);
    if (d < 0.0) { o += 0.25 * exp(d / 5.0) * max(1.0 + 0.35 * gas_fbm(n * 26.0, 7), 0.0); }
  }
  return o / max(m1, 0.16);
}
fn gas_flashes(list: u32, n: vec3f, v: vec3f, foot: f32, km: f32) -> f32 {
  let size = clamp(0.6 * foot, 60.0 / km, 0.0145);
  let x = i32(floor(fract(atan2(n.y, n.x) / (2.0 * GAS_PI)) * 90.0));
  let y = i32(floor((asin(clamp(n.z, -1.0, 1.0)) / GAS_PI + 0.5) * 45.0));
  var o = 0.0;
  for (var j = max(y - 1, 0); j <= min(y + 1, 44); j++) {
    for (var i = x - 1; i <= x + 1; i++) {
      let cell = u32(j * 90 + (i + 90) % 90);
      let first = u32(gas_told(list, 2u * cell));
      let many = u32(gas_told(list, 2u * cell + 1u));
      for (var k = first; k < first + many; k++) {
        let at = 8100u + 5u * k;
        let lon = (gas_told(list, at) + gas_told(list, at + 1u)) / 2048.0 * 2.0 * GAS_PI;
        let lat = (gas_told(list, at + 2u) + gas_told(list, at + 3u)) / 2048.0 * 2.0 * GAS_PI - 0.5 * GAS_PI;
        let f = vec3f(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat));
        if (dot(f, v) < 0.1) { continue; }
        let to = f - n;
        let across = to - dot(to, v) * v;
        let r = dot(across, across) / (size * size);
        if (r > 32.0) { continue; }
        o += pow(10.0, gas_told(list, at + 4u) - 6.0) * exp(-0.5 * r);
      }
    }
  }
  return o / (2.0 * GAS_PI * size * size * km * km);
}
fn gas_night(info: u32, light: u32, n: vec3f, v: vec3f, m1: f32, foot: f32, radiusKm: f32) -> vec3f {
  let aurora = gas_row(info, GAS_GLOWS).xyz;
  let flash = gas_row(info, GAS_GLOWS + 1u);
  var o = vec3f(0.0);
  if (any(aurora > vec3f(0.0))) { o += aurora * gas_aurora(n, m1); }
  if (any(flash.xyz > vec3f(0.0))) { o += flash.xyz * gas_flashes(light + u32(flash.w), n, v, foot, radiusKm); }
  return o;
}
