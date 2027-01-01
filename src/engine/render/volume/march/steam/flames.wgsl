// #import ../coupled.wgsl
// #import ../closure.wgsl
// #import ./sends.wgsl
const FLAME_LOOKS: u32 = 6u;

fn flameDepth(cfg: u32, x: vec3f, toward: vec3f, longKm: f32, foot: f32, jitter: f32) -> f32 {
  let stepKm = longKm / f32(FLAME_LOOKS);
  var depth = 0.0;
  for (var i = 0u; i < FLAME_LOOKS; i++) {
    depth += giverCloudExt(cfg, x + toward * (stepKm * (f32(i) + fract(jitter + f32(i) * 0.618))), max(foot, stepKm * 0.5), false).drops * stepKm;
  }
  return depth;
}

// source: the light of an even rod without sides, the integral of 1 / r^2 along it; Ishimaru (1978), Wave Propagation and Scattering in Random Media, ch. 9, a point of light in a medium that only scatters gives 3 (1 - g) tau times its free light at tau, down to none 2/3 of a mean way past the face
fn flameLight(cfg: u32, x: vec3f, ray: vec3f, foot: f32, jitter: f32, albedo: vec4f) -> vec4f {
  var sent = vec4f(0.0);
  for (var i = 0u; i < cl_flames(cfg); i++) {
    let start = cl_flame(cfg, i, 0u);
    let along = cl_flame(cfg, i, 1u);
    let q = x - start.xyz;
    let s = dot(q, along.xyz);
    let aside = sqrt(max(dot(q, q) - s * s, 0.0) + start.w * start.w);
    let free = cl_flame(cfg, i, 2u) * ((atan2(along.w - s, aside) + atan2(s, aside)) / (aside * along.w));
    let way = along.xyz * clamp(s, 0.0, along.w) - q;
    let far = max(length(way), 1e-6);
    let toward = way / far;
    let before = flameDepth(cfg, x, toward, max(far - start.w, 0.0), foot, jitter);
    let beyond = giverWalk(cfg, CloudWalk(x, -toward, foot * 2.0, 4u, 0.25 * far, jitter, 4u, WALK_ALONG));
    let face = beyond * CLOUD_FIT_Q2 + 2.0 / 3.0;
    let soft = before * CLOUD_FIT_Q2;
    sent += free * (steamPhase(dot(ray, toward)) * exp(-min(before, 80.0))
      + cloudSimilarityLoss4(albedo, soft) * (3.0 * soft * face / ((soft + face) * 4.0 * CLOUD_CLOSURE_PI)));
  }
  return sent;
}
