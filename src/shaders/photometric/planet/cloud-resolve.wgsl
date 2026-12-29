// Full-size cloud from the thin samples: a pixel keeps what it had, moved with the cloud, and takes its own ray every sixteenth frame.
// #import ./common.wgsl
@group(1) @binding(0) var t_cloud: texture_2d<f32>;
@group(1) @binding(1) var t_where: texture_2d<f32>;
@group(1) @binding(2) var t_old: texture_2d<f32>;
@group(1) @binding(3) var t_age: texture_2d<u32>;
@group(1) @binding(4) var o_new: texture_storage_2d<rgba16float, write>;
@group(1) @binding(5) var o_age: texture_storage_2d<r32uint, write>;
// A ray's way to its cloud, said for the ray `rd`: where that one comes to the same height, or is lowest if it passes over it. Near the edge of a ball two rays of one pixel meet a cloud
// hundreds of km apart: the way of the one, laid along the other, put the cloud kilometres under the ground.
fn on_own(rd: vec3f, way: vec3f, far: f32) -> f32 {
  let o = P.eye.xyz; let low = -dot(vec3f(o.xy, o.z + P.eye.w), rd); let m = meet(o, rd, height_of(o + way * far)); if (m.x > m.y) { return select(far, low, low > 0.0); }
  let t = select(m.y, m.x, m.x > 0.0 && (m.y <= 0.0 || abs(m.x - far) <= abs(m.y - far))); return select(far, t, t > 0.0);
}
@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= P.size.xy)) { return; } let step_ = P.jitter.w; let c = vec2f(P.frame.yz); let top = vec2i(P.size.zw) - 1; let px = vec2f(id.xy) + 0.5;
  // Clear rays end at the ground or behind the ball: they say nothing of where the cloud is, and `place` below counts each ray by the cloud on it.
  // where this pixel lies among the rays of this frame
  let u = (vec2f(id.xy) - c) / step_; let b = vec2i(floor(u)); let f = u - floor(u); let near_ = clamp(vec2i(round(u)), vec2i(0), top);
  var up = vec4f(0.0); var lo = vec4f(1e9); var hi = vec4f(-1e9); var wt = 0.0; var dist = 0.0; var best = -1.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) { let q = clamp(b + vec2i(i, j), vec2i(0), top); let v = textureLoad(t_cloud, q, 0); let w = select(1.0 - f.x, f.x, i == 1) * select(1.0 - f.y, f.y, j == 1); up += v * w; wt += w; } }
  up /= max(wt, 1e-6);
  for (var j = -1; j < 2; j++) { for (var i = -1; i < 2; i++) { let q = clamp(near_ + vec2i(i, j), vec2i(0), top); let v = textureLoad(t_cloud, q, 0); lo = min(lo, v); hi = max(hi, v); } }
  dist = textureLoad(t_where, near_, 0).x; let rd = ray_dir(px); let sent = c + 0.5 + P.jitter.xy; var place = on_own(rd, ray_dir(vec2f(near_) * step_ + sent), dist);
  let own = all(vec2u(id.xy) % vec2u(u32(step_)) == P.frame.yz); let fresh = textureLoad(t_cloud, clamp(vec2i(id.xy / vec2u(u32(step_))), vec2i(0), top), 0);
  let mine = clamp(vec2i(id.xy / vec2u(u32(step_))), vec2i(0), top); let fp = on_own(rd, ray_dir(vec2f(mine) * step_ + sent), textureLoad(t_where, mine, 0).x); var old = up; var age = 0.0;
  if (P.tune.x > 0.0) {
    let p = P.eye.xyz + rd * dist; let v = p - P.p_eye.xyz; let z = dot(v, P.p_fwd.xyz);
    if (z > 0.0) { let s = 1.0 / dot(P.p_right.xyz, P.p_right.xyz); let q = vec2f(dot(v, P.p_right.xyz), -dot(v, P.p_up.xyz)) * s / z + 0.5 * P.size.xy; let still = P.tune.x > 1.5;
      if (still) { old = textureLoad(t_old, vec2i(id.xy), 0); let m = textureLoad(t_age, vec2i(id.xy), 0).x; age = age_of(m); if (age > 0.5) { place = place_of(m); } }
      else if (all(q > vec2f(0.0)) && all(q < P.size.xy)) {
        // five-tap Catmull-Rom keeps the edges of moving cloud
        let q0 = floor(q - 0.5) + 0.5; let g = q - q0; let w0 = g * (-0.5 + g * (1.0 - 0.5 * g)); let w1 = 1.0 + g * g * (-2.5 + 1.5 * g); let w2 = g * (0.5 + g * (2.0 - 1.5 * g)); let w3 = g * g * (-0.5 + 0.5 * g); let w12 = w1 + w2; let c12 = (q0 + w2 / w12) / P.size.xy; let c0 = (q0 - 1.0) / P.size.xy; let c3 = (q0 + 2.0) / P.size.xy;
        let k = vec4f(w12.x * w0.y, w0.x * w12.y, w3.x * w12.y, w12.x * w3.y); let kc = w12.x * w12.y;
        old = (textureSampleLevel(t_old, s_lin, vec2f(c12.x, c0.y), 0.0) * k.x + textureSampleLevel(t_old, s_lin, vec2f(c0.x, c12.y), 0.0) * k.y + textureSampleLevel(t_old, s_lin, c12, 0.0) * kc + textureSampleLevel(t_old, s_lin, vec2f(c3.x, c12.y), 0.0) * k.z + textureSampleLevel(t_old, s_lin, vec2f(c12.x, c3.y), 0.0) * k.w) / (k.x + k.y + k.z + k.w + kc);
        age = min(age_of(textureLoad(t_age, vec2i(q), 0).x), 6.0); let pad = (hi - lo) * 0.35 + 0.01 * abs(up); old = clamp(old, lo - pad, hi + pad); if (age < 0.5) { old = up; }
      } } }
  var now = old; if (own) { now = mix(old, fresh, 1.0 / (age + 1.0)); let a = max(1.0 - fresh.a, 0.0); let b_ = age * max(1.0 - old.a, 0.0); if (age < 0.5 || a + b_ < 1e-4) { place = fp; } else { place = (place * b_ + fp * a) / (a + b_); } age += 1.0; } else if (age < 0.5) { now = up; }
  textureStore(o_new, id.xy, max(now, vec4f(0.0))); textureStore(o_age, id.xy, vec4u(pack_place(place, age), 0u, 0u, 0u));
}
