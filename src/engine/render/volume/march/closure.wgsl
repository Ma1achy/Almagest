// source: Meador & Weaver (1980), J. Atmos. Sci. 37, 630; Stamnes et al. (1988), Appl. Opt. 27, 2502 (DISORT conservative Eddington limit); Rybicki & Lightman §1.4.
// source: planet-atmospheres/clouds.py fitted multi-order delta-Eddington similarity constants.
const CLOUD_FIT_Q0: f32 = 0.262;
const CLOUD_FIT_Q2: f32 = 0.159;
const CLOUD_FIT_G2: f32 = 0.481;
const CLOUD_FIT_W2: f32 = 0.996;
const CLOUD_FIT_W0: f32 = 0.674;
const CLOUD_FIT_W1: f32 = 0.064;
const CLOUD_FIT_G1: f32 = 0.970;
const CLOUD_FIT_DIFF: f32 = 1.177;
const CLOUD_CLOSURE_PI: f32 = 3.14159265;

// source: Rybicki & Lightman §1.4, homogeneous slab formal solution mean transmittance (1 - exp(-tau)) / tau.
fn cloudMeanTrans(tau: f32) -> f32 {
  if (tau < 1e-2) { return 1.0 - 0.5 * tau + tau * tau / 6.0; }
  return (1.0 - exp(-min(tau, 87.0))) / tau;
}

fn cloudMeanTrans4(tau: vec4f) -> vec4f {
  return vec4f(cloudMeanTrans(tau.x), cloudMeanTrans(tau.y), cloudMeanTrans(tau.z), cloudMeanTrans(tau.w));
}

// source: Joseph, Wiscombe & Weinman (1976), J. Atmos. Sci. 33, 2452; conservative Eddington two-stream direct-beam diffusion.
fn cloudEddington(depth: f32, totalDepth: f32, cosine: f32) -> f32 {
  let m = max(cosine, 0.04);
  let e = exp(-min(totalDepth / m, 80.0));
  let b = -m * (m * (1.0 - e) + (2.0 / 3.0) * (1.0 + e)) / (totalDepth + 4.0 / 3.0);
  let a = m * m + (2.0 / 3.0) * (b + m);
  return max(a + b * depth - m * m * exp(-min(depth / m, 80.0)), 0.0);
}

// source: Meador & Weaver (1980) / Stamnes et al. (1988) DISORT conservative Eddington limit; directional ground-reflected solar radiance I_bounce(t, mv) / F_sun (mv = dot(up, ray)).
fn cloudGroundBounce(depth: f32, totalDepth: f32, cosine: f32, groundAlbedo: f32, viewCos: f32) -> f32 {
  return cloudGroundBounce4(depth, totalDepth, cosine, vec4f(groundAlbedo), viewCos).x;
}

fn cloudGroundBounce3(depth: f32, totalDepth: f32, cosine: f32, groundAlbedo: vec3f, viewCos: f32) -> vec3f {
  return cloudGroundBounce4(depth, totalDepth, cosine, vec4f(groundAlbedo, 0.0), viewCos).xyz;
}

fn cloudGroundBounce4(depth: f32, totalDepth: f32, cosine: f32, groundAlbedo: vec4f, viewCos: f32) -> vec4f {
  let a = clamp(groundAlbedo, vec4f(0.0), vec4f(0.999));
  if (cosine <= 0.0) { return vec4f(0.0); }
  let m = max(cosine, 0.04);
  let e = exp(-min(totalDepth / m, 80.0));
  let transmittedFlux = m * (m * (1.0 - e) + (2.0 / 3.0) * (1.0 + e));
  let upward = (a / CLOUD_CLOSURE_PI) * transmittedFlux / ((vec4f(1.0) - a) * totalDepth + vec4f(4.0 / 3.0));
  let mu = clamp(viewCos, -1.0, 1.0);
  return upward * (max(depth + (2.0 / 3.0) * (1.0 - mu), 0.0) / (totalDepth + 4.0 / 3.0));
}

