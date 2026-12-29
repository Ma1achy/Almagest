// Parameters of a developed look (src/graph/looks.ts). `on` is zero for
// every other camera, whose display never reads the rest.
struct LookUniform {
  m0: vec4f, // cone bands to display primaries, w = 1 + share of the chroma limit lost at white (0 = off)
  m1: vec4f, // w = peak white over SDR white
  m2: vec4f, // w = glare fraction
  tone: vec4f, // contrast, shoulder, chroma, chroma limit
  local: vec4f, // detail, edge, highlight whitening, weight of the finest scale
  w0: vec4f, // display colours to those for the white asked for, w = 0 none, 1 whole, 2 by the share of starlight the meter reads
  w1: vec4f,
  w2: vec4f,
}

fn look_luma(c: vec3f, look: LookUniform) -> f32 {
  return dot(vec3f(.212639,.715169,.072192),vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c)));
}

// Log light that local contrast compares, capped at the metered white: a star
// far above it would otherwise darken a ring of the sky around itself.
fn look_log(c: vec3f, black: f32, look: LookUniform) -> f32 {
  return log(clamp(look_luma(c,look),0.,1.)+.5*black+3e-4);
}

// Log ratio of a pixel to its surroundings. Past `edge` the response falls
// again, so the rim of a star or a bulge gets no boost and grows no halo.
fn look_band(fine: f32, coarse: f32, look: LookUniform) -> f32 {
  let d = fine-coarse;
  let e = d/look.local.y;
  return d/(1.+e*e);
}
