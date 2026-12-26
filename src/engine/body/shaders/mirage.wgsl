// Air over hot ground bends low looks up again, and swirls in it make them shimmer: cloud/planet-effects, optics.rs `Warm`. Words of the air's store over a place (src/makers/ground/effects/grid.ts): 27 how much warmer
// the ground is than the air, K; 24 the air, K; 25 strength of the swirls 1 m up, m^-2/3; 26 how fast they cross the view, m/s. The temperature falls as the logarithm of height.
const MIRAGE_FAR = 12000.0;   // what stands at the end of the bent way is looked for so far off, m
fn mirage_bend(z0: f32) -> f32 {
  let z = max(z0, 0.0); let hot = mist_number(27u); let whole = log(1.0 + 2.0 / 0.012);
  let falls = -hot * 2.0 / ((z + 0.012) * (z + 2.012)) / whole; let kelvin = mist_number(24u) + hot * log(1.0 + 2.0 / (z + 0.012)) / whole;
  return -(2.77e-4 * 288.0 / kelvin) / kelvin * (falls + 0.0342) + 1.0 / 6.371e6;
}
fn mirage_shake(d: vec3f, tilt: f32, high: f32) -> vec3f {
  let far = select(4000.0, min(high / max(-tilt, 1e-6), 4000.0), tilt < -1e-4); let middle = max(high + tilt * far * 0.5, 0.15); let much = mist_number(25u) * pow(middle, -1.333);
  let turn = min(sqrt(2.9 * much * far * pow(0.05, -0.333)), 2.5e-3); let t = air.mist.y; let at = 0.5 * far * d.xy; var o = vec2f(0.0); var w = 1.0; var l = 0.9;
  for (var k = 0u; k < 5u; k++) {
    let q = vec3f((at.x - mist_number(26u) * t) / l, (at.y - 0.35 * t) / (l * 0.55), t * 0.7 / l);
    o += w * vec2f(stream_noise3(q, 2300u + k), stream_noise3(q + vec3f(31.0, 0.0, 0.0), 2300u + k)); w *= 0.62; l *= 0.45;
  }
  return normalize(d + vec3f(turn * 0.5 * o.x, turn * 1.3 * o.y, 0.0));
}
// The straight look that meets what the bent one does. The ground is taken as level round the eye.
fn mirage_way(d0: vec3f) -> vec3f {
  for (var i = 0u; i < mist_count(); i++) {
    let m = mist_body(i); if (m.sort != 8u) { continue; }
    let eye = mist_own(m, -m.at) + vec3f(m.wind, m.pull); let high = eye.z - law_ground(eye.xy); if (mist_number(27u) <= 0.0 || high <= 0.0) { return d0; }
    let d = mirage_shake(d0, dot(d0, m.z), high); let tilt = dot(d, m.z); if (abs(tilt) > 0.04) { return d; }
    let flat_ = normalize(d - tilt * m.z); var z = high; var s = tilt / sqrt(1.0 - tilt * tilt); var run = 0.0;
    for (var n = 0u; n < 90u && run < 3e4; n++) {
      let k = mirage_bend(z); let step_ = max(min(clamp(0.35 * (max(z, 0.0) + 0.02) / max(abs(s), 4e-4), 6.0, 1500.0), 1.5e-4 / max(abs(k), 1e-9)), 6.0); let s2 = s + 0.5 * k * step_;
      // Down to the ground: the straight look to that spot, on the round globe.
      if (z + s2 * step_ <= 0.0) { let at = run - z / s2; return normalize(flat_ - m.z * (high / at + at / 1.2742e7)); }
      z += s2 * step_; s += k * step_; run += step_; if (z > 60.0 && s > 0.004) { break; }
    }
    let far = max(MIRAGE_FAR, run); return normalize(flat_ + m.z * ((z + s * (far - run) - high) / far - far / 1.2742e7));
  }
  return d0;
}
