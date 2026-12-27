// source: cloud/cmb layer.py, sheets.py, cluster.py; cMpc
struct View {
  right: vec4f, down: vec4f, back: vec4f,
  slab_x: vec4f, slab_y: vec4f, slab_z: vec4f,
  eye: vec4f,
  size: vec4f,
  radii: vec4f,
  // Contrast, roughness, mean sky at the eye (K), share of the map.
  look: vec4f,
  march: vec4f,
  table: vec4f,
  motion: vec4f,
  cluster: vec4f,
  // dT/T of each unit of y in the three bands; w: half width of its map, radians.
  sz: vec4f,
  sheet: vec4f,
  smear: vec4f,
}
@group(0) @binding(0) var<uniform> v: View;
@group(0) @binding(1) var<storage, read> tables: array<vec4f>;
@group(0) @binding(2) var sky: texture_2d<f32>;
@group(0) @binding(3) var bend: texture_2d<f32>;
@group(0) @binding(4) var spin: texture_2d<f32>;
@group(0) @binding(5) var fine: texture_2d<f32>;
@group(0) @binding(6) var hot: texture_2d<f32>;
@group(0) @binding(7) var baked: texture_3d<f32>;
@group(0) @binding(8) var plane: texture_storage_2d<rgba32float, write>;

const PI = 3.14159265;
const LIGHTS = 4096u;
const SCALED = vec3f(1. / 1024., 1. / 64., 1. / 16.);

