// Where something seen now was in the picture before (reconstruct/motion.ts).
// All in view axes: x right, y down, z back. Only the change from picture to
// picture is stored, not two cameras: through a long lens the rounding of a
// rotation in f32 is a tenth of a pixel, and a history would drift by it.
struct RcMotion {
  // Rows of (turn - 1); w: how far the point depths count from has moved.
  d0: vec4f, d1: vec4f, d2: vec4f,
  now: vec4f,   // centre and focal length in pixels; the eye's distance from the point depths count from
  past: vec4f,
  ball: array<RcBall, 8>,
}
// A sphere of a star system, km from the eye: what lies on it moves and turns with it.
struct RcBall { centre: vec4f, d0: vec4f, d1: vec4f, d2: vec4f } // centre now, radius; rows of (turn - 1) and shift about the eye
const RC_BALLS: u32 = 8u;
const RC_AWAY = vec2f(-1e6);

fn rc_slope(m: RcMotion, p: vec2f) -> vec2f { return (p - m.now.xy) / m.now.z; }
// Past pixel of what stood `deep` along the axis and moved sideways by `off`, now `z` along it.
fn rc_pixel(m: RcMotion, p: vec2f, deep: f32, off: vec2f, z: f32) -> vec2f {
  if (z <= 0.0) { return RC_AWAY; }
  return m.past.xy + (p - m.now.xy) * (m.past.z / m.now.z * (deep / z)) + m.past.z * (off / z);
}
// Of what the ray through pixel p (centres at .5) meets at axial depth t. z: its depth then.
fn rc_at_depth(m: RcMotion, p: vec2f, t: f32) -> vec3f {
  let deep = t + m.now.w;
  let v = vec4f(rc_slope(m, p) * deep, -t, 1.0);
  let was = t - dot(m.d2, v);
  return vec3f(rc_pixel(m, p, deep, vec2f(dot(m.d0, v), dot(m.d1, v)), was + m.past.w), was);
}
fn rc_at(m: RcMotion, p: vec2f, t: f32) -> vec2f { return rc_at_depth(m, p, t).xy; }
// Of what is so far away that only turns move it.
fn rc_far(m: RcMotion, p: vec2f) -> vec2f {
  let q = vec3f(rc_slope(m, p), -1.0);
  return rc_pixel(m, p, 1.0, vec2f(dot(m.d0.xyz, q), dot(m.d1.xyz, q)), 1.0 - dot(m.d2.xyz, q));
}
// Of a point on a sphere, `km` along the ray: the sphere whose surface lies nearest to it.
fn rc_body(m: RcMotion, balls: u32, p: vec2f, km: f32) -> vec2f {
  let q = vec3f(rc_slope(m, p), -1.0);
  let deep = km / length(q);
  let x = q * deep;
  var best = 1e30;
  var k = 0u;
  for (var i = 0u; i < min(balls, RC_BALLS); i++) {
    let off = abs(length(x - m.ball[i].centre.xyz) - m.ball[i].centre.w);
    if (off < best) { best = off; k = i; }
  }
  if (best > 1e29) { return RC_AWAY; }
  let b = m.ball[k];
  let v = vec4f(x, 1.0);
  return rc_pixel(m, p, deep, vec2f(dot(b.d0, v), dot(b.d1, v)), deep - dot(b.d2, v));
}
