// Thin tubes of gas over a star, drawn as one quad a piece into a picture of their own, their light added up (cloud/stars-look-3, stars-look/threads.h). Needs curves.wgsl. Two sorts: hot loops give off light by their heat, in five families of lines;
// cool jets and fibrils carry depth in the red hydrogen line and that times the light they send out. A piece behind the star is not drawn.
struct ThreadView { right: vec4f, up: vec4f, ahead: vec4f, eye: vec4f, size: vec4f, line: array<vec4f, 5> }      // w of the axes: focal length, least half width, both pixels; points a curve; 0: line, 1: hot, 3: two sorts of light; eye in radii; pixels; light of each family in the bands, w: 1
struct ThreadPoint { at: vec4f, gas: vec4f }                              // place, half width at 1/e, radii; hot: emission for a length of 1, ln T; cool: depth, depth times light
@group(0) @binding(0) var<uniform> v: ThreadView;
@group(0) @binding(1) var<storage, read> points: array<ThreadPoint>;
struct ThreadOut { @builtin(position) at: vec4f, @location(0) @interpolate(flat) ends: vec4f, @location(1) @interpolate(flat) wide: vec4f, @location(2) @interpolate(flat) a: vec3f, @location(3) @interpolate(flat) b: vec3f }
// How strongly each family of lines shines at a heat: 30.4, 17.1, 19.3, 21.1 and 9.4 nm.
fn thread_light(gas: vec4f) -> vec3f {
  if (v.ahead.w < 0.5) { return vec3f(gas.xy, 0.0); }
  if (v.ahead.w > 2.5) { return v.line[0].rgb * gas.x + v.line[1].rgb * gas.y; }
  let l = gas.y * 0.4342945; let c = array<vec3f, 5>(vec3f(4.85, 0.20, 2.2), vec3f(5.88, 0.13, 3.0), vec3f(6.17, 0.13, 1.0), vec3f(6.28, 0.12, 0.6), vec3f(6.90, 0.15, 0.055)); var o = vec3f(0.0);
  for (var i = 0u; i < 5u; i++) { let x = (l - c[i].x) / c[i].y; o += v.line[i].rgb * (c[i].z * exp(-min(0.5 * x * x, 60.0))); } return o * gas.x;
}
fn thread_hidden(p: vec3f) -> bool { if (v.ahead.w > 2.5) { return false; } let d = p - v.eye.xyz; let L = length(d); let w = d / L; let b = dot(v.eye.xyz, w); let h = b * b - dot(v.eye.xyz, v.eye.xyz) + 1.0; if (h <= 0.0) { return false; } let t = -b - sqrt(h); return t > 0.0 && t < L * 0.99999; }
@vertex fn thread_corner(@builtin(vertex_index) corner: u32, @builtin(instance_index) piece: u32) -> ThreadOut {
  let m = u32(v.up.w); let i = piece / (m - 1u) * m + piece % (m - 1u); let p = points[i]; let q = points[i + 1u]; var o: ThreadOut;
  let c = curve_piece(CurveView(v.right.xyz, v.right.w, v.up.xyz, v.size.z, v.ahead.xyz, 1.0, v.size.xy, vec2f(0.0)), vec4f(p.at.xyz - v.eye.xyz, p.at.w), vec4f(q.at.xyz - v.eye.xyz, q.at.w));
  if (c.gain.x < 0.0 || thread_hidden(0.5 * (p.at.xyz + q.at.xyz))) { o.at = vec4f(2.0, 2.0, 0.0, 1.0); return o; }
  let way = c.b - c.a; let l = length(way); let along = select(vec2f(1.0, 0.0), way / max(l, 1e-6), l > 1e-4); let side = vec2f(-along.y, along.x); let w = 2.2 * max(c.wide.x, c.wide.y);
  let s = vec2f(f32(corner & 1u), f32((corner >> 1u) & 1u)) * 2.0 - 1.0; let at = select(c.a, c.b, s.x > 0.0) + along * (s.x * w) + side * (s.y * w);
  o.at = vec4f(at.x / v.size.x * 2.0 - 1.0, 1.0 - at.y / v.size.y * 2.0, 0.5, 1.0); o.ends = vec4f(c.a, c.b); o.wide = vec4f(c.wide, c.gain); o.a = thread_light(p.gas); o.b = thread_light(q.gas); return o;
}
@fragment fn thread_pixel(i: ThreadOut) -> @location(0) vec4f { let c = curve_column(CurvePiece(i.ends.xy, i.ends.zw, i.wide.xy, i.wide.zw), i.at.xy); return vec4f(c.x * i.a + c.y * i.b, 0.0); }
