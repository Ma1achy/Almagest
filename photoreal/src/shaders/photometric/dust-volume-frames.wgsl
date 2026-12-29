// #import ./dust-volume-rays.wgsl

// The views the kept frames of rays were traced from, as the two
// reconstructions (dust-volume-resolve.wgsl, dust-volume-fine.wgsl) read them.
struct Frame {
  m0: vec4f,    // rows: this view's axes in that frame's view, w = its offset
  m1: vec4f,
  m2: vec4f,
  cam: vec4f,   // focal px, cx, cy, axial shift
  cam2: vec4f,  // x = source-area ratio of this view to that one
  info: vec4f,  // x = ray pattern (dust-volume-rays.wgsl), y = slot of the ring, z = that frame's stored light to this frame's units
}
const FRAMES: u32 = 8u;
struct Resolve {
  cam: vec4f,   // this view: focal px, cx, cy, axial shift
  hist: vec4f,  // x = frames gathered, y = cap N of the running mean (0: none), z = clip width in sigmas (0: none), w = 1 the depths have a history
  kern: vec4f,  // x = narrow tent radius, y = wide Gaussian sigma (texels), z = samples below which the wide fill helps, w = reprojection spread (texels) that halves the cap
  fine: vec4f,  // full-resolution light: x = its scale (display gain), y = scale of the last frame's over it, z = tent radius (texels)
  ext: vec4f,   // xyz = extinction of the three bands per tau_V, w = 1: rays are parted into near and far
  fill: vec4f,  // y = 1: old rays follow the dust that shapes the light, 0: the light; x = frames the half-resolution planes gather when the full-resolution light is made (0: as hist.x)
  frame: array<Frame, FRAMES>, // newest first: 0 = this frame, 1 = the last (also when only 0 is gathered)
}
@group(0) @binding(0) var<uniform> u: Resolve;

fn place_of(w: u32) -> vec2f { return vec2f(f32(w >> 12u), f32(w & 4095u)) / 4096.0; }

// Place of ray s of a frame, in half-resolution texels.
fn ray_at(s: vec2i, code: u32, w: u32) -> vec2f { return dv_ray_texel(vec2<u32>(s), code) + dv_ray_part(code) * place_of(w); }

// A stored ray: tau and light at the display gain.
fn ray_light(x: vec4f) -> vec4f { return vec4f(x.x, x.yzw * x.yzw); }
// How far apart (texels) frame k saw the near and the far part of what this
// ray shows, against kern.w: rays that lie that far off say less.
fn trust(k: u32, p: vec2f, depth: f32, rel: f32) -> f32 {
  if (u.kern.w <= 0.0) { return 1.0; }
  let a = u.cam.w + depth;
  let s = length(previous(k, p, a / (1.0 + rel) - u.cam.w).xy - previous(k, p, a / max(1.0 - rel, 0.05) - u.cam.w).xy) / u.kern.w;
  return 1.0 / (1.0 + s * s);
}

fn log12(x: f32, lo: f32) -> f32 { return select(0.0, exp2(x / 102.0 + lo), x > 0.0); }

fn catmull(f: f32) -> vec4f {
  let g = f * f;
  let h = g * f;
  return vec4f(-0.5 * f + g - 0.5 * h, 1.0 - 2.5 * g + 1.5 * h, 0.5 * f + 2.0 * g - 1.5 * h, -0.5 * g + 0.5 * h);
}
// Half-resolution position in frame k of the point at axial depth t on this texel's ray; z = its axial depth there.
fn previous(k: u32, p: vec2f, t: f32) -> vec3f {
  let d = (2.0 * p - u.cam.yz) / u.cam.x;
  let v = vec4f(d * (u.cam.w + t), -t, 1.0);
  let g = u.frame[k];
  let q = vec3f(dot(g.m0, v), dot(g.m1, v), dot(g.m2, v));
  let a = g.cam.w - q.z;
  if (a <= 0.0) { return vec3f(-1e9); }
  return vec3f(0.5 * (g.cam.yz + g.cam.x * q.xy / a), -q.z);
}

