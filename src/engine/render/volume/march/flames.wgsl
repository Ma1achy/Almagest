// #import ./coupled.wgsl
// #import ./closure.wgsl
// #import ./steam/sends.wgsl
// source: OURS, W/m2/um, a hundredth of the light of a full moon, which is 2.5e-6 of that of the Sun (Allen 1973)
const FLAME_LEAST: f32 = 4e-5;

// source: the light of an even rod without sides, the integral of 1 / r^2 along it; the diffusion of a point of light in a medium that only scatters, extract, page cs.dartmouth.edu/wjarosz/publications/habel13cid.pdf in a web search, gives 3 (1 - g) tau times its free light at tau, down to none 2/3 of a mean way past the face
fn flameLight(region: CloudRegion, x: vec3f, d: vec3f, foot: f32, jitter: f32, albedo: vec4f) -> vec4f {
  var sent = vec4f(0.0);
  let flames = u32(cl_live(0u).x);
  for (var i = 0u; i < flames; i++) {
    let start = cl_live(3u * i + 1u);
    let rod = cl_live(3u * i + 2u);
    let along = region.axes * rod.xyz;
    let q = x - region.axes * start.xyz - region.offsetKm;
    let s = dot(q, along);
    let aside = sqrt(max(dot(q, q) - s * s, 0.0) + start.w * start.w);
    let free = cl_live(3u * i + 3u) * ((atan2(rod.w - s, aside) + atan2(s, aside)) / (aside * rod.w));
    let way = along * clamp(s, 0.0, rod.w) - q;
    let far = max(length(way), 1e-6);
    let toward = way / far;
    let looks = 6u * u32(airBmax(free) >= FLAME_LEAST);
    // source: OURS, one call for the way to the flame and the way out behind, so that a chip lays the walk out once
    var depths = vec2f(0.0);
    for (var side = 0u; side < 2u; side++) {
      let onward = side == 1u;
      cloudWithin = select(max(far - start.w, 0.0), 1e9, onward);
      depths[side] = giverWalk(region.cfg, CloudWalk(x, select(toward, -toward, onward), foot, looks, 0.15 * far, jitter, 4u, WALK_ALONG));
    }
    let before = depths.x;
    let face = depths.y * CLOUD_FIT_Q2 + 2.0 / 3.0;
    let soft = before * CLOUD_FIT_Q2;
    sent += free * (steamPhase(dot(region.axes * d, toward)) * exp(-min(before, 80.0))
      + cloudSimilarityLoss4(albedo, soft) * (3.0 * soft * face / ((soft + face) * 4.0 * CLOUD_CLOSURE_PI)));
  }
  return sent;
}
