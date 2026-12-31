// #import ../planck.gen.wgsl
// source: Taylor expansion of 1 - exp(-x) at zero through the cubic term.
fn radiation_correction(x: vec3f) -> vec3f {
  let small = min(x, vec3f(0.01));
  let series = small * (1.0 - small * (0.5 - small / 6.0));
  return select(1.0 - exp(-x), series, x < vec3f(0.01));
}
// source: Planck occupation ratio (exp(reference)-1)/(exp(sample_)-1), factoring out both exponentials.
fn radiation_ratio(reference: vec3f, sample_: vec3f) -> vec3f {
  return exp(reference - sample_) * (radiation_correction(reference) / radiation_correction(sample_));
}