// source: Meador & Weaver (1980) / Stamnes et al. (1988) DISORT conservative Eddington limit; directional diffuse sky radiance I_sky(t, mv) / I_down (mv = dot(up, ray)).
fn cloudSkyDiffuse(depth: f32, totalDepth: f32, groundAlbedo: f32, viewCos: f32) -> f32 {
  return cloudSkyDiffuse4(depth, totalDepth, vec4f(groundAlbedo), viewCos).x;
}

fn cloudSkyDiffuse3(depth: f32, totalDepth: f32, groundAlbedo: vec3f, viewCos: f32) -> vec3f {
  return cloudSkyDiffuse4(depth, totalDepth, vec4f(groundAlbedo, 0.0), viewCos).xyz;
}

fn cloudSkyDiffuse4(depth: f32, totalDepth: f32, groundAlbedo: vec4f, viewCos: f32) -> vec4f {
  let a = clamp(groundAlbedo, vec4f(0.0), vec4f(0.999));
  let oneMinusA = vec4f(1.0) - a;
  let remain = max(totalDepth - depth, 0.0);
  let mu = clamp(viewCos, -1.0, 1.0);
  return max(oneMinusA * (remain + (2.0 / 3.0) * mu) + (2.0 / 3.0) * (vec4f(1.0) + a), vec4f(0.0)) / (oneMinusA * totalDepth + vec4f(4.0 / 3.0));
}

// source: two-hemisphere Eddington upward-source solution for sub-cloud upwelling airlight shaded by cloud diffuse transmittance.
fn cloudSubAirDiffuse(depth: f32, totalDepth: f32, viewCos: f32) -> f32 {
  let denom = totalDepth + 4.0 / 3.0;
  let mu = clamp(viewCos, -1.0, 1.0);
  return (4.0 / 3.0) * max(depth + (2.0 / 3.0) * (1.0 - mu), 0.0) / (denom * denom);
}

// source: two-hemisphere decomposition from solved SH moments J = 0.5*(I_down + I_up), H = 0.25*(I_down - I_up).
fn cloudSkyUpAir4(skyJ: vec4f, skyH: vec4f, groundSun: vec4f, cosine: f32, groundAlbedo: vec4f) -> vec4f {
  let a = clamp(groundAlbedo, vec4f(0.0), vec4f(0.999));
  let iDown = cloudSkyDownFromJH4(skyJ, skyH);
  let iUp = max(skyJ - 2.0 * skyH, vec4f(0.0));
  let bounce = a * groundSun * (max(cosine, 0.0) / CLOUD_CLOSURE_PI);
  return max(iUp - a * iDown - bounce, vec4f(0.0));
}

fn cloudSkyDownFromJH4(skyJ: vec4f, skyH: vec4f) -> vec4f {
  return max(skyJ + 2.0 * skyH, vec4f(0.0));
}

// source: van de Hulst (1980) similarity-scaled absorption factor across multiple scattering.
fn cloudSimilarityLoss(albedo: vec3f, scaledDepth: f32) -> vec3f {
  return cloudSimilarityLoss4(vec4f(albedo, 0.0), scaledDepth).xyz;
}

fn cloudSimilarityLoss4(albedo: vec4f, scaledDepth: f32) -> vec4f {
  let k = sqrt(max(vec4f(0.0), 3.0 * (vec4f(1.0) - albedo) * (vec4f(1.0) - albedo * 0.8)));
  let s = sqrt(max(vec4f(0.0), (vec4f(1.0) - albedo) / max(vec4f(1.0) - 0.8 * albedo, vec4f(1e-5))));
  let atten = exp(-min(k * min(scaledDepth * 6.0, 40.0) + 2.6 * s, vec4f(80.0)));
  return select(atten, vec4f(1.0), albedo >= vec4f(0.99995));
}
