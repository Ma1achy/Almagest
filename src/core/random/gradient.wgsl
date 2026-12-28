// source: Ken Perlin, Improving Noise (2002), reference gradient and quintic fade.
fn noise_fade(t: f32) -> f32 {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

fn noise_slope(word: u32, x: f32, y: f32, z: f32) -> f32 {
  let h = word & 15u;
  let u = select(y, x, h < 8u);
  let v = select(select(z, x, h == 12u || h == 14u), y, h < 4u);
  return select(-u, u, (h & 1u) == 0u) + select(-v, v, (h & 2u) == 0u);
}
