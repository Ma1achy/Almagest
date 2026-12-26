// The near sea as a mesh laid out from the eye, a vertex every few pixels, moved by the waves: crests hide troughs. Keeps only the rest place of what is seen.
// #import ./sea-common.wgsl
// #import ./sea-read.wgsl
@group(1) @binding(4) var<storage, read> rows_: array<vec2f>;   // distance, side margin in pixels
struct V { @builtin(position) pos: vec4f, @location(0) rest: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) row: u32) -> V {
  let cols = u32(W.r.w); let r = rows_[row + (vi & 1u)]; let k = f32(vi >> 1u) / f32(cols - 1u); let w = W.f.w; let px = W.eye.y; let uc = (k - 0.5) * (w + 2.0 * r.y) * px; let sp = max(-W.f.z, -0.999); let cp = length(W.f.xy); let h = W.f.xy / cp; let He = max(W.eye.x + 0.35 * W.water.w, 0.3); let th = He / r.x; let K = sqrt(1.0 + uc * uc * cp * cp);
  let ph = atan(uc * cp) + asin(clamp(uc * th * sp / K, -1.0, 1.0)); let c = cos(ph); let s = sin(ph); let x = r.x * vec2f(h.x * c + h.y * s, h.y * c - h.x * s); let fp = max(r.x * px * 1.2, 0.004);
  var m = vec3f(0.0); if (W.water.w > 0.3 * r.x * px) { m = moved(x, fp); } let q = x + m.yz; let p = vec3f(q, m.x - dot(q, q) / (2.0 * W.eye.z) - W.eye.x); var o: V; let z = dot(p, W.f.xyz);
  let fy = 2.0 / (W.u.w * px); let fx = 2.0 / (w * px); o.pos = vec4f(dot(p, W.r.xyz) * fx, dot(p, W.u.xyz) * fy, 0.05, z); o.rest = x; return o;
}
@fragment fn fs(v: V) -> @location(0) vec2f { return v.rest; }
