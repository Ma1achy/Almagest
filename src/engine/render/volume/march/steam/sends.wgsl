// #import ../../../shaders/phase.wgsl
// #import ../closure.wgsl

struct CloudLight {
  radiance: vec4f,
  gone: vec3f,
  shadowSteps: u32,
}

// source: land-kinds render.ts vapour, how steam near its ground sends sunlight on: 65 parts forward, 35 all round, light from its own neighbours, and a floor for the ground under it
fn steamPhase(cosine: f32) -> f32 { return 0.65 * phase_hg(cosine, 0.75) + 0.35 * phase_hg(cosine, -0.05); }
// source: OURS, closure.wgsl cloudEddington along the way to the star is the light that has gone from drop to drop in a slab it falls on squarely; on a ball of steam it falls at 2/3 in the mean, taken as 0.62 here, so that no ball sends out more than falls on it; steam-light.test.ts adds it up
fn steamSends(cosine: f32, depthToStar: f32, beyond: f32, albedo: vec4f) -> vec4f {
  let whole = (depthToStar + beyond) * CLOUD_FIT_Q2;
  let again = 0.75 * 0.62 / CLOUD_CLOSURE_PI * cloudEddington(depthToStar * CLOUD_FIT_Q2, whole, 1.0);
  let once = steamPhase(cosine) * (exp(-depthToStar) + 0.25 * exp(-0.5 * depthToStar)) + 0.03 * exp(-min(whole, 80.0));
  return albedo * once + cloudSimilarityLoss4(albedo, depthToStar * CLOUD_FIT_Q2) * again;
}
