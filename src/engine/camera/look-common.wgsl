struct LookUniform {
  m0: vec4f, // cone bands to display primaries, w = 1 + share of the chroma limit lost at white (0 = off; 3 = an old film)
  m1: vec4f,
  m2: vec4f,
  tone: vec4f,
  local: vec4f,
  w0: vec4f,
  w1: vec4f,
  w2: vec4f,
  mix0: vec4f, mix1: vec4f, mix2: vec4f,
  curve: vec4f,
  curve_: vec4f, // e, gain before it (0 = the power curve), 1 = its layers are the wide primaries of BT.2020, 1 = its unit is the meter's level of the lit world
  q0: vec4f, // what develops a world beside a look for galaxies: cone bands to display primaries of the film, w = 1 by the meter's share (0 = none)
  q1: vec4f,
  q2: vec4f,
  // The film curve for things lit by a sun or a lamp (src/engine/camera/graph/film-curve.ts). day: xyz a row from cone bands to display primaries with daylight white;
  // w of the three: share of the picture that is developed so (0: none), exponent, k
  day0: vec4f, day1: vec4f, day2: vec4f,
  film: vec4f,
}

fn look_even(p: vec2f, size: vec2f, area: f32, look: LookUniform) -> f32 {
  if (look.mix0.w < .5) { return 1.; }
  let x = (p-.5*size)*sqrt(area)/206264.806;
  return pow(1.+dot(x,x),1.5);
}

fn look_luma(c: vec3f, look: LookUniform) -> f32 {
  return dot(vec3f(.212639,.715169,.072192),vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c)));
}

fn look_log(c: vec3f, black: f32, look: LookUniform) -> f32 {
  return log(clamp(look_luma(c,look),0.,1.)+.5*black+3e-4);
}

fn look_band(fine: f32, coarse: f32, look: LookUniform) -> f32 {
  let d = fine-coarse;
  let e = d/look.local.y;
  return d/(1.+e*e);
}