fn ring_at(d: vec3f, n: f32) -> vec2f {
  let th = atan2(length(d.xy), d.z);
  return vec2f(n - 1. - (th * (n + .5) / PI - .75), fract(atan2(d.y, d.x) / (2. * PI)) * 2. * n);
}
fn over(at: vec2i, n: i32) -> vec2i {
  var p = at;
  if (p.x < 0) { p = vec2i(-1 - p.x, p.y + n); } else if (p.x >= n) { p = vec2i(2 * n - 1 - p.x, p.y + n); }
  return vec2i(((p.y % (2 * n)) + 2 * n) % (2 * n), p.x);
}
fn cubic(f: f32) -> vec4f {
  let g = f * f; let h = g * f;
  return vec4f(-.5 * h + g - .5 * f, 1.5 * h - 2.5 * g + 1., -1.5 * h + 2. * g + .5 * f, .5 * h - .5 * g);
}
fn bent(d: vec3f) -> vec3f {
  if (v.table.z == 0.) { return d; }
  let n = i32(textureDimensions(bend).y); let at = ring_at(d, f32(n)); let i = vec2i(floor(at)); let f = at - floor(at);
  let a = mix(mix(textureLoad(bend, over(i, n), 0), textureLoad(bend, over(i + vec2i(0, 1), n), 0), f.y),
    mix(textureLoad(bend, over(i + vec2i(1, 0), n), 0), textureLoad(bend, over(i + vec2i(1, 1), n), 0), f.y), f.x).xy;
  let s = max(length(d.xy), 1e-5); let c = d.xy / s;
  return normalize(d + a.x * vec3f(d.z * c, -s) + a.y * vec3f(-c.y, c.x, 0.));
}
fn whole(d: vec3f) -> f32 {
  let n = i32(textureDimensions(sky).y); let at = ring_at(d, f32(n)); let i = vec2i(floor(at)); let f = at - floor(at);
  let a = cubic(f.x); let b = cubic(f.y);
  var t = 0.;
  for (var r = 0; r < 4; r++) { for (var c = 0; c < 4; c++) { t += a[r] * b[c] * textureLoad(sky, over(i + vec2i(r, c) - 1, n), 0).x; } }
  return t / 1024.;
}
fn on_patch(d: vec3f) -> vec3f {
  let z = dot(d, v.slab_z.xyz); let n = vec2f(textureDimensions(fine));
  if (v.table.w == 0. || z <= 0.) { return vec3f(0.); }
  let step = 16. * PI / 180. / 960.;
  let p = vec2f(dot(d, v.slab_x.xyz), -dot(d, v.slab_y.xyz)) / z / step + n * .5 - .5;
  let m = min(min(p.x, n.x - 1. - p.x), min(p.y, n.y - 1. - p.y));
  return vec3f(p, smoothstep(4., 24., m));
}
fn patch_read(p: vec2f) -> vec4f {
  let n = vec2i(textureDimensions(fine)) - 1; let i = vec2i(floor(p)); let a = cubic(fract(p.x)); let b = cubic(fract(p.y));
  var t = vec4f(0.);
  for (var r = 0; r < 4; r++) { for (var c = 0; c < 4; c++) { t += b[r] * a[c] * textureLoad(fine, clamp(i + vec2i(c, r) - 1, vec2i(0), n), 0); } }
  return t;
}
fn ripple(d: vec3f) -> f32 {
  let b = bent(d); let p = on_patch(b);
  if (p.z >= 1.) { return patch_read(p.xy).x / 1024.; }
  return mix(whole(b), patch_read(p.xy).x / 1024., p.z);
}
fn cluster(d: vec3f) -> vec2f {
  let c = v.cluster.xyz; let z = dot(d, c);
  if (v.cluster.w == 0. || z <= 0.) { return vec2f(0.); }
  let e = normalize(cross(vec3f(0., 0., 1.), c)); let n = vec2f(textureDimensions(hot));
  let p = vec2f(dot(d, e), -dot(d, cross(c, e))) / z / v.sz.w * n.x * .5 + n * .5 - .5;
  if (any(p < vec2f(0.)) || any(p > n - 1.)) { return vec2f(0.); }
  let i = vec2i(p); let f = fract(p); let l = vec2i(n) - 1;
  let m = min(min(p.x, n.x - 1. - p.x), min(p.y, n.y - 1. - p.y));
  return smoothstep(0., 40., m) / 1024. * mix(mix(textureLoad(hot, i, 0), textureLoad(hot, min(i + vec2i(1, 0), l), 0), f.x),
    mix(textureLoad(hot, min(i + vec2i(0, 1), l), 0), textureLoad(hot, min(i + 1, l), 0), f.x), f.y).xy;
}
fn light(T: f32) -> vec3f {
  let q = clamp((log(T) - v.table.x) / v.table.y, 0., f32(LIGHTS) - 1.001); let i = u32(q);
  return exp(mix(tables[i].xyz, tables[i + 1u].xyz, q - f32(i)));
}
fn opacity(rho: f32) -> f32 {
  let n = arrayLength(&tables) - LIGHTS;
  let e = clamp((rho - v.radii.y) / v.radii.z, 0., f32(4u * n) - 1.001); let i = u32(e); let j = i + 1u;
  return exp(mix(tables[LIGHTS + i / 4u][i % 4u], tables[LIGHTS + j / 4u][j % 4u], e - f32(i)));
}
fn field_at(u: vec3f) -> vec3f {
  let n = vec3f(textureDimensions(baked));
  let m = min(min(u.x, n.x - 1. - u.x) / (.06 * n.x), min(u.y, n.y - 1. - u.y) / (.06 * n.y));
  if (m <= 0. || v.march.w == 0.) { return vec3f(0.); }
  let c = clamp(floor(u + .5), vec3f(1.), n - 2.); let f = clamp(u - c, vec3f(-.5), vec3f(.5));
  let w = array<vec3f, 3>(.5 * (.5 - f) * (.5 - f), .75 - f * f, .5 * (.5 + f) * (.5 + f));
  var o = vec3f(0.);
  for (var z = 0; z < 3; z++) { for (var y = 0; y < 3; y++) { for (var x = 0; x < 3; x++) {
    o += w[x].x * w[y].y * w[z].z * textureLoad(baked, vec3i(c) + vec3i(x, y, z) - 1, 0).xyz;
  } } }
  let k = min(m, 1.);
  return o * SCALED * k * k * (3. - 2. * k);
}
fn layer(d: vec3f) -> vec3f {
  let cam = vec3f(v.slab_x.w, v.slab_y.w, v.slab_z.w); let rs = v.eye.w; let rlo = v.radii.x;
  let rhi = rlo + v.size.w * f32(textureDimensions(baked).z - 1u);
  let b = dot(cam, d); let far = length(cam);
  var s = 0.;
  if (far < rlo) { let h2 = (rlo - far) * (rlo + far); s = h2 / (b + sqrt(b * b + h2)); }
  var left = 1.; var last = 0.; var have = false; var mid = s; var sum = vec3f(0.);
  let g = v.look.x * v.look.y;
  for (var it = 0; it < 1500; it++) {
    var p = cam + s * d; var rho = length(p); let q = dot(p, d);
    if (rho < rlo - 1. && q <= 0.) {
      s += -q + sqrt(max(q * q + (rlo - rho) * (rlo + rho), 0.)) + .01; have = false; continue;
    }
    let step = min(v.march.x, v.march.y / opacity(rho) + .02); let m = s + .5 * step;
    p = cam + m * d; rho = length(p);
    var o = vec3f(0.);
    if (p.z > 0.) { let f = rs / p.z; o = field_at(vec3f((p.xy * f + v.size.xy) / v.size.z, (min(rho, rhi) - rlo) / v.size.w)); }
    let k = opacity(rho) * exp(min(g * o.y, 8.) - .5 * g * g * v.radii.w);
    var dop = 0.; if (have) { dop = (o.z - last) / (m - mid); }
    last = o.z; mid = m; have = true;
    var th = v.look.x * (o.x - dop); th = th / sqrt(1. + (th / .38) * (th / .38));
    let a = 1. - exp(-k * step);
    sum += left * a * light(v.look.z * (1. + th));
    left *= 1. - a; s += step;
    if (left < v.march.z || rho > rhi + 400.) { break; }
  }
  return sum / max(1. - left, 1e-6);
}
fn from_home(d: vec3f) -> vec3f {
  let b = dot(d, v.eye.xyz); let far = length(v.eye.xyz); let h2 = (v.eye.w - far) * (v.eye.w + far);
  return normalize(v.eye.xyz + d * (-b + sqrt(max(b * b + h2, 0.))));
}
fn soft(t: f32) -> f32 { return t / sqrt(1. + (t / .9) * (t / .9)); }
fn way(p: vec2f) -> vec3f { return normalize((p.x - v.down.w) / v.right.w * v.right.xyz + (p.y - v.back.w) / v.right.w * v.down.xyz - v.back.xyz); }

