// #import ../../light/sky/hash.wgsl
// source: O'Neill 2014 PCG-RXS-M-XS-32 and cloud/star-life petrova-sparks.wgsl.
struct SparkView {
  right: vec4f,
  up: vec4f,
  ahead: vec4f,
  flow: vec4f,
  eye: vec4f,
  look: vec4f,
  count: vec4f,
  boxes: array<vec4f, 8>,
}

const SPARK_TAU = 6.2831853;

fn sp_hash(a: u32) -> u32 {
  let s = a * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
