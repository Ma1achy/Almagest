// source: Henyey & Greenstein (1941), ApJ 93, 70; Cornette & Shanks (1992), Appl. Opt. 31, 3152
const INV_FOUR_PI = 0.0795774715;
const THREE_OVER_EIGHT_PI = 0.1193662073;

// source: 1 + g^2 - 2 g mu written as (1 - g)^2 + 2 g (1 - mu), which keeps its digits at the forward peak
fn phase_span(mu: f32, g: f32) -> f32 {
  let least = 1.0 - abs(g);
  return max((1.0 - g) * (1.0 - g) + 2.0 * g * (1.0 - mu), max(least * least, 1e-12));
}

fn phase_hg(mu: f32, g: f32) -> f32 {
  let d = phase_span(mu, g);
  return INV_FOUR_PI * (1.0 - g * g) / (d * sqrt(d));
}

fn phase_hg3(mu: vec3f, g: vec3f) -> vec3f {
  return vec3f(phase_hg(mu.x, g.x), phase_hg(mu.y, g.y), phase_hg(mu.z, g.z));
}

fn phase_cs(mu: f32, g: f32) -> f32 {
  let g2 = g * g;
  let d = phase_span(mu, g);
  return THREE_OVER_EIGHT_PI * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * d * sqrt(d));
}
