// source: the largest feature a recipe draws, in metres. A pixel wider than that holds only its average.
// source: unresolved.test.ts, films and exposure flags change the average by up to 28 percent, so such a recipe is `kept` and has no width at which this law holds.
const ALWAYS_RESOLVED_M: f32 = 1e9;
fn largest_feature(kept: bool, reliefM: f32, rippleM: f32, lengthM: f32, heightM: f32, depthM: f32, jointM: f32) -> f32 {
  let widestM = max(max(reliefM, rippleM), max(max(lengthM, heightM), max(depthM, jointM)));
  return select(widestM, ALWAYS_RESOLVED_M, kept);
}
