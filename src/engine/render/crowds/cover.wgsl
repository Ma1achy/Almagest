const COVER_STEPS = 127.0;
const COVER_LOTS = 256.0;
// source: OURS, a part that is wider than what it stands for covers only its share of each place, by a pattern of its own, so that parts one behind the other show through without being sorted; nought is a part that covers all
fn cover_word(share: f32, lot: f32) -> u32 {
  if (share >= 1.0) { return 0u; }
  return (max(u32(share * COVER_STEPS + 0.5), 1u) << 1u) | (min(u32(fract(lot) * COVER_LOTS), 255u) << 8u);
}
fn cover_shows(word: u32, at: f32) -> bool {
  let share = (word >> 1u) & 127u;
  return share == 0u || fract(at) * COVER_STEPS < f32(share);
}
// source: Wyman and McGuire (2017), Hashed alpha testing: the pattern lies on the part itself in cells of about a pixel, so that it goes with the part and not with the picture; here each part changes the size of its cells at a distance of its own
fn cover_start(word: u32, placeM: vec2f, acrossM: f32, look: u32) -> f32 {
  let lot = (word >> 8u) & 255u;
  let cellM = exp2(floor(log2(max(acrossM, 1e-6)) + f32(lot) / COVER_LOTS));
  let cell = bitcast<vec2u>(vec2i(floor(placeM / cellM)));
  var mixed = (cell.x * 374761393u) ^ (cell.y * 668265263u) ^ (lot * 2246822519u);
  mixed = (mixed ^ (mixed >> 13u)) * 1274126177u;
  mixed ^= mixed >> 16u;
  // source: Weyl (1916), steps of the golden ratio fill the pattern evenly after any number of looks, the other way round for half the cells, so that parts that hide each other at one look do not at the next
  let step = fract(0.6180340 * f32(look));
  return fract(f32(mixed >> 8u) / 16777216.0 + select(step, 1.0 - step, (mixed & 1u) == 1u));
}
// source: Cook (1986), one place in each equal part, here the samples of one pixel over the pattern
fn cover_mask(word: u32, at: f32, samples: u32) -> u32 {
  var mask = 0u;
  for (var i = 0u; i < samples; i++) { if (cover_shows(word, at + f32(i) / f32(samples))) { mask |= 1u << i; } }
  return mask;
}
