// Layout of the starlight table, shared by its fill and its readers
// (engine/volume/starlight.ts mirrors the numbers; a unit test pins them).
const SF_DIM: vec3f = vec3f(64.0, 64.0, 12.0);   // arm phase, log radius, height
const SF_R0: f32 = 0.0085;                       // local units: 40 pc
const SF_LN: f32 = 6.9;                          // to 8.4 units: 40 kpc
const SF_HEIGHTS: f32 = 2.0;                     // height scale over the molecular layer's rms height
const SF_WORDS: u32 = 72u;                       // 4 opacities x 4 age groups x 9 moments, 16 bits each
// Opacities over V's, and the grain model's albedo and asymmetry where the
// dust has them (makers/galaxy/physics/dust/grain.ts at 2.3, 0.78, 0.33 and 0.1 um).
const SF_K: vec4f = vec4f(0.1, 0.6, 1.7, 4.2);
const SF_ALBEDO: vec4f = vec4f(0.42, 0.657, 0.627, 0.276);
const SF_G: vec4f = vec4f(0.11, 0.44, 0.56, 0.65);
// Coordinate the light is interpolated in between opacities (log of light against it).
fn sf_opacity(k: f32) -> f32 { return log(1.0 + 3.0 * k); }

// Height coordinate in [-1, 1] of a height d above the dust plane, h = SF_HEIGHTS
// x the molecular layer's rms height there. Four nodes a side follow the layer
// (x = |d| / h: nodes at 5 x / (1 + x)), two more are spaced evenly in log
// height up to SF_TOP: near the centre the layer is a few parsecs thick, and
// the dust above it reaches kiloparsecs.
const SF_TOP: f32 = 1.27;                        // 6 kpc
fn sf_height(d: f32, h: f32) -> f32 {
  let x = abs(d) / h;
  let w = select(3.5 + 2.0 * log(max(x, 1e-9) / 2.33333) / log(max(SF_TOP / h, 9.33333) / 2.33333), 5.0 * x / (1.0 + x), x < 2.33333);
  return sign(d) * min(w / 6.0, 1.0);
}
fn sf_height_at(q: f32, h: f32) -> f32 {
  let w = 6.0 * abs(q);
  if (w < 3.5) { return sign(q) * h * w / (5.0 - w); }
  return sign(q) * h * 2.33333 * exp(0.5 * (w - 3.5) * log(max(SF_TOP / h, 9.33333) / 2.33333));
}
// Light falls with the square of the distance from the galaxy's centre outside
// its core (570 pc): the passes interpolate light times this.
fn sf_fall(r2: f32, d: f32) -> f32 { return r2 + d * d + 0.0144; }

// Table coordinates of a point of the galaxy frame: phase of the arms at its
// radius, height coordinate q.
fn sf_table_uvw(xy: vec2f, phase: f32, q: f32) -> vec3f {
  let u = (0.5 * log(max(dot(xy, xy), 1e-12)) - log(SF_R0)) / SF_LN;
  return vec3f((atan2(xy.y, xy.x) - phase) / 6.283185307, u,
    clamp(0.5 * (q + 1.0), 0.5 / SF_DIM.z, 1.0 - 0.5 / SF_DIM.z));
}
// Direction moments: 1, x, y, z, xy, yz, xz, x^2 - y^2, 3 z^2 - 1.
fn sf_moments(d: vec3f) -> array<f32, 9> {
  return array<f32, 9>(1.0, d.x, d.y, d.z, d.x * d.y, d.y * d.z, d.x * d.z, d.x * d.x - d.y * d.y, 3.0 * d.z * d.z - 1.0);
}
