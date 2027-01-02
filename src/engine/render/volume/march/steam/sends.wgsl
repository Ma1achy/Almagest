// #import ../../../shaders/phase.wgsl
// #import ../closure.wgsl

struct CloudLight {
  radiance: vec4f,
  gone: vec3f,
  shadowSteps: u32,
}

// source: land-kinds render.ts vapour, how steam near its ground sends sunlight on: 65 parts forward, 35 all round, and light from its own neighbours; the light of the ground comes by steamFromAround
// source: OURS, a face of steam sees the sky by half and by how far it looks up, and the ground for the rest; it looks toward the eye and toward the star the more, the less steam lies that way. Under an even light all round white steam sends just that
fn steamFromAround(depthToEye: f32, depthToStar: f32, eyeUp: f32, starUp: f32, sky: vec4f, ground: vec4f) -> vec4f {
  let toEye = 1.0 / (depthToEye + 1.0);
  let toStar = 1.0 / (depthToStar + 1.0);
  return mix(ground, sky, 0.5 + 0.5 * (toEye * eyeUp + toStar * starUp) / (toEye + toStar));
}
fn steamPhase(cosine: f32) -> f32 { return 0.65 * phase_hg(cosine, 0.75) + 0.35 * phase_hg(cosine, -0.05); }
// source: OURS, the light gone from drop to drop over a ball of steam, fitted to photons followed one by one through balls 8 to 600 deep, seen from five sides, 1 January 2027: a face takes the star by its slant, and that is the depth toward the eye over the depth toward the star, as on a flat face seen squarely. closure.wgsl cloudEddington with that slant is what goes back from the lit face, and with a slant of one what comes through from behind; steam-light.test.ts adds up both and holds the shade
fn steamAgain(depthToEye: f32, depthToStar: f32, beyond: f32) -> f32 {
  let whole = (depthToStar + beyond) * CLOUD_FIT_Q2;
  let faced = min((depthToEye + 1.0) / (depthToStar + 1.0), 1.0);
  let back = 0.9 * whole / (whole + 0.5) * min(faced / 0.04, 1.0) * cloudEddington(depthToEye * CLOUD_FIT_Q2, whole * max(faced, 0.5), faced);
  let through = 0.3 * depthToStar / max(depthToStar + beyond, 1e-9) * (1.0 - faced) * cloudEddington(depthToStar * CLOUD_FIT_Q2, whole, 1.0);
  return 0.75 / CLOUD_CLOSURE_PI * (back + through);
}
fn steamSends(cosine: f32, depthToEye: f32, depthToStar: f32, beyond: f32, albedo: vec4f) -> vec4f {
  let once = steamPhase(cosine) * (exp(-depthToStar) + 0.25 * exp(-0.5 * depthToStar));
  return albedo * once + cloudSimilarityLoss4(albedo, depthToStar * CLOUD_FIT_Q2) * steamAgain(depthToEye, depthToStar, beyond);
}
