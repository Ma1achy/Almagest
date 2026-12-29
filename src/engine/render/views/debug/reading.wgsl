fn difference(high: vec3f, low: vec3f, origin: vec3f, residual: vec3f) -> vec3f {
  return (high - origin) + (low - residual);
}

fn turnDegrees(a: vec3f, b: vec3f) -> f32 { return degrees(acos(clamp(dot(a, b), -1.0, 1.0))); }
fn directionReading(n: vec3f, eye: vec3f) -> vec4f { return vec4f(0.5 + 0.5 * n, turnDegrees(n, eye)); }
fn numberReading(value: f32) -> vec4f { return vec4f(-1.0, 0.0, 0.0, value); }
