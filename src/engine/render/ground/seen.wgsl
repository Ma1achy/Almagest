// source: OURS, a pixel shows the four soils with the most ground in it and none below one part in thirty, whatever its page lists. A soil fades out as it comes down to the limit, so none is dropped at a step; where five or more are nearly as large, each of them is seen.
const LEAST_SOIL_SEEN = 1.0 / 30.0;
fn soils_as_large(some: vec4f, shares: vec4f) -> vec4f {
  return 4.0 - (clamp(ceil(shares - some.xxxx), vec4f(0.0), vec4f(1.0)) + clamp(ceil(shares - some.yyyy), vec4f(0.0), vec4f(1.0)) + clamp(ceil(shares - some.zzzz), vec4f(0.0), vec4f(1.0)) + clamp(ceil(shares - some.wwww), vec4f(0.0), vec4f(1.0)));
}
fn soils_limit(low: vec4f, high: vec4f) -> f32 {
  let fifth = max(low * clamp(soils_as_large(low, low) + soils_as_large(high, low) - 4.0, vec4f(0.0), vec4f(1.0)), high * clamp(soils_as_large(low, high) + soils_as_large(high, high) - 4.0, vec4f(0.0), vec4f(1.0)));
  let most = max(low, high);
  return max(min(max(max(fifth.x, fifth.y), max(fifth.z, fifth.w)), 0.5 * max(max(most.x, most.y), max(most.z, most.w))), LEAST_SOIL_SEEN * dot(low + high, vec4f(1.0)));
}
fn soils_seen(shares: vec4f, limit: f32) -> vec4f { return shares * clamp(shares / max(limit, 1e-9) - 1.0, vec4f(0.0), vec4f(1.0)); }
// source: OURS, the mean light of soils by their shares; what a pixel leaves out or lets fade lends its light to what it shows, by the one mean over the other, so the ground is as bright as all of its soils and no line stands where one of them begins
fn soils_light(low: vec4f, high: vec4f, lightLow: vec4f, lightHigh: vec4f) -> f32 {
  return (dot(low, lightLow) + dot(high, lightHigh)) / max(dot(low + high, vec4f(1.0)), 1e-6) + 1e-4;
}
