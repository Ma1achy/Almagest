// source: ESTIMATE, tolerate at most a thousandth of each band. Across the last half of that allowance the ray takes a smoothly increasing share of the full integral.
const PIC_UNSEEN_SHARE = 0.001;

fn pic_remaining(light: vec3f, through: vec3f, peak: vec3f, beyond: vec3f, oneCode: f32) -> vec2f {
  let limit = min(light * PIC_UNSEEN_SHARE, vec3f(oneCode));
  let most = through * (peak + beyond);
  if (!all(peak >= vec3f(0.0)) || !all(most < limit)) { return vec2f(1.0, 0.0); }
  let share = smoothstep(0.5, 1.0, pic_most(most / limit));
  return vec2f(share, (1.0 - share) * dot(most, vec3f(1.0)));
}
