// source: OURS, a compiler lays every call out again and a law calls itself a few times deep, so each question of the ground round a place asks the law in one place of the program
// source: patterns/place.ts Broad.hollow, the place itself first, four ways along the sides, and four across at seven tenths
fn lawWay(i: u32) -> vec2f {
  let first = 1.0 - 2.0 * f32((i - 1u) & 1u);
  let second = 1.0 - 2.0 * f32(((i - 1u) >> 1u) & 1u);
  if (i < 5u) { return select(vec2f(first, 0.0), vec2f(0.0, first), i > 2u) * f32(i > 0u); }
  return 0.7 * vec2f(first, second);
}
// source: patterns/place.ts Broad.rise, the place itself first and then eight ways on a circle
fn lawTurn(i: u32) -> vec2f {
  let angle = 0.7854 * f32(i - 1u);
  return select(vec2f(0.0), vec2f(cos(angle), sin(angle)), i > 0u);
}
// source: patterns/place.ts Broad, how far the ground round a place lies over it on the mean, and how steeply it rises from it at the most; lawHigh reads the ground
fn lawRound(middle: vec2f, reachM: f32, wideM: f32, turns: bool) -> vec2f {
  var here = 0.0;
  var round_ = 0.0;
  var most = 0.0;
  for (var i = 0u; i < 9u; i++) {
    var way = lawWay(i);
    if (turns) { way = lawTurn(i); }
    let high = lawHigh(middle + reachM * way, wideM);
    if (i == 0u) { here = high; continue; }
    round_ += high;
    most = max(most, (high - here) / reachM);
  }
  return vec2f((round_ / 8.0 - here) / reachM, most);
}
