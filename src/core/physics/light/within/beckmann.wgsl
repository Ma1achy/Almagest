// #import ../../../math/integration/erf.wgsl
// source: Heitz (2014), Smith masking for Beckmann slopes, height-correlated G2.
fn beckmann_lambda(scaledCosine: f32) -> f32 {
  return 0.5 * (exp(-scaledCosine * scaledCosine) / (scaledCosine * 1.7724539) - erfc(scaledCosine));
}
