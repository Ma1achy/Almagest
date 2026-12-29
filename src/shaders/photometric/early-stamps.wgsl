// The engine's galaxies on the web, as soft discs of their own light: web_view.py draw_galaxies and _stamps. Drawn `grow` times too large, which the view says.
struct View { eye: vec4f, right: vec4f, up: vec4f, ahead: vec4f, reach: vec4f, path: vec4f } // path: how far the eye goes while the shutter is open; width of a line, points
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
// Galaxies during a fast frame: each a line of its own light from where it stood when the shutter opened to where it closed (web_view.py draw_streaks and _lines). Along the line one over the distance runs
// evenly, so its light, even in time and falling with the square of the distance, is even too but for the fade.
struct Line { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) light: vec3f, @location(2) @interpolate(flat) long: vec3f }
@vertex fn vs_streak(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Line {
  let g = all[n]; let x = g.at.xyz - v.eye.xyz; let y = x - v.path.xyz; let near = v.reach.x; let foc = v.ahead.w; let wide = v.path.w; var o: Line;
  let a = vec3f(dot(v.right.xyz, x), -dot(v.up.xyz, x), dot(v.ahead.xyz, x)); let b = vec3f(dot(v.right.xyz, y), -dot(v.up.xyz, y), dot(v.ahead.xyz, y));
  // it goes out of sight when it is too near
  let t = select((a.z - near) / (a.z - b.z), 1., b.z > near); let c = a + t * (b - a);
  let p = foc * a.xy / a.z; let q = foc * c.xy / c.z; let long = length(q - p); let dir = select(vec2f(1., 0.), (q - p) / max(long, 1e-9), long > 1e-4);
  let u = select(-wide, long + wide, (i & 1u) == 1u); let w = select(-wide, wide, (i >> 1u) == 1u);
  o.at = vec2f(u, w); o.long = vec3f(long, 1. / a.z, 1. / c.z); o.light = g.light.rgb * v.reach.w * (1. / c.z - 1. / a.z) / max(a.z - b.z, 1e-6);
  let s = p + dir * u + vec2f(-dir.y, dir.x) * w; let seen = a.z > near && b.z < v.reach.y;
  o.pos = select(vec4f(2., 2., 2., 1.), vec4f(s / vec2f(v.right.w, v.up.w) * vec2f(2., -2.), 0., 1.), seen);
  return o;
}
@fragment fn fs_streak(i: Line) -> @location(0) vec4f {
  let wide = v.path.w; let long = max(i.long.x, .01 * wide); let z = 1. / mix(i.long.y, i.long.z, clamp(i.at.x / long, 0., 1.));
  let along = max(0., min(i.at.x + .5 * wide, long) - max(i.at.x - .5 * wide, 0.)) / (long * wide); let across = max(0., 1. - abs(i.at.y) / wide) / wide;
  return vec4f(i.light * along * across * exp(-(z / v.reach.z) * (z / v.reach.z)), 0.);
}
