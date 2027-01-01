// #import ../picture/grain/ray-start.wgsl
struct Ball { at: vec4f, own: vec4f, toward: array<vec4f, 2>, sent: array<vec4f, 2>, numbers: vec4u }
struct Balls { width: u32, height: u32, focalPx: f32, round: u32, count: vec4u, list: array<Ball, 8> }

@group(0) @binding(0) var<uniform> balls: Balls;
@group(0) @binding(2) var<storage, read_write> hits: array<PictureHit>;
// #place hits

fn ball_away(ball: Ball, way: vec3f) -> f32 {
  let along = dot(ball.at.xyz, way);
  let aside = cross(ball.at.xyz, way) / ball.at.w;
  let half = 1.0 - dot(aside, aside);
  if (half < 0.0) { return -1.0; }
  return along - ball.at.w * sqrt(half);
}

fn ball_hit(ball: Ball, way: vec3f, awayM: f32) -> PictureHit {
  let normal = normalize(way * awayM - ball.at.xyz);
  var light = ball.own.xyz;
  for (var k = 0u; k < 2u; k++) { light += ball.sent[k].xyz * max(dot(normal, ball.toward[k].xyz), 0.0); }
  return opaqueHit(awayM, normal, ball.numbers.x, light);
}

// source: OURS, a body whose ground comes late is the mean of the picture with its ground and the one with its even ball: each pixel shows the one or the other, and never both or neither
@compute @workgroup_size(8, 8)
fn ballsStand(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= balls.width || id.y >= balls.height) { return; }
  let pixel = id.y * balls.width + id.x;
  let way = normalize(vec3f(vec2f(id.xy) + 0.5 - 0.5 * vec2f(f32(balls.width), f32(balls.height)), balls.focalPx));
  let prior = hitAt(pixel);
  var nearM = prior.depthMotionEmitter.x;
  var owner = 8u;
  for (var k = 0u; k < balls.count.x; k++) {
    let ball = balls.list[k];
    let off = (way * nearM - ball.at.xyz) / ball.at.w;
    if (nearM > 0.0 && dot(off, off) < bitcast<f32>(ball.numbers.y)) { owner = k; }
  }
  if (owner < 8u) {
    let ball = balls.list[owner];
    if (grain_ray_start(id.x, id.y, balls.round) < ball.own.w) {
      var kept = prior;
      kept.depthMotionEmitter.w = bitcast<f32>(ball.numbers.x);
      putHit(pixel, kept);
      return;
    }
    nearM = 0.0;
  }
  var chosen = 8u;
  for (var k = 0u; k < balls.count.x; k++) {
    let awayM = ball_away(balls.list[k], way);
    if (awayM > 0.0 && (nearM <= 0.0 || awayM < nearM)) { nearM = awayM; chosen = k; }
  }
  if (chosen < 8u) { putHit(pixel, ball_hit(balls.list[chosen], way, nearM)); }
  else if (owner < 8u) { putHit(pixel, PictureHit(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0))); }
}
