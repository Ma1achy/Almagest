// Clear air as one table per camera: for a direction and a share of the way through the air, the light added and the light let through.
// Directions are laid out from the horizon outward, so the limb is as sharp from orbit as the skyline from the ground.
@group(0) @binding(3) var t_sun: texture_2d<f32>;    // light of the star after the air, by height and angle over the horizon
@group(0) @binding(4) var t_mean: texture_2d<f32>;   // mean diffuse light by height and star angle
@group(0) @binding(5) var t_phase: texture_2d<f32>;  // rgb by angle: rows 0 aerosol, 1 droplets (x) and crystals (y)
struct Way { t0: f32, t1: f32, ground: bool, mu: f32 }
fn way(o: vec3f, d: vec3f) -> Way {
  let a = meet(o, d, P.star.w); let g = meet(o, d, 0.0); var w: Way;
  if (a.x > a.y || a.y <= 0.0) { w.t0 = 1.0; w.t1 = -1.0; return w; }
  w.t0 = max(a.x, 0.0); w.ground = g.x <= g.y && g.y > 0.0 && dot(vec3f(o.xy, o.z + P.eye.w), d) < 0.0; w.t1 = select(a.y, max(g.x, 0.0), w.ground); return w;
}
fn sun_at(z: f32, mu: f32) -> vec3f {
  let R = P.eye.w; let r = R + max(z, 0.0); let h = sqrt(max(z, 0.0) * (z + 2.0 * R)) / r;
  let x = mu + h; if (x < -0.0052) { return vec3f(0.0); }
  return textureSampleLevel(t_sun, s_lin, vec2f(sqrt((x + 0.0104) / 2.02), sqrt(clamp(z / P.star.w, 0.0, 1.0)) * 0.984375 + 0.0078125), 0.0).rgb;
}
fn mean_at(z: f32, mu: f32) -> vec3f { return textureSampleLevel(t_mean, s_lin, vec2f(0.5 + 0.5 * sign(mu) * sqrt(abs(mu)), sqrt(clamp(z / P.star.w, 0.0, 1.0)) * 0.96875 + 0.03125 * 0.5), 0.0).rgb; }
fn phase_row(cs: f32, row: f32) -> vec3f { return textureSampleLevel(t_phase, s_lin, vec2f(sqrt(acos(clamp(cs, -1.0, 1.0)) / PI), row), 0.0).rgb; }
