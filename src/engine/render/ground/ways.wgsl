// source: OURS, a compiler lays every call out again and a law calls itself a few times deep, so each question of the ground round a place asks the law in one place of the program
// source: patterns/place.ts Broad.hollow, four ways along the sides, four across at seven tenths, and the place itself last
const LAW_WAYS = 9u;
fn lawWay(i: u32) -> vec2f {
  let first = 1.0 - 2.0 * f32(i & 1u);
  let second = 1.0 - 2.0 * f32((i >> 1u) & 1u);
  if (i < 4u) { return select(vec2f(first, 0.0), vec2f(0.0, first), i > 1u); }
  return select(vec2f(0.0), 0.7 * vec2f(first, second), i < 8u);
}
// source: patterns/place.ts Broad.rise, the place itself first and then eight ways on a circle
fn lawTurn(i: u32) -> vec2f {
  let angle = 0.7854 * f32(i - 1u);
  return select(vec2f(0.0), vec2f(cos(angle), sin(angle)), i > 0u);
}