@compute @workgroup_size(8, 8)
fn cs_plane(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2u(id.x, id.y + u32(v.sheet.w)); let n = textureDimensions(plane);
  if (any(at >= n)) { return; }
  let d = way(vec2f(at) + .5);
  var sum = vec3f(0.);
  if (v.look.w > 0.) {
    let seen = from_home(d); var t = v.look.x * ripple(seen);
    if (v.look.x > 1.) { t = soft(t); }
    let moved = sqrt(1. - v.motion.w * v.motion.w) / (1. - v.motion.w * dot(d, v.motion.xyz));
    let c = cluster(d); let T = v.look.z * moved * (1. + t);
    if (any(c != vec2f(0.))) { let f = 1. + v.look.x * (c.x * v.sz.xyz - c.y); sum = v.look.w * vec3f(light(T * max(f.x, .01)).x, light(T * max(f.y, .01)).y, light(T * max(f.z, .01)).z); }
    else { sum = v.look.w * light(T); }
  }
  if (v.look.w < 1.) { sum += (1. - v.look.w) * layer(vec3f(dot(d, v.slab_x.xyz), dot(d, v.slab_y.xyz), dot(d, v.slab_z.xyz))); }
  textureStore(plane, at, vec4f(sum, 1.));
}

@group(0) @binding(9) var grain: texture_2d<f32>;
@vertex fn vs_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2. - 1., 1. - f32(i & 2u) * 2., 0., 1.); }

