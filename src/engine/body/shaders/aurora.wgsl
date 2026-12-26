// Light of an aurora along a ray, from a map of where electrons land and tables of what the air makes of them: cloud/planet-aurora, render.py `_march`. Lengths in km. All of it lies in one buffer:
// words 0 to 2 the eye from the ball's centre on the map's axes, 3 the ball's radius; 4 to 6, 8 to 10, 12 to 14 the map's axes x (east), y (poleward) and z (up over its middle) on the view's; 7 how far
// the light leans equatorward with height, 11 the ball's row, 15 seconds; 16 one unit of the tables; 17 where the unsharp map begins, 18 where the tables do; 19 the eye is over the light; 20 where the light on cloud below begins (0: none), 21 the widest cloud; 22 1 where
// the map is of a whole ball; then from
// 24 on for the unsharp, the fine and the coarse map eight each: points across and up, first point x and y, km a point, where its points begin, where its distances do.
// They lie in the air's store, behind the words of the cloud over an old place; the view's head says where (engine/body/air-buffer.ts).
fn aurora_w(i: u32) -> u32 { return air.store[view.aurora - 1u + i]; }

const AURORA_LOW = 78.0;
const AURORA_HIGH = 620.0;
const AURORA_ROWS = 256u;      // heights of the tables, even in log(h - 60)
const AURORA_BEAMS = 25u;      // energies, four a doubling from half a keV

