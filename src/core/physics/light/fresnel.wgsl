// source: Fresnel equations for unpolarised light, n = transmitted / incident index.
fn fresnel(cosine: f32, n: f32) -> f32 {
  if (n == 1.0) { return 0.0; }
  let c = min(max(cosine, 0.0), 1.0);
  let g2 = n * n - 1.0 + c * c;
  if (g2 <= 0.0) { return 1.0; }
  let g = sqrt(g2);
  let a = (g - c) / (g + c);
  let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}
