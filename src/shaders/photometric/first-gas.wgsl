// Gas lit from inside, by line from cloud/early-universe glow_view.py (_gas, _march) and noise.py: which gas the first light has cleared, its skin, and the neutral fog around. Box units.
struct View {
  eye: vec4f,                       // w: steps
  right: vec4f, up: vec4f, ahead: vec4f, // w: width and height of the picture, half width at distance one
  source: vec4f,                    // w: seed
  threads: vec4f,                   // strength and scale of the finer threads, farthest distance, width of the skin
  ionised: vec4f, neutral: vec4f, rim: vec4f, dims: vec4f, // light and dimming; w: first row made now, exposure, ...
}
@group(0) @binding(0) var<uniform> v: View;
@group(0) @binding(1) var<storage, read> gas: array<f32>;
@group(0) @binding(2) var<storage, read> front: array<f32>;
@group(0) @binding(3) var picture: texture_storage_2d<rgba16float, write>;
const N = 200; const NA = 128; const NB = 256;

fn hash(p: vec3i, s: i32) -> u32 {
  var h = u32(p.x) * 374761393u + u32(p.y) * 668265263u + u32(p.z) * 2147483647u + u32(s) * 1274126177u;
  h = (h ^ (h >> 13u)) * 1274126177u; h = (h ^ (h >> 16u)) * 2246822519u; return h ^ (h >> 13u);
}
fn slope(h0: u32, p: vec3f) -> f32 {
  let h = h0 & 15u; let u = select(p.y, p.x, h < 8u); let w = select(select(p.z, p.x, h == 12u || h == 14u), p.y, h < 4u);
  return select(-u, u, (h & 1u) == 0u) + select(-w, w, (h & 2u) == 0u);
}
fn perlin(p: vec3f, s: i32) -> f32 {
  let i = vec3i(floor(p)); let f = p - floor(p); let u = f * f * f * (f * (f * 6. - 15.) + 10.); var t = 0.;
  for (var c = 0; c < 8; c++) { let o = vec3i(c & 1, (c >> 1) & 1, c >> 2); let w = mix(1. - u, u, vec3f(o)); t += w.x * w.y * w.z * slope(hash(i + o, s), f - vec3f(o)); }
  return t;
}
fn turn(p: vec3f) -> vec3f { return vec3f(1.6 * p.y + 1.2 * p.z + 7.1, -1.6 * p.x + .72 * p.y - .96 * p.z + 3.7, -1.2 * p.x - .96 * p.y + 1.28 * p.z + 1.3); }
fn fbm(q: vec3f, s: i32, octaves: f32, gain: f32) -> f32 {
  var p = q; var a = 1.; var t = 0.; var w = 0.;
  for (var o = 0; o < i32(ceil(octaves)); o++) { t += a * min(1., octaves - f32(o)) * perlin(p, s + o); w += a * a * .075; p = turn(p); a *= gain; }
  return t / sqrt(w);
}
fn ridge(q: vec3f, s: i32, octaves: f32, gain: f32) -> f32 {
  var p = q; var a = 1.; var t = 0.; var w = 0.; var c = 1.;
  for (var o = 0; o < i32(ceil(octaves)); o++) { var r = 1. - min(1., abs(perlin(p, s + o)) * 2.2); r = r * r * c; t += a * min(1., octaves - f32(o)) * r; w += a; c = min(1., r * 1.8); p = turn(p); a *= gain; }
  return t / w;
}
fn at(p: vec3i) -> f32 { return gas[u32((p.x * N + p.y) * N + p.z)]; }
fn density(p: vec3f, octaves: f32) -> f32 {
  let q = clamp(p * f32(N) - .5, vec3f(0.), vec3f(f32(N) - 1.001)); let i = vec3i(q); let f = q - vec3f(i);
  let d = mix(mix(mix(at(i), at(i + vec3i(1, 0, 0)), f.x), mix(at(i + vec3i(0, 1, 0)), at(i + vec3i(1, 1, 0)), f.x), f.y), mix(mix(at(i + vec3i(0, 0, 1)), at(i + vec3i(1, 0, 1)), f.x), mix(at(i + vec3i(0, 1, 1)), at(i + vec3i(1, 1, 1)), f.x), f.y), f.z);
  let k = v.threads.y; let s = i32(v.source.w); let t = ridge(p * k * 1.6, s + 30, octaves, .62);
  return d * exp(v.threads.x * fbm(p * k, s, octaves, .6) - .5 * v.threads.x * v.threads.x) * (.45 + 2.2 * t * t);
}
fn reach(r: vec3f, l: f32) -> f32 {
  let a = (1. - r.z / l) * .5 * f32(NA) - .5; let b = fract(atan2(r.y, r.x) / 6.28318531) * f32(NB) - .5; let i = vec2i(floor(vec2f(a, b))); let f = vec2f(a, b) - floor(vec2f(a, b)); var t = 0.;
  for (var q = 0; q < 4; q++) { let o = vec2i(q & 1, q >> 1); let w = mix(1. - f, f, vec2f(o)); t += w.x * w.y * front[u32(clamp(i.x + o.x, 0, NA - 1) * NB + ((i.y + o.y + NB) % NB))]; }
  return t;
}
@compute @workgroup_size(8, 8)
fn cs_gas(@builtin(global_invocation_id) id0: vec3u) {
  let id = vec2u(id0.x, id0.y + u32(v.ionised.w)); let size = textureDimensions(picture); if (any(id >= size)) { return; }
  let tan = v.ahead.w; let p = (vec2f(id) + .5) / vec2f(size);
  let d = normalize(v.ahead.xyz + (2. * p.x - 1.) * tan * v.right.xyz + (1. - 2. * p.y) * tan * f32(size.y) / f32(size.x) * v.up.xyz);
  var t0 = 0.; var t1 = v.threads.z;
  for (var a = 0; a < 3; a++) { if (abs(d[a]) > 1e-9) { let e = (.004 - v.eye[a]) / d[a]; let f = (.996 - v.eye[a]) / d[a]; t0 = max(t0, min(e, f)); t1 = min(t1, max(e, f)); } }
  if (t1 <= t0) { textureStore(picture, id, vec4f(0., 0., 0., 1.)); return; }
  let steps = u32(v.eye.w); let dt = (t1 - t0) / f32(steps); let start = f32(hash(vec3i(vec2i(id), 0), 7)) / 4294967296.;
  var left = vec3f(1.); var sum = vec3f(0.);
  for (var i = 0u; i < steps; i++) {
    let t = t0 + (f32(i) + start) * dt; let x = v.eye.xyz + t * d; let foot = max(2. * t * tan / f32(size.x), .35 * dt);
    let n = density(x, clamp(log2(1. / max(v.threads.y, 1.) / foot) - .3, 1.5, 7.));
    let r = x - v.source.xyz; let l = length(r) + 1e-9; let f = reach(r, l);
    var clear = 1. / (1. + exp(clamp((l - f) / (v.threads.w * f + 1e-6), -40., 40.))); if (l > .985 * f && f > 1.5) { clear = 1.; }
    let skin = clear * (1. - clear) * 4.; let e = 8. * min(x, 1. - x); let edge = min(1., min(e.x, min(e.y, e.z)));
    let glow = (v.ionised.xyz * n * n * clear + v.neutral.xyz * n * (1. - clear) + v.rim.xyz * n * skin) * edge;
    sum += left * glow * dt; left *= exp(-v.dims.xyz * n * (1. - clear) * edge * dt);
  }
  textureStore(picture, id, vec4f(sum, dot(left, vec3f(1. / 3.))));
}

