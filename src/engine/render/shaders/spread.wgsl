// source: OURS, how light lies within one bin of a meter: a count, the mean of its places and the mean of their squares, in steps from 0 to `steps`
// source: an even spread reaches the root of three standard deviations to either side of its mean
fn spread_reach(mean: f32, square: f32) -> f32 { return sqrt(3.0 * max(square - mean * mean, 0.0)); }
fn spread_place(mean: f32, square: f32, rank: f32, steps: f32) -> f32 {
  return clamp((mean + (2.0 * rank - 1.0) * spread_reach(mean, square)) / steps, 0.0, 1.0);
}
// source: OURS, the squares of all that is counted in one bin fill a word and no more
fn spread_halvings(most: f32, steps: f32) -> u32 {
  return u32(max(0.0, ceil(log2(max(most * steps * steps / 4294967295.0, 1.0)))));
}
fn spread_halved(squares: u32, halvings: u32) -> u32 { return (squares + ((1u << halvings) >> 1u)) >> halvings; }
