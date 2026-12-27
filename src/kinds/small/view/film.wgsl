// source: cloud/inner-zoom look.py
fn held_light(p: vec2i, size: vec2u) -> vec3f { let q = vec2u(clamp(p, vec2i(0), vec2i(size) - 1)); var s = sum[q.y * size.x + q.x]; if (s.w == 0.0) { let c = q / 4u * 4u; s = sum[c.y * size.x + c.x]; } return s.rgb / max(s.w, 1.0); }
fn cleaned(at: vec2i, size: vec2u) -> vec3f {
  let x = held_light(at, size); var near: array<vec4f, 8>; var k = 0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { if (i == 0 && j == 0) { continue; } let v = held_light(at + vec2i(i, j), size); var e = vec4f(v, v.x + v.y + v.z); for (var q = 0; q < k; q++) { if (near[q].w > e.w) { let h = near[q]; near[q] = e; e = h; } } near[k] = e; k++; } }
  let lim = near[5].w * 1.12 + 1e-9; if (x.x + x.y + x.z > lim) { let mid = 0.5 * (near[3] + near[4]); return mid.rgb * (lim / (mid.w + 1e-9)); }
  return x;
}
fn filmed(x: vec3f) -> vec3f { var y = clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); return select(1.055 * pow(y, vec3f(1.0 / 2.4)) - 0.055, 12.92 * y, y < vec3f(0.0031308)); }
fn film_step(size: vec2u) -> vec2u { return max(vec2u(size.x / 288u, size.y / 216u), vec2u(1u)) * 4u; }
fn film_exposure(size: vec2u, key: f32) -> f32 {
  let step = film_step(size); var mean = 0.0; var logs = 0.0; var n = 0.0;
  for (var y = 0u; y < size.y; y += step.y) { for (var x = 0u; x < size.x; x += step.x) { let s = sum[y * size.x + x]; if (s.w > 0.0) { mean += dot(s.rgb / s.w, vec3f(0.2126, 0.7152, 0.0722)); n += 1.0; } } }
  if (n == 0.0) { return 0.0; }
  for (var y = 0u; y < size.y; y += step.y) { for (var x = 0u; x < size.x; x += step.x) { let s = sum[y * size.x + x]; if (s.w > 0.0) { logs += log(dot(s.rgb / s.w, vec3f(0.2126, 0.7152, 0.0722)) + 0.02 * mean / n + 1e-12); } } }
  return key / exp(logs / n);
}
