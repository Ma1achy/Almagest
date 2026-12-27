// #import ../shaders/early-noise.wgsl
// Gas lit from inside, up to three marches in one picture, by line from cloud/early-universe glow_view.py (_gas, _march) (noise: early-noise.wgsl): which gas the first light has cleared, its skin, and the neutral fog around. Box units.
struct View {
  eye: vec4f,                       // w: steps
  right: vec4f, up: vec4f, ahead: vec4f, // w: width and height of the picture, half width at distance one
  source: vec4f,                    // w: seed
  threads: vec4f,                   // strength and scale of the finer threads, farthest distance, width of the skin
  cloud: vec4f,                     // gas round the source: strength, width, steepness; w: radius of a swept shell
  more: vec4f,                      // strength of that shell; how far out the glow falls off, 0: nowhere; reach of the light, the same every way, 0: by `front`; first row made now
  ionised: vec4f, neutral: vec4f, rim: vec4f, dims: vec4f, // light and dimming; w: cells of the block each way; share of this march in the picture; how much of the block's gas counts; -
}
@group(0) @binding(0) var<uniform> marches: array<View, 3>;
@group(0) @binding(1) var<storage, read> gas: array<f32>;
@group(0) @binding(2) var<storage, read> front: array<f32>;
@group(0) @binding(3) var picture: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var behind: texture_2d<f32>;              // galaxies far behind, or one empty point
var<private> v: View; var<private> N: i32;
const NA = 128; const NB = 256;

fn at(p: vec3i) -> f32 { return gas[u32((p.x * N + p.y) * N + p.z)]; }
fn density(p: vec3f, octaves: f32) -> f32 {
  let q = clamp(p * f32(N) - .5, vec3f(0.), vec3f(f32(N) - 1.001)); let i = vec3i(q); let f = q - vec3f(i);
  var d = mix(mix(mix(at(i), at(i + vec3i(1, 0, 0)), f.x), mix(at(i + vec3i(0, 1, 0)), at(i + vec3i(1, 1, 0)), f.x), f.y), mix(mix(at(i + vec3i(0, 0, 1)), at(i + vec3i(1, 0, 1)), f.x), mix(at(i + vec3i(0, 1, 1)), at(i + vec3i(1, 1, 1)), f.x), f.y), f.z);
  d *= v.rim.w;
  if (v.cloud.x > 0.) {
    let r = length(p - v.source.xyz); d += v.cloud.x / pow(1. + (r / v.cloud.y) * (r / v.cloud.y), v.cloud.z);
    if (v.cloud.w > 0.) { let c = r / v.cloud.w; d *= 1. - .85 * exp(-pow(c, 6.)); let e = (r - v.cloud.w) / (.1 * v.cloud.w); d += v.more.x * exp(-e * e); }
  }
  let k = v.threads.y; let s = i32(v.source.w); let t = ridge(p * k * 1.6, s + 30, octaves, .62);
  return d * exp(v.threads.x * fbm(p * k, s, octaves, .6) - .5 * v.threads.x * v.threads.x) * (.45 + 2.2 * t * t);
}
fn reach(r: vec3f, l: f32) -> f32 {
  let a = (1. - r.z / l) * .5 * f32(NA) - .5; let b = fract(atan2(r.y, r.x) / 6.28318531) * f32(NB) - .5; let i = vec2i(floor(vec2f(a, b))); let f = vec2f(a, b) - floor(vec2f(a, b)); var t = 0.;
  for (var q = 0; q < 4; q++) { let o = vec2i(q & 1, q >> 1); let w = mix(1. - f, f, vec2f(o)); t += w.x * w.y * front[u32(clamp(i.x + o.x, 0, NA - 1) * NB + ((i.y + o.y + NB) % NB))]; }
  return t;
}
// One march: light, and the share of what lies behind that comes through.
fn marched(id: vec2u, size: vec2u) -> vec4f {
  N = i32(v.ionised.w); let tan = v.ahead.w; let p = (vec2f(id) + .5) / vec2f(size);
  let d = normalize(v.ahead.xyz + (2. * p.x - 1.) * tan * v.right.xyz + (1. - 2. * p.y) * tan * f32(size.y) / f32(size.x) * v.up.xyz);
  var t0 = 0.; var t1 = v.threads.z;
  for (var a = 0; a < 3; a++) { if (abs(d[a]) > 1e-9) { let e = (.004 - v.eye[a]) / d[a]; let f = (.996 - v.eye[a]) / d[a]; t0 = max(t0, min(e, f)); t1 = min(t1, max(e, f)); } }
  if (t1 <= t0) { return vec4f(0., 0., 0., 1.); }
  let steps = u32(v.eye.w); let dt = (t1 - t0) / f32(steps); let start = f32(hash(vec3i(vec2i(id), 0), 7)) / 4294967296.;
  var left = vec3f(1.); var sum = vec3f(0.);
  for (var i = 0u; i < steps; i++) {
    let t = t0 + (f32(i) + start) * dt; let x = v.eye.xyz + t * d; let foot = max(2. * t * tan / f32(size.x), .35 * dt);
    let n = density(x, clamp(log2(1. / max(v.threads.y, 1.) / foot) - .3, 1.5, 7.));
    let r = x - v.source.xyz; let l = length(r) + 1e-9; var f = v.more.z; if (f <= 0.) { f = reach(r, l); }
    var clear = 1. / (1. + exp(clamp((l - f) / (v.threads.w * f + 1e-6), -40., 40.))); if (l > .985 * f && f > 1.5) { clear = 1.; }
    let skin = clear * (1. - clear) * 4.; let e = 8. * min(x, 1. - x); let edge = min(1., min(e.x, min(e.y, e.z))); var fall = 1.; if (v.more.y > 0.) { fall = 1. / (1. + (l / v.more.y) * (l / v.more.y)); }
    let glow = (v.ionised.xyz * n * n * clear * fall + v.neutral.xyz * n * (1. - clear) + v.rim.xyz * n * skin) * edge;
    sum += left * glow * dt; left *= exp(-v.dims.xyz * n * (1. - clear) * edge * dt);
  }
  return vec4f(sum, dot(left, vec3f(1. / 3.)));
}
@compute @workgroup_size(8, 8)
fn cs_gas(@builtin(global_invocation_id) id0: vec3u) {
  let id = vec2u(id0.x, id0.y + u32(marches[0].more.w)); let size = textureDimensions(picture); if (any(id >= size)) { return; }
  var sum = vec4f(0., 0., 0., 1.);
  for (var m = 0; m < 3; m++) { v = marches[m]; if (v.neutral.w > 0.) { let c = marched(id, size); sum = vec4f(sum.rgb + v.neutral.w * c.rgb, sum.a * c.a); } }
  if (all(textureDimensions(behind) == size)) { sum += vec4f(textureLoad(behind, id, 0).rgb, 0.); }
  textureStore(picture, id, sum);
}
