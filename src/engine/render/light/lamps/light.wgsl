// source: LAMP_LIMIT in makers/shared/light/tree plus one row for unresolved light.
const LAMP_ROWS = 9u;
alias LampRows = array<vec4f, LAMP_ROWS>;

struct LampLight {
  irradianceWm2: f32,
  surfaceWm2Sr: f32,
  airWm2Sr: f32,
  count: f32,
}

fn lamp_light(rows: LampRows, reflectionPerSr: f32, scatterShare: f32) -> LampLight {
  var sum = vec4f(0.0);
  for (var i = 0u; i < LAMP_ROWS; i++) {
    sum += rows[i];
  }
  return LampLight(sum.x, sum.y * reflectionPerSr, sum.z * scatterShare, sum.w);
}
