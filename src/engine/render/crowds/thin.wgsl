// source: Cook, Halstead, Planck and Ryu (2007), Stochastic simplification of aggregate detail.
// A thing under leastPx is kept by its lot with a chance equal to its share of that area. What stays grows to hold the mean cover.
fn thinned(diameterPx: f32, leastPx: f32, lot: f32) -> f32 {
  let share = diameterPx * diameterPx / max(leastPx * leastPx, 1e-12);
  if (share >= 1.0) { return 1.0; }
  // The area rises over the last half of the kept lots. The mean of the ramp is 0.75 of the share.
  let ramp = clamp((share - lot) / (0.5 * share), 0.0, 1.0);
  return sqrt(ramp / (0.75 * share));
}