@group(1) @binding(0) var made: texture_2d<f32>;
@group(1) @binding(1) var<uniform> tone: vec4f; // width, height, exposure
@vertex fn vs_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2. - 1., 1. - f32(i & 2u) * 2., 0., 1.); }
@fragment fn fs_gas(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let n = vec2i(textureDimensions(made)); let p = pos.xy / tone.xy * vec2f(n) - .5; let i = vec2i(floor(p)); let f = p - floor(p); let top = n - 1;
  let a = mix(textureLoad(made, clamp(i, vec2i(0), top), 0), textureLoad(made, clamp(i + vec2i(1, 0), vec2i(0), top), 0), f.x); let b = mix(textureLoad(made, clamp(i + vec2i(0, 1), vec2i(0), top), 0), textureLoad(made, clamp(i + 1, vec2i(0), top), 0), f.x);
  var rgb = mix(a, b, f.y).rgb; let y = dot(rgb, vec3f(.21, .72, .07)); rgb = max(y + (rgb - y) * 1.35, vec3f(0.));
  rgb = (rgb * .93 + .07 * max(rgb.x, max(rgb.y, rgb.z))) * tone.z;
  let q = clamp(1. - exp(-rgb * (1. + .35 * rgb) / (1. + .15 * rgb)), vec3f(0.), vec3f(1.));
  return vec4f(select(1.055 * pow(q, vec3f(1. / 2.4)) - .055, 12.92 * q, q <= vec3f(.0031308)), 1.);
}