fn scale_colour(value: f32) -> vec3f {
  let st = array<vec3f, 9>(vec3f(.02, .04, .20), vec3f(.05, .20, .52), vec3f(.18, .47, .76), vec3f(.56, .77, .88), vec3f(.97, .94, .86), vec3f(.98, .74, .42), vec3f(.91, .42, .15), vec3f(.67, .13, .08), vec3f(.30, .02, .05));
  let u = (clamp(value, -1., 1.) + 1.) * 4.; let i = min(u32(u), 7u); let g = u - f32(i);
  return mix(st[i], st[i + 1u], g * g * (3. - 2. * g) * .35 + g * .65);
}
fn sheet_way(p: vec2f) -> vec4f {
  if (v.sheet.z == 0.) { return vec4f(way(p), 1.); }
  let size = v.smear.w * vec2f(1., .5); let mid = vec2f(v.down.w, v.back.w);
  let q = (p - mid) / size.x * 2. * 1.01 * vec2f(1., -2.);
  let t = asin(clamp(q.y, -1., 1.)); let lat = asin(clamp((2. * t + sin(2. * t)) / PI, -1., 1.));
  let lon = clamp(-PI * q.x / max(cos(t), 1e-6), -PI, PI);
  return vec4f(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat), clamp((1. - length(q)) * size.x / 2., 0., 1.));
}
fn polarised(p: vec2f) -> vec2f {
  let d = sheet_way(p).xyz; let on = on_patch(d); var q = vec2f(0.); var east = vec3f(0.);
  if (on.z > .5) { q = patch_read(on.xy).yz; east = v.slab_x.xyz; }
  else {
    let n = i32(textureDimensions(spin).y); let at = ring_at(d, f32(n)); let i = vec2i(floor(at)); let f = at - floor(at);
    q = mix(mix(textureLoad(spin, over(i, n), 0), textureLoad(spin, over(i + vec2i(0, 1), n), 0), f.y), mix(textureLoad(spin, over(i + vec2i(1, 0), n), 0), textureLoad(spin, over(i + vec2i(1, 1), n), 0), f.y), f.x).xy;
    east = vec3f(-d.y, d.x, 0.) / max(length(d.xy), 1e-5);
  }
  let r = normalize(sheet_way(p + vec2f(.5, 0.)).xyz - sheet_way(p - vec2f(.5, 0.)).xyz); let north = cross(d, east);
  let a = 2. * atan2(dot(r, north), dot(r, east));
  let turned = vec2f(q.x * cos(a) + q.y * sin(a), -q.x * sin(a) + q.y * cos(a)) / 65536.;
  let up = sheet_way(p - vec2f(0., .5)).xyz - sheet_way(p + vec2f(0., .5)).xyz;
  return vec2f(turned.x, turned.y * sign(dot(cross(d, r), up)));
}
fn smeared(p: vec2f) -> f32 {
  let n = textureDimensions(grain); var t = 0.; var sum = 0.;
  for (var side = -1.; side < 2.; side += 2.) {
    var at = p; var was = vec2f(0.);
    for (var q = 0.; q < v.smear.z; q += 1.) {
      let g = 1. - q / v.smear.z; let s = polarised(at); let a = .5 * atan2(s.y, s.x); var d = vec2f(cos(a), -sin(a));
      t += g * textureLoad(grain, vec2u(at) % n, 0).x; sum += g;
      if (q == 0.) { d *= side; } else if (dot(d, was) < 0.) { d = -d; }
      at = max(at + d, vec2f(0.)); was = d;
    }
  }
  return (t / sum - v.smear.x) / v.smear.y;
}
@fragment fn fs_sheet(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let w = sheet_way(pos.xy); let back = vec3f(.028, .03, .036);
  if (w.w == 0.) { return vec4f(back, 1.); }
  let c = cluster(w.xyz);
  let t = (ripple(w.xyz) + c.x * v.sz.y - c.y) * 2725500.;
  var rgb = scale_colour(t / v.sheet.x);
  if (v.sheet.y > 0.) {
    let s = clamp(length(polarised(pos.xy)) * 2725500. / 11., 0., 1.);
    if (s > .02) { let x = smeared(pos.xy); rgb = clamp(rgb * (1. + .16 * s * x) + .02 * s * x, vec3f(0.), vec3f(1.)); }
  }
  return vec4f(mix(back, rgb, w.w), 1.);
}
