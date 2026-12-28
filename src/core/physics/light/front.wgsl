// source: Fresnel normal incidence, real and complex refractive indices.
fn normalShare(n: f32) -> f32 {
  let amplitude = (n - 1.0) / (n + 1.0);
  return amplitude * amplitude;
}
fn absorbingShare(n: f32, k: f32) -> f32 {
  let difference = n - 1.0;
  let sum = n + 1.0;
  return (difference * difference + k * k) / (sum * sum + k * k);
}
