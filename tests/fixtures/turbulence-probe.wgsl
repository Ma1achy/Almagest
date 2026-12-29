// Test-only transfer function for the RGBA8 bake at 746b71a3.
fn dust_texture(q: vec3<f32>) -> vec4<f32> {
  return textureSampleLevel(t_turb3d, s_turb3d, q, 0.0);
}

fn dust_sample(p: vec3<f32>, phase: vec3<f32>, pixel: f32, detail: f32) -> f32 {
  let q = mat3x3<f32>(
    vec3<f32>(1.0, 2.0, 2.0), vec3<f32>(2.0, 1.0, -2.0), vec3<f32>(-2.0, 2.0, -1.0),
  ) * (p * 2.1) + phase * 0.318309886;
  let a = dust_texture(q);
  var field = dot(a.xy - 0.5, vec2f(1.0, 0.72));
  // Fade each finer band with its physical footprint. The smooth alpha
  // channel bends the next set of ridges without imposing a common axis.
  let fine = 1.0 - smoothstep(0.00047, 0.00115, pixel);
  let micro = 1.0 - smoothstep(0.00008, 0.00036, pixel);
  if (fine > 0.0) {
    let b = dust_texture(q.zxy * 5.71 + a.w * 0.08);
    field += fine * dot(b.xy - 0.5, vec2f(0.83, 0.60));
    if (micro > 0.0) {
      let c = dust_texture(q.yzx * 19.3 + b.w * 0.11);
      field += micro * dot(c.xy - 0.5, vec2f(0.75, 0.44));
    }
  }
  // Budget only sub-source variance. The three filtered bands have
  // different powers. Normalise their sum before spending the budget.
  // Measured over 65,536 uniform phases of the filtered RGBA8 bake.
  let variance = 0.0630 + 0.0436 * fine * fine + 0.0319 * micro * micro;
  let centre = -0.1544 - 0.1307 * fine - 0.1058 * micro;
  let strength = clamp(detail / 1.38, 0.0, 1.0) * (1.0 - smoothstep(0.006, 0.020, pixel));
  let sigma = 0.96 * strength;
  // Third cumulant of the skewed ridges corrects the lognormal mean.
  let bias = sigma * sigma * (0.5 - (0.042 - 0.014 * fine - 0.005 * micro) * sigma);
  return exp(sigma * (field - centre) * inverseSqrt(variance) - bias);
}