fn aurora_f(i: u32) -> f32 { return bitcast<f32>(aurora_w(i)); }
fn aurora_v(i: u32) -> vec3f { return vec3f(aurora_f(i), aurora_f(i + 1u), aurora_f(i + 2u)); }
fn aurora_nines(w: u32) -> vec3f { return vec3f(f32(w & 511u), f32((w >> 9u) & 511u), f32((w >> 18u) & 511u)) * exp2(f32(w >> 27u) - 24.0); }
fn aurora_hash(i: i32, j: i32, s: u32) -> f32 {
  var n = bitcast<u32>(i) * 374761393u + bitcast<u32>(j) * 668265263u + s * 1274126177u;
  n = (n ^ (n >> 13u)) * 1274126177u; n = (n ^ (n >> 16u)) * 2246822519u;
  return f32((n ^ (n >> 15u)) & 0xffffffu) / 16777216.0;
}
// Gradient noise, about -1 to 1, on a turned grid (foot.py, gn).
fn aurora_noise(x0: f32, y0: f32, s: u32) -> f32 {
  let x = 0.8 * x0 - 0.6 * y0; let y = 0.6 * x0 + 0.8 * y0; let i = i32(floor(x)); let j = i32(floor(y)); let f = x - floor(x); let g = y - floor(y);
  var o = 0.0;
  for (var q = 0; q < 4; q++) {
    let a = q & 1; let b = q >> 1u;
    let th = 6.2831853 * aurora_hash(i + a, j + b, s); let u = f - f32(a); let v = g - f32(b);
    let k = max(0.0, 1.0 - u * u) * max(0.0, 1.0 - v * v); o += k * k * (cos(th) * u + sin(th) * v);
  }
  return 1.9 * o;
}
// The row of a height and how far it is to the next.
fn aurora_row(h: f32) -> f32 { let a = log(AURORA_LOW - 60.0); return clamp((log(h - 60.0) - a) * f32(AURORA_ROWS - 1u) / (log(AURORA_HIGH - 60.0) - a), 0.0, f32(AURORA_ROWS - 1u) - 0.001); }
// Light a km from table `t`: the beams, then rays, diffuse, the red line's shape, the air's own light.
fn aurora_light(t: u32, row: f32) -> vec3f { let i = aurora_w(18) + t * AURORA_ROWS + u32(row); return mix(aurora_nines(aurora_w(i)), aurora_nines(aurora_w(i + 1u)), fract(row)); }
struct AuroraAt { x: f32, y: f32, h: f32, up: f32 }
// Where on the map a field line through this place ends.
fn aurora_at(p: vec3f, w: vec3f) -> AuroraAt {
  let R = aurora_f(3u); let r = length(p); let h = r - R;
  return AuroraAt(R * atan2(p.x, p.z), R * atan2(p.y, length(p.xz)) + (h - 110.0) * aurora_f(7u), h, dot(p, w) / r);
}
// The unsharp light: diffuse, red, and what the air always sends.
fn aurora_soft(eye: vec3f, w: vec3f, from_: f32, to: f32, dips: bool) -> vec3f {
  let R = aurora_f(3u); let t = aurora_f(15u); let beg = aurora_w(17); let nx = aurora_w(24); let ny = aurora_w(25); let first = vec2f(aurora_f(26u), aurora_f(27u)); let dx = aurora_f(28u);
  var s = from_; var sum = vec3f(0.0); let b = dot(eye, w);
  for (var n = 0u; n < 2400u && s < to; n++) {
    let p = eye + s * w; let r = length(p); let h = r - R; var st = select(2.2, 6.0, h > 150.0);
    if (h < AURORA_LOW) {
      // Below the light: on to its floor.
      let up = dot(p, w);
      if (b + s < 0.0 && !dips) { st = max(st, 0.7 * (AURORA_LOW - h)); }
      else { st = 3.0; if (up > 0.0 || !dips) { st = max(0.5, min(1e4, (AURORA_LOW - h) / max(abs(up) / r, 0.02) * 0.8)); } }
      s += st; continue;
    }
    let m = aurora_at(eye + (s + 0.5 * st) * w, w);
    if (m.h > AURORA_LOW && m.h < AURORA_HIGH) {
      let row = aurora_row(m.h); var much = 1.0;
      if (m.h < 130.0) { much = 1.0 + 0.16 * aurora_noise(m.x / 34.0 + 0.25 * aurora_noise(m.x / 160.0, m.y / 160.0, 7u), m.y / 210.0 + t / 900.0, 8u) + 0.09 * aurora_noise(m.x / 90.0 - t / 1500.0, m.y / 12.0, 9u); }
      sum += st * much * aurora_light(AURORA_BEAMS + 3u, row);
      let f = (vec2f(m.x, m.y) - first) / dx;
      if (all(f >= vec2f(0.0)) && f.x < f32(nx) - 1.0 && f.y < f32(ny) - 1.0) {
        let i = beg + u32(f.y) * nx + u32(f.x); let g = fract(f);
        let v = mix(mix(unpack2x16float(aurora_w(i)), unpack2x16float(aurora_w(i + 1u)), g.x), mix(unpack2x16float(aurora_w(i + nx)), unpack2x16float(aurora_w(i + nx + 1u)), g.x), g.y);
        sum += st * (v.x * aurora_light(AURORA_BEAMS + 1u, row) + v.y * aurora_light(AURORA_BEAMS + 2u, row));
      }
    }
    s += st;
  }
  return sum;
}
// Arcs and rays, skipping what is empty. pixel: its angle.
fn aurora_sharp(eye: vec3f, w: vec3f, from_: f32, to: f32, pixel: f32) -> vec3f {
  let lean = aurora_f(7u); var s = from_; var sum = vec3f(0.0);
  for (var n = 0u; n < 2400u && s < to; n++) {
    var m = aurora_at(eye + s * w, w);
    if (m.h < AURORA_LOW || m.h > AURORA_HIGH - 5.0) { s += select(2.0, max(0.3, 0.8 * (AURORA_LOW - m.h) / max(abs(m.up), 0.02)), m.h < AURORA_LOW && m.up > 0.0); continue; }
    let across = max(sqrt(max(1.0 - m.up * m.up, 0.0)) + abs(m.up) * lean, 0.02); var st = 8.0;
    for (var l = 32u; l < 48u; l += 8u) {
      let nx = aurora_w(l); let ny = aurora_w(l + 1u); let first = vec2f(aurora_f(l + 2u), aurora_f(l + 3u)); let dx = aurora_f(l + 4u); let last = vec2f(f32(nx), f32(ny)) - 2.0; var f = (vec2f(m.x, m.y) - first) / dx;
      if (any(f < vec2f(1.0)) || any(f >= last)) { continue; }
      let far = aurora_f(aurora_w(l + 6u) + min(u32(f.y) >> 3u, (ny >> 3u) - 1u) * (nx >> 3u) + min(u32(f.x) >> 3u, (nx >> 3u) - 1u));
      if (far > 8.0 * dx) { st = max((far - 8.0 * dx) / across, 0.5 * dx); break; }
      st = min(max(max(dx, s * pixel) * 0.55 / across, 0.25 * dx), select(6.0, 2.2, m.h < 135.0));
      // The light is read at the middle of the step.
      m = aurora_at(eye + (s + 0.5 * st) * w, w); let high = clamp(m.h, AURORA_LOW, AURORA_HIGH - 5.0);
      let y = (m.y - (m.h - high) * lean); f = clamp((vec2f(m.x, y) - first) / dx, vec2f(0.0), last - 0.001);
      let i = aurora_w(l + 5u) + u32(f.y) * nx + u32(f.x); let g = fract(f);
      let v = mix(mix(aurora_nines(aurora_w(i)), aurora_nines(aurora_w(i + 1u)), g.x), mix(aurora_nines(aurora_w(i + nx)), aurora_nines(aurora_w(i + nx + 1u)), g.x), g.y);
      if (v.x + v.z > 1e-3) {
        let row = aurora_row(high); let e = clamp(v.y / max(v.x, 1e-6) * 4.0, 0.0, 23.99);
        sum += st * (v.x * mix(aurora_light(u32(e), row), aurora_light(u32(e) + 1u, row), fract(e)) + v.z * aurora_light(AURORA_BEAMS, row));
      }
      break;
    }
    s += st;
  }
  return sum;
}
// Dark sea and snow under broken cloud, a share of light sent back, before the old program had weather (scenes.py, clouds). px: km a pixel covers.
fn aurora_cloud(p: vec2f, px: f32) -> f32 {
  let q = p + 60.0 * vec2f(aurora_noise(p.x / 210.0, p.y / 210.0, 61u), aurora_noise(p.x / 210.0, p.y / 210.0, 62u)); var v = 0.0; var a = 1.0; var wide = aurora_f(21u);
  for (var k = 0u; k < 13u && wide >= 1.6 * px; k++) { v += a * aurora_noise(q.x / wide, q.y / wide, 63u + k); a *= 0.56; wide *= 0.47; }
  let c = clamp(0.5 + 1.1 * v, 0.0, 1.0); return 0.05 + 0.62 * c * c * (3.0 - 2.0 * c) * (0.8 + 0.4 * clamp(v, -1.0, 1.0));
}
// What the aurora lights below a high eye (scenes.py, airborne): the light on it is known every 40 km.
fn aurora_below(d: vec3f, pixel: f32) -> vec3f {
  let eye = aurora_v(0u); let w = vec3f(dot(d, aurora_v(4u)), dot(d, aurora_v(8u)), dot(d, aurora_v(12u))); let R = aurora_f(3u); let b = dot(eye, w); let high = length(eye); let q = b * b - (high - R) * (high + R);
  if (aurora_w(20) == 0u || b >= 0.0 || q <= 0.0) { return vec3f(0.0); }
  let s = -b - sqrt(q); let n = normalize(eye + s * w);
  if (aurora_w(22) == 1u) {
    // Of a whole ball: light spread some 250 km, on ground that sends back the share in word 21, through air if word 23 says so.
    let x = fract(atan2(n.y, n.x) / 6.2831853) * 250.0; let y = clamp((0.5 - asin(n.z) / 3.14159265) * 125.0 - 0.5, 0.0, 123.99); let i = aurora_w(20) + u32(y) * 250u; let j = u32(x) % 250u; let k = (j + 1u) % 250u;
    let light = aurora_f(16u) * mix(mix(aurora_nines(aurora_w(i + j)), aurora_nines(aurora_w(i + k)), fract(x)), mix(aurora_nines(aurora_w(i + 250u + j)), aurora_nines(aurora_w(i + 250u + k)), fract(x)), fract(y));
    let left = exp(-aurora_f(23u) / max(abs(dot(w, n)), 0.02)); return light * (aurora_f(21u) * left + 0.45 * (1.0 - left));
  }
   let at = R * vec2f(atan2(n.x, n.z), asin(n.y)); let f = clamp((at + vec2f(1600.0, 1500.0)) / 40.0, vec2f(0.0), vec2f(79.99, 74.99)); let i = aurora_w(20) + u32(f.y) * 81u + u32(f.x); let g = fract(f);
  let light = aurora_f(16u) * mix(mix(aurora_nines(aurora_w(i)), aurora_nines(aurora_w(i + 1u)), g.x), mix(aurora_nines(aurora_w(i + 81u)), aurora_nines(aurora_w(i + 82u)), g.x), g.y); let c = aurora_cloud(at, s * pixel);
  if (aurora_w(19) == 0u) { return light * c * exp(-s / 210.0); }
  let air_ = exp(-0.14 / max(abs(dot(w, n)), 0.03)); return light * (c * air_ + (1.0 - air_) * 0.5);
}
// A thin shining layer over a whole ball (globe.py, `_shell`): words 24 to 29 as of a map, but 26 and 27 its lowest and highest height, km; 48 the dipole's way, 52 its middle, in radii, 51 the height at which the map lies. 120 heights, 25 energies, then the air's own light.
fn aurora_glow(beam: u32, step_: f32) -> vec3f { let o = aurora_w(18) + beam * 120u + u32(step_); return mix(aurora_nines(aurora_w(o)), aurora_nines(aurora_w(o + 1u)), fract(step_)); }
fn aurora_foot(x: u32, y: u32) -> vec2f { return unpack2x16float(aurora_w(aurora_w(29) + y * aurora_w(24) + x)); }
fn aurora_shell(d: vec3f) -> vec3f {
  let R = aurora_f(3u); let eye = aurora_v(0u) / R; let w = vec3f(dot(d, aurora_v(4u)), dot(d, aurora_v(8u)), dot(d, aurora_v(12u))); let z0 = aurora_f(26u); let z1 = aurora_f(27u); let h0 = z0 / R; let h1 = z1 / R; let ax = aurora_v(48u); let off = aurora_v(52u); let at = aurora_f(51u) / R; let wide = aurora_w(24); let tall = aurora_w(25);
  // From where the ray passes the middle nearest: far eyes lose nothing.
  let b = dot(eye, w); let near = eye - b * w; let miss = dot(near, near); let within = (1.0 + h1) * (1.0 + h1) - miss; if (within <= 0.0) { return vec3f(0.0); }
  let half = sqrt(within); let inner = (1.0 + h0) * (1.0 + h0) - miss; let solid = miss < 1.0 && b < 0.0; var sum = vec3f(0.0); let cut = sqrt(max(inner, 0.0));
  for (var part = 0u; part < 2u; part++) {
    if (part == 1u && (inner <= 0.0 || solid)) { break; }
    var from_ = max(-half, b); var to = half;
    if (part == 0u && inner > 0.0) { to = min(-cut, half); }
    if (part == 1u) { from_ = max(cut, b); }
    if (to <= from_) { continue; }
    let n = floor(clamp((to - from_) / (h1 - h0) * 22.0, 14.0, 90.0)); let ds = (to - from_) / n;
    for (var k = 0.0; k < n; k += 1.0) {
      var p = near + (from_ + (k + 0.5) * ds) * w; let r = length(p); let h = r - 1.0; let u = p - off; let one = 1.0 / dot(u, u);
      let field = 3.0 * dot(u, ax) * one * u - ax; let up = dot(field, p) / r;
      // Down the dipole's line to the map.
      if (abs(up) > 0.25) { p -= (h - at) / up * field; }
      let fx = fract(atan2(p.y, p.x) * 0.15915494) * f32(wide) - 0.5; let fy = clamp((0.5 - asin(clamp(p.z / length(p), -1.0, 1.0)) / 3.14159265) * f32(tall) - 0.5, 0.0, f32(tall) - 1.001);
      let x0 = u32(i32(floor(fx)) + i32(wide)) % wide; let x1 = (x0 + 1u) % wide; let y0 = u32(fy); let f = vec2f(fx - floor(fx), fract(fy));
      let v = mix(mix(aurora_foot(x0, y0), aurora_foot(x1, y0), f.x), mix(aurora_foot(x0, y0 + 1u), aurora_foot(x1, y0 + 1u), f.x), f.y);
      let row = clamp((h * R - z0) / (z1 - z0) * 119.0, 0.0, 118.999); let e = clamp((v.y + 1.0) * 4.0, 0.0, 23.99);
      sum += ds * R * (v.x * mix(aurora_glow(u32(e), row), aurora_glow(u32(e) + 1u, row), fract(e)) + aurora_glow(25u, row));
    }
  }
  return sum;
}
// d: the look on the view's axes.
fn aurora_on(d: vec3f, pixel: f32) -> vec3f {
  if (aurora_w(22) == 1u) { return aurora_f(16u) * aurora_shell(d); }
  let eye = aurora_v(0u); let w = vec3f(dot(d, aurora_v(4u)), dot(d, aurora_v(8u)), dot(d, aurora_v(12u))); let R = aurora_f(3u); let b = dot(eye, w); let c = dot(eye, eye); let top = R + AURORA_HIGH;
  // Shares of the squares by their roots: the eye stands a man's height over a radius of thousands of km.
  let high = length(eye); let past = b * b - (high - top) * (high + top); if (past <= 0.0) { return vec3f(0.0); }
  let from_ = max(0.0, -b - sqrt(past)); var to = -b + sqrt(past); let ground = b * b - (high - R) * (high + R);
  if (ground > 0.0 && -b - sqrt(ground) > 0.0) { to = min(to, -b - sqrt(ground)); }
  if (to <= from_) { return vec3f(0.0); }
  let low = R + AURORA_LOW; let dips = b * b - (high - low) * (high + low) >= 0.0;
  return aurora_f(16u) * (aurora_soft(eye, w, from_, to, dips) + aurora_sharp(eye, w, from_, to, pixel));
}
