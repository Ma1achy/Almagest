// #import ./coupled.wgsl
// #import ./closure.wgsl
// #import ./steam/sends.wgsl
// source: OURS, W/m2/um, a hundredth of the light of a full moon, which is 2.5e-6 of that of the Sun (Allen 1973)
const FLAME_LEAST: f32 = 4e-5;

struct Flame { free: vec4f, toward: vec3f, far: f32, near: f32 }
fn flameCount() -> u32 { return u32(cl_live(0u).x); }
// source: the light of an even rod without sides, the integral of 1 / r^2 along it
fn flameAt(region: CloudRegion, x: vec3f, i: u32) -> Flame {
  let start = cl_live(3u * i + 1u);
  let rod = cl_live(3u * i + 2u);
  let along = region.axes * rod.xyz;
  let q = x - region.axes * start.xyz - region.offsetKm;
  let s = dot(q, along);
  let aside = sqrt(max(dot(q, q) - s * s, 0.0) + start.w * start.w);
  let free = cl_live(3u * i + 3u) * ((atan2(rod.w - s, aside) + atan2(s, aside)) / (aside * rod.w));
  let way = along * clamp(s, 0.0, rod.w) - q;
  let far = max(length(way), 1e-6);
  return Flame(free, way / far, far, max(far - start.w, 0.0));
}
fn flameCounts(flame: Flame) -> bool { return airBmax(flame.free) >= FLAME_LEAST; }
// source: OURS, the clouds between a place and a flame on the first leg, those behind the place on the second; a compiler lays every walk out again, so flames take their turn at the one that leads to the stars
fn flameWalk(flame: Flame, x: vec3f, leg: u32, foot: f32, jitter: f32) -> CloudWalk {
  cloudWithin = flame.near + 1e9 * f32(leg);
  return CloudWalk(x, flame.toward * (1.0 - 2.0 * f32(leg)), foot, 6u, 0.15 * flame.far, jitter, 4u, WALK_ALONG);
}
// source: the diffusion of a point of light in a medium that only scatters, extract, page cs.dartmouth.edu/wjarosz/publications/habel13cid.pdf in a web search, gives 3 (1 - g) tau times its free light at tau, down to none 2/3 of a mean way past the face
fn flameSends(region: CloudRegion, flame: Flame, d: vec3f, before: f32, behind: f32, albedo: vec4f) -> vec4f {
  cloudWithin = 1e9;
  let face = behind * CLOUD_FIT_Q2 + 2.0 / 3.0;
  let soft = before * CLOUD_FIT_Q2;
  return flame.free * (steamPhase(dot(region.axes * d, flame.toward)) * exp(-min(before, 80.0))
    + cloudSimilarityLoss4(albedo, soft) * (3.0 * soft * face / ((soft + face) * 4.0 * CLOUD_CLOSURE_PI)));
}
