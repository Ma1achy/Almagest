// source: cloud/stars-close stars-close/corona.py `spicules` and sheets.py `approach`: jets of cool hydrogen seen edge-on over the horizon, in units of the disc, shown at half their brightness in the line
const FRINGE_LAYERS = 7;
const FRINGE_SHOWN = 0.5;
const FRINGE_TURN_H = 0.0833333;
fn fringe_draw(a: i32, b: i32, c: i32) -> f32 { return sn_01(sn_hash(a, b, c, u32(sun.seed) + 701u)); }
fn sun_fringe(b: Ball, d: vec3f, pixel: f32) -> vec3f {
  sun_load();
  let hue = sun_row(8u).yzw;
  let top = 38.0 * sun_row(7u).y;
  let o = -sun_own(b.dir) * (b.dist / b.radius);
  let way = sun_own(d);
  let to = dot(o, way);
  let nearest = o - way * to;
  let z = length(nearest) - 1.0;
  if (to >= 0.0 || z < 0.0 || z > 3.0 * top || top <= 0.0) { return vec3f(0.0); }
  let axis = normalize(-o);
  let side = normalize(cross(axis, select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(axis.z) > 0.99)));
  let turn = atan2(dot(nearest, cross(side, axis)), dot(nearest, side));
  let zz = z / top;
  let many = max(floor(6.2831853 / max(0.09 * top, 0.75 * pixel)), 8.0);
  var depth = 1.2 * exp(-sn_sq(zz / 0.32));
  for (var layer = 0; layer < FRINGE_LAYERS; layer++) {
    let lean = (fringe_draw(9, layer, 0) - 0.5) * 0.9 * top;
    let x = (turn + lean * zz) / 6.2831853 * many + 0.37 * f32(layer);
    let i = floor(x);
    let age = sun.t / FRINGE_TURN_H + fringe_draw(layer, 3, 0);
    let slot = floor(age);
    let u = fringe_draw(i32(i - many * floor(i / many)), 17 * layer, i32(slot));
    if (u <= 0.35) { continue; }
    let high = max((0.35 + 1.3 * u * u) * sin(3.14159265 * (age - slot)), 1e-3);
    depth += 0.5 * exp(-sn_sq((x - i - 0.5) / 0.22)) * sn_smooth(high, 0.6 * high, zz);
  }
  let ahead = -to / sqrt(max(dot(o, o) - 1.0, 1e-9));
  return b.glow * hue * (FRINGE_SHOWN * 0.12 * (1.0 - exp(-depth)) * sn_smooth(0.55, 0.95, ahead));
}
