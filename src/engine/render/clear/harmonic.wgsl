// source: makers/land/waters/sea/wave-modes.ts resWeight and amplitude variance of a sinusoid.
fn wave_filter(kPerM: f32, footprintM: f32) -> f32 {
  return smoothstep(1.2, 3.2, 6.2831853 / max(kPerM * footprintM, 1e-9));
}

struct Harmonic {
  heightM: f32,
  slope: vec2f,
  curvaturePerM: f32,
  variance: f32,
}

// source: Stokes second harmonic, differentiated in the tangent plane.
fn wave_harmonic(k: vec2f, atM: vec2f, phase: f32, amplitudeM: f32, sharp: f32, footprintM: f32) -> Harmonic {
  let k2 = dot(k, k);
  let drawn = wave_filter(sqrt(k2), footprintM);
  let variance = 0.5 * k2 * amplitudeM * amplitudeM * (1.0 - drawn * drawn);
  if (drawn == 0.0) { return Harmonic(0.0, vec2f(0.0), 0.0, variance); }
  let arg = dot(k, atM) + phase;
  let c = cos(arg);
  let s = sin(arg);
  let amp = drawn * amplitudeM;
  let second = sharp * (c * c - s * s);
  return Harmonic(amp * (c + 0.5 * second), -amp * k * (s + 2.0 * sharp * s * c),
    -amp * k2 * (c + 2.0 * second), variance);
}
