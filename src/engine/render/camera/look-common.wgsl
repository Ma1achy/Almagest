// #import ../shaders/srgb.wgsl
struct LookUniform {
  m0: vec4f,
  m1: vec4f,
  m2: vec4f,
  tone: vec4f,
  local: vec4f,
  w0: vec4f,
  w1: vec4f,
  w2: vec4f,
  mix0: vec4f, mix1: vec4f, mix2: vec4f,
  curve: vec4f,
  curve_: vec4f, // source: ITU-R BT.2020 wide primaries
  q0: vec4f,
  q1: vec4f,
  q2: vec4f,
  // source: camera/graph/film-curve.ts, daylight white and film response
  day0: vec4f, day1: vec4f, day2: vec4f,
  film: vec4f,
}

fn look_even(p: vec2f, size: vec2f, area: f32, look: LookUniform) -> f32 {
  if (look.mix0.w < .5) { return 1.; }
  let x = (p-.5*size)*sqrt(area)/206264.806;
  return pow(1.+dot(x,x),1.5);
}

fn look_luma(c: vec3f, look: LookUniform) -> f32 {
  return rec709_luma(vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c)));
}

fn look_log(c: vec3f, black: f32, look: LookUniform) -> f32 {
  return log(clamp(look_luma(c,look),0.,1.)+.5*black+3e-4);
}

// source: He, Sun and Tang (2010), Guided image filtering: where the light round a pixel varies by more than an edge does, its mean lies on neither side of that edge, and what
// stands off it is no detail. OURS, the third power of their share, MEASURED on a drawn ship before an even ground: a rim of 25 grey levels falls to 3, a disc of clouds keeps 93 % of its detail
fn look_band(fine: f32, coarse: vec2f, look: LookUniform) -> f32 {
  let d = fine-coarse.x;
  let e = d/look.local.y;
  let v = max(coarse.y-look_apart(coarse.x),0.)/(look.local.y*look.local.y);
  return d/((1.+e*e)*(1.+v*v*v));
}

// source: OURS, the logarithms of a picture lie between -8.2 and 0.1; their squares about the middle keep more of the sixteen bits
fn look_apart(level: f32) -> f32 { return (level+4.)*(level+4.); }
