// Airless soil underfoot as the old ground has it (cloud/ground-real, draw.rs, way 1): shadows hide behind their own grains when the star is at one's back. Radiance over what falls on a face turned to the light, times pi.
// The same text stands in kinds/planet/land/shaders/land.wgsl as land_airless: near ground is drawn by a shader that holds both.
fn airless_law(n: vec3f, l: vec3f, v: vec3f, sent: vec3f) -> vec3f {
  let nl = dot(n, l);
  if (nl <= 0.0) { return vec3f(0.0); }
  let nv = max(dot(n, v), 0.03);
  let cg = clamp(dot(v, l), -1.0, 1.0);
  let b = 1.0 + 1.0 / (1.0 + tan(min(acos(cg), 3.1) * 0.5) / 0.06);
  let ph = 1.0 + 0.30 * cg * 0.8 + 0.25 * (1.5 * cg * cg - 0.5);
  let dark = max(vec3f(1.0) - sent * 1.6, vec3f(0.0));
  let w = vec3f(1.0) - dark * dark * 0.85;
  let y = sqrt(max(vec3f(1.0) - w, vec3f(0.0)));
  let hl = (1.0 + 2.0 * nl) / (vec3f(1.0) + 2.0 * nl * y);
  let hv = (1.0 + 2.0 * nv) / (vec3f(1.0) + 2.0 * nv * y);
  return w / 4.0 / (nl + nv) * (vec3f(b * ph) + hl * hv - vec3f(1.0)) * nl * 1.15;
}
