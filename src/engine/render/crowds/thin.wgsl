// source: Cook, Halstead, Planck and Ryu (2007), Stochastic simplification of aggregate detail.
fn thinned(diameterPx: f32, leastPx: f32, lot: f32) -> f32 {
  let share = diameterPx * diameterPx / max(leastPx * leastPx, 1e-12);
  if (share >= 1.0) { return 1.0; }
  let ramp = min(1.0, max(0.0, (share - lot) / (0.5 * share)));
  return sqrt(ramp / (0.75 * share));
}
