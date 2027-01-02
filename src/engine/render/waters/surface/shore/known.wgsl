// #import ./map.wgsl
// source: makers/land/waters/shore/known.ts, how high a wave is and how late it comes at a place of its crest, read from the knots that the processor keeps for the waves that stand over this square now
fn shore_known(map: ShoreMap, n: i32, crestM: f32) -> vec2f {
  let at = crestM / SHORE_KNOT_M;
  let knot = floor(at);
  let wave = ((n % map.knownWaves) + map.knownWaves) % map.knownWaves;
  let row = shore_row(map.known + u32(wave * SHORE_KNOTS + clamp(i32(knot) - map.firstKnot, 0, SHORE_KNOTS - 1)));
  return mix(row.xy, row.zw, at - knot);
}
