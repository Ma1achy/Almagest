fn clr_eff_len(k: f32, lengthM: f32) -> f32 {
  let tau = k * lengthM;
  if (tau < 0.05) {
    return lengthM * (1.0 - tau * (0.5 - tau * (1.0 / 6.0 - tau * (1.0 / 24.0 - tau / 120.0))));
  }
  return (1.0 - exp(-min(80.0, tau))) / k;
}

fn clr_eff_vec(k: vec3f, lengthM: f32) -> vec3f {
  return vec3f(clr_eff_len(k.x, lengthM), clr_eff_len(k.y, lengthM), clr_eff_len(k.z, lengthM));
}
