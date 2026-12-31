// source: IEEE 754-2019 binary32 holds 24 bits, so numbers beside t lie up to 2^-23 t apart; four of them always move a sum.
const RAY_LEAST_SHARE: f32 = 4.0 / 8388608.0;

fn ray_step(atT: f32, step: f32, least: f32) -> f32 {
  return max(max(step, least), RAY_LEAST_SHARE * abs(atT));
}
