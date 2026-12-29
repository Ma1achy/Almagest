// The engine's galaxies on the web, as soft discs of their own light: web_view.py draw_galaxies and _stamps. Drawn `grow` times too large, which the view says.
struct View { eye: vec4f, right: vec4f, up: vec4f, ahead: vec4f, reach: vec4f, spare: vec4f }
struct One { at: vec4f, axis: vec4f, light: vec4f } // place and half-light radius, Mpc; spin axis and flatness; light
@group(0) @binding(0) var<uniform> v: View;
@group(0) @binding(1) var<storage, read> all: array<One>;
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) light: vec3f, @location(2) @interpolate(flat) size: vec2f }
@vertex fn vs_stamp(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Out {
  let g = all[n]; let x = g.at.xyz - v.eye.xyz; let z = dot(v.ahead.xyz, x); var o: Out;
  let foc = v.ahead.w; let size = max(foc * g.at.w / z * v.eye.w, .55);
  // the long axis is the line of nodes: across the sight line and the galaxy's axis
  let node = cross(x, g.axis.xyz); var a = vec2f(dot(node, v.right.xyz), -dot(node, v.up.xyz)); a = select(vec2f(1., 0.), normalize(a), dot(a, a) > 1e-12);
  let face = abs(dot(normalize(x), g.axis.xyz)); let q = max(max(face, .25), min(.5 / size, 1.));
  let corner = vec2f(f32(i & 1u), f32(i >> 1u)) * 2. - 1.; let r = min(5. * size + 2., 400.);
  let at = vec2f(v.right.w, v.up.w) / 2. + foc * vec2f(dot(v.right.xyz, x), -dot(v.up.xyz, x)) / z; let p = at + corner * r;
  o.uv = vec2f(dot(corner * r, a), dot(corner * r, vec2f(-a.y, a.x))); o.size = vec2f(size, q);
  // all of its light within the disc: the integral of its profile is 1.968 size^2 q
  o.light = g.light.rgb * v.reach.w / (z * z) * exp(-(z / v.reach.z) * (z / v.reach.z)) / (1.968 * size * size * q);
  let seen = z > v.reach.x && z < v.reach.y;
  o.pos = select(vec4f(2., 2., 2., 1.), vec4f(p / vec2f(v.right.w, v.up.w) * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), seen);
  return o;
}
@fragment fn fs_stamp(i: Out) -> @location(0) vec4f {
  let u = i.uv / vec2f(1., i.size.y);
  return vec4f(i.light * exp(-1.68 * sqrt(dot(u, u) / (i.size.x * i.size.x) + .12)), 0.);
}
