// #import ../../../shaders/phase.wgsl

struct CloudLight {
  radiance: vec4f,
  gone: vec3f,
  shadowSteps: u32,
}

// source: land-kinds render.ts vapour, how steam near its ground sends sunlight on: 65 parts forward, 35 all round, light from its own neighbours, and a floor for the ground under it
fn steamPhase(cosine: f32) -> f32 { return 0.65 * phase_hg(cosine, 0.75) + 0.35 * phase_hg(cosine, -0.05); }
fn steamSends(cosine: f32, depthToStar: f32) -> f32 {
  return steamPhase(cosine) * (exp(-depthToStar) + 0.25 * exp(-0.5 * depthToStar)) + 0.03;
}
