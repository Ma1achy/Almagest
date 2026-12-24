// Things so far that they are points: the light each sends to the eye, once a picture. It is lit by item_light, as its mesh is, at places spread over
// the side seen of its ellipsoid: so its phase, its dark side, eclipses, air and heat are the mesh's own. Follows on what item-light.wgsl names, and on it.
// The rows of the points stand in for the pool: a head, then POINT's own words (points.ts).
@group(0) @binding(5) var<storage, read_write> pool: array<u32>;
const PLACES = 96u;
// The mirror part is as wide as the places lie apart: a narrower one would fall between them.
const LEAST_SPREAD = 0.6;

fn point_put(at: u32, v: vec3f) { pool[at] = bitcast<u32>(v.x); pool[at + 1u] = bitcast<u32>(v.y); pool[at + 2u] = bitcast<u32>(v.z); }

@compute @workgroup_size(1) fn points_lit(@builtin(global_invocation_id) id: vec3u) {
  if ((id.x + 1u) * POINT_WORDS > arrayLength(&pool)) { return; }
  let row = id.x * POINT_WORDS;
  let it = head_read(row);
  let form = point_read(row);
  let far = length(it.at);
  let d = it.at / far;
  let to_eye = -vec3f(dot(d, it.x), dot(d, it.y), dot(d, it.z));
  // On the ball that the ellipsoid is when each axis is drawn to 1, the outline seen is a disc across `up`, and even on it.
  let toward = to_eye / form.half_m;
  let up = normalize(toward);
  let side = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(up.z) < 0.9), up));
  let fore = cross(up, side);
  var sum = vec3f(0.0);
  for (var i = 0u; i < PLACES; i++) {
    // Closer together towards the edge, each with its share of the outline: seen against the light all of it comes from there.
    let step = (f32(i) + 0.5) / f32(PLACES);
    let high = step * sqrt(step);
    let turn = 2.39996323 * f32(i);
    let s = sqrt(1.0 - high * high) * (cos(turn) * side + sin(turn) * fore) + high * up;
    let n = normalize(s / form.half_m);
    var m = mat_at(form.mat, s * form.half_m, n, 2.0 * form.reach, Cause(0.0, 0.5, dot(n, it.up), 0.0));
    m.lamp = form.lamp;
    m.rough = max(m.rough, LEAST_SPREAD);
    // Asked for from outside all that it draws: its own mesh in the sun view is no shade on it.
    let off = n * form.reach;
    let p = it.at + it.x * off.x + it.y * off.y + it.z * off.z;
    sum += 3.0 * step * step * item_light(it, m, p / 1000.0, it.rise_km + dot(off, it.up) / 1000.0, d);
  }
  let light = sum / f32(PLACES);
  // Outline of the ellipsoid, m2, as an angle.
  let omega = 3.14159265 * form.half_m.x * form.half_m.y * form.half_m.z * length(toward) * form.filled / (far * far);
  var hazed = light;
  if (air.top > 0.0) {
    let b = balls[air.body];
    let haze = air_on(b, -b.dir * b.dist, d, 0.0, far / 1000.0);
    hazed = light * haze.soft + haze.light;
  }
  point_put(row + POINT_BARE, light * omega);
  point_put(row + POINT_HAZED, hazed * omega);
  pool[row + POINT_OMEGA] = bitcast<u32>(omega);
}
