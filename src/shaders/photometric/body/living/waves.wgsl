// The sea's surface where a ray meets it. First form: no drawn waves, all slopes as a spread by wind (Cox and Munk 1954).
var<private> waves_left: f32;   // spread of the slopes that are not drawn, both ways together
fn waves_at(b: Ball, at: vec3f, d: vec3f, far: f32, pixel: f32, blow: f32, deep: f32) -> vec4f {
  waves_left = 0.003 + 0.00512 * blow;
  let surf = smoothstep(2.2, 0.3, deep) * 0.35 * step(0.02, deep);
  return vec4f(at, surf);
}
