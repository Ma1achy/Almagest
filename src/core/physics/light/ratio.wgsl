// #import ./planck.gen.wgsl
// source: ratio of Planck occupation numbers for three wavelength samples, with expm1 near zero.
fn radiation_denominator(x: vec3f) -> vec3f {
  return select(exp(min(x, vec3f(80.0))) - 1.0, x * (1.0 + 0.5 * x), x < vec3f(1e-3));
}
fn radiation_ratio(reference: vec3f, sample_: vec3f) -> vec3f {
  return select(radiation_denominator(reference) / radiation_denominator(sample_), vec3f(0.0), sample_ >= vec3f(80.0));
}
