// source: planet-discs-2/volume.py, rows crowd about the middle: at = .42 u + .58 u^3, and this is the way back
fn crowded_row(at: f32) -> f32 {
  let p = 0.42 / 0.58;
  let q = abs(at) / 0.58;
  let d = sqrt(q * q / 4.0 + p * p * p / 27.0);
  let a = pow(q / 2.0 + d, 1.0 / 3.0);
  return sign(at) * (a - p / (3.0 * a));
}
