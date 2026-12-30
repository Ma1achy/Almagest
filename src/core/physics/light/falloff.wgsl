// source: OURS, seen on an Apple M3 through Metal: x / d / d is folded into x / (d * d), which passes a 32-bit float from 600 pc on and makes the light nothing. The greatest of it and nothing keeps the two divisions apart.
fn falloff(value: vec3f, far: f32) -> vec3f {
  return max(value / far, vec3f(0.0)) / far;
}

// source: inverse square law, W to W/m2, from metres to gigaparsecs.
fn point_irradiance(powerW: vec3f, distanceM: f32) -> vec3f {
  return falloff(powerW * 0.0795774715459476679, distanceM);
}
