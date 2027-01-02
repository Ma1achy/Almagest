// source: cloud/star-life petrova-look.wgsl hue(m): wine red in thin parts, crimson to rose in body, pale rose to white at overexposed core.
fn petrova_hue_rgb(m: f32, thinGB: vec2f, thickGB: vec2f, hueFrom: f32) -> vec3f {
  let thin = exp(-m / max(hueFrom, 1e-4));
  let over = max(m - 0.95, 0.0);
  return m * vec3f(1.0, mix(thickGB.x, thinGB.x, thin), mix(thickGB.y, thinGB.y, thin)) + over * vec3f(0.1, 0.30, 0.40);
}
