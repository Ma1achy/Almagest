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

// source: OURS, raising light against its surroundings is a step of the darkroom for clouds of faint light. In a picture by day it lays a bright rim round a dark body, which neither an eye nor a lens does,
// so it goes as white goes from one to a hundred cd/m2, here in nanomaggies by light-reading.wgsl CD_PER_NMGY. ESTIMATE: galaxies and nebulae lie under that, and all that a sun lights lies over it
fn look_darkroom(white: f32) -> f32 { return 1.-smoothstep(13.2,19.8,clamp(log2(max(white,1.)),13.2,19.8)); }

fn look_band(fine: f32, coarse: f32, look: LookUniform) -> f32 {
  let d = fine-coarse;
  let e = d/look.local.y;
  return d/(1.+e*e);
}
