// source: neutral film response curve matching camera/graph/film-curve.ts.
fn neutral_film(y: f32, grey: f32, contrast: f32, toe: f32, knee: f32, white_scale: f32) -> f32 {
  let shifted = max(y - toe, 0.0) * grey / (grey - toe) + 1e-9;
  let q = pow(shifted, contrast);
  return clamp(q / (q + knee) * white_scale, 0.0, 1.0);
}
