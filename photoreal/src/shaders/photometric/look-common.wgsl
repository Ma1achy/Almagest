// Parameters of a developed look (src/graph/looks.ts). `on` is zero for
// every other camera, whose display never reads the rest.
struct LookUniform {
  m0: vec4f, // cone bands to display primaries, w = 1 + share of the chroma limit lost at white (0 = off)
  m1: vec4f, // w = peak white over SDR white
  m2: vec4f, // w = glare fraction
  tone: vec4f, // contrast, shoulder, chroma, chroma limit
  local: vec4f, // detail, edge, highlight whitening, weight of the finest scale
}

fn look_luma(c: vec3f, look: LookUniform) -> f32 {
  return dot(vec3f(.212639,.715169,.072192),vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c)));
}

// Log ratio of a pixel to its surroundings. Past `edge` the response falls
// again, so the rim of a star or a bulge gets no boost and grows no halo.
fn look_band(fine: vec3f, coarse: vec3f, black: f32, look: LookUniform) -> f32 {
  let floor_ = .5*black+3e-4;
  let d = log((max(look_luma(fine,look),0.)+floor_)/(max(look_luma(coarse,look),0.)+floor_));
  let e = d/look.local.y;
  return d/(1.+e*e);
}
