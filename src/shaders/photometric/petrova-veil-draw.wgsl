// A cloth of the veils, a strip for each pair of rows. Its light is that of a layer looked at straight, over the cosine at which the ray passes, which the cloth's thickness limits. Needs VeilView of petrova-veil.wgsl.
@group(0) @binding(0) var<uniform> v: VeilView;
@group(0) @binding(1) var<storage, read> net: array<vec4f>;
const THIN = 0.07;
struct VeilOut { @builtin(position) at: vec4f, @location(0) place: vec3f, @location(1) normal: vec3f, @location(2) light: f32 }
fn veil_at(c: u32, i: i32, j: i32) -> vec3f { let r = u32(clamp(i, 0, i32(v.net.x) - 1)); let k = u32(clamp(j, 0, i32(v.net.y) - 1)); return net[(c * u32(v.net.x) + r) * u32(v.net.y) + k].xyz; }
@vertex fn veil_corner(@builtin(vertex_index) corner: u32, @builtin(instance_index) strip: u32) -> VeilOut {
  let rows = u32(v.net.x) - 1u; let c = strip / rows; let i = i32(strip % rows + (corner & 1u)); let j = i32(corner >> 1u); let p = net[(c * u32(v.net.x) + u32(i)) * u32(v.net.y) + u32(j)];
  let n = cross(veil_at(c, i + 1, j) - veil_at(c, i - 1, j), veil_at(c, i, j + 1) - veil_at(c, i, j - 1)); var o: VeilOut; let z = dot(p.xyz, v.ahead.xyz); let near = 0.02;
  o.at = vec4f(dot(p.xyz, v.right.xyz) * v.right.w / v.up.w, dot(p.xyz, v.up.xyz) * v.right.w / v.ahead.w, z - near, z); o.place = p.xyz; o.normal = n / max(length(n), 1e-20); o.light = p.w; return o;
}
@fragment fn veil_pixel(i: VeilOut) -> @location(0) vec4f {
  let far = length(i.place); let d = i.place / far; let c = dot(i.normal, d) / max(length(i.normal), 1e-6); let cx = dpdx(c); let cy = dpdy(c); let e = v.eye.xyz; let b = dot(e, d); let h = b * b - dot(e, e) + 1.0; if (h > 0.0 && b < 0.0 && -b - sqrt(h) < far) { return vec4f(0.0); }
  // The cosine is a mean over the pixel, or a fold's edge would have teeth; near sheets are soft.
  let thick = THIN + 0.22 * exp(-far / 2.2); return vec4f(i.light / sqrt(c * c + thick * thick + 1.2 * (cx * cx + cy * cy)), 0.0, 0.0, 0.0);
}
