// #import ./grain.wgsl
// source: OURS, one of the four patterns, each seed at a place of its own in the tile, and as strong as the noise of noise.wgsl, whose mean square is half that of such a blend
fn shore_look(p: vec3f, seed: u32) -> f32 {
  let aside = vec3f(f32((seed * 5u) & 15u), f32((seed * 11u) & 15u), f32((seed * 7u) & 15u)) + 0.37;
  return 0.68 * shore_grain(p + aside)[seed & 3u];
}
