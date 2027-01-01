// source: WGSL 15.7.4.1, a log of a number from .5 to 2 may be wrong by 2^-21, so that of one and a little more may fall below nought; the first terms of its series do not
const LOG_LITTLE: f32 = 0.02;
fn log_little(x: f32) -> f32 {
  let little = clamp(x, -LOG_LITTLE, LOG_LITTLE);
  return little * (1.0 - little * (0.5 - little / 3.0));
}
fn log_one_plus(x: f32) -> f32 { return select(log(1.0 + x), log_little(x), abs(x) < LOG_LITTLE); }
fn log_one_plus3(x: vec3f) -> vec3f {
  let little = clamp(x, vec3f(-LOG_LITTLE), vec3f(LOG_LITTLE));
  return select(log(1.0 + x), little * (1.0 - little * (0.5 - little / 3.0)), abs(x) < vec3f(LOG_LITTLE));
}
fn softplus(x: f32) -> f32 { return log_one_plus(exp(-abs(x))) + max(x, 0.0); }

// source: Box and Muller (1958), how many widths from the middle a normal draw in two dimensions lies, of a share between nought and one
fn normal_radius(share: f32) -> f32 {
  let within = clamp(share, 1e-10, 1.0);
  return sqrt(-2.0 * select(log(within), log_little(within - 1.0), within > 1.0 - LOG_LITTLE));
}
