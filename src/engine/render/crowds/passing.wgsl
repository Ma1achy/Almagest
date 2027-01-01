const PASSING_STEPS = 255.0;
const MOST_PICKED = 4u;
fn passing_most() -> u32 { return MOST_PICKED; }
fn passing_step(share: f32) -> u32 { return u32(share * PASSING_STEPS + 0.5); }
fn passing_within(share: f32, begins: u32, ends: u32) -> u32 { return begins + u32(share * f32(ends - begins) + 0.5); }
fn passing_word(begins: u32, ends: u32) -> u32 {
  if (begins == 0u && ends >= 255u) { return 0u; }
  if (ends == 0u) { return 0x01010000u; }
  return (begins << 16u) | (ends << 24u);
}
fn passing_shows(word: u32, at: f32) -> bool {
  let ends = word >> 24u;
  let step = u32(at * PASSING_STEPS);
  return ends == 0u || (step >= ((word >> 16u) & 0xffu) && step < ends);
}
