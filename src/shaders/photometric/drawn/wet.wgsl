// #import common.wgsl
// What wet colour needs wherever it is laid: paper, its tooth, and noise that lies on the scene.
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(8) var paper: texture_2d<f32>;
@group(0) @binding(9) var lattice: texture_3d<f32>;
@group(0) @binding(11) var smooth_read: sampler;
const PAPER = vec3f(0.965, 0.955, 0.93);

fn mix4(a: u32, b: u32, c: u32, e: u32) -> u32 { return mix32(mix32(mix32(mix32(a) + b + 0x9e3779b9u) + c + 0x7f4a7c15u) + e + 0x94d049bbu); }
fn corner_at(s: u32, p: vec3i) -> f32 { return (f32(mix32(mix4(s, bitcast<u32>(p.x), bitcast<u32>(p.y), bitcast<u32>(p.z)))) + 0.5) / 4294967296.0; }
fn noise3(s: u32, p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = p - floor(p); let u = f * f * (3.0 - 2.0 * f); return 2.0 * mix(mix(mix(corner_at(s, i), corner_at(s, i + vec3i(1, 0, 0)), u.x), mix(corner_at(s, i + vec3i(0, 1, 0)), corner_at(s, i + vec3i(1, 1, 0)), u.x), u.y), mix(mix(corner_at(s, i + vec3i(0, 0, 1)), corner_at(s, i + vec3i(1, 0, 1)), u.x), mix(corner_at(s, i + vec3i(0, 1, 1)), corner_at(s, i + vec3i(1, 1, 1)), u.x), u.y), u.z) - 1.0; }
// Four smooth noises at once from a small lattice: for grain and blooms, where a coarse step does not show.
// Its own squares would show in a calm sky, so two are laid over each other, one turned.
fn quick(p: vec3f) -> vec4f { return 0.72 * lattice_at(p) + 0.72 * lattice_at(vec3f(0.36, 0.48, -0.8) * p.x + vec3f(-0.8, 0.6, 0.0) * p.y + vec3f(0.48, 0.64, 0.6) * p.z + 4.7).zwxy; }
fn lattice_at(p: vec3f) -> vec4f { let q = p - 0.5; let f = q - floor(q); return textureSampleLevel(lattice, smooth_read, (floor(q) + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0, 0.0) * 2.0 - 1.0; }

// Where this place of the page lies on its thing. w blends into the next coarser size, so that the pattern keeps its size on the page however near the eye comes.
const TURNED = mat3x3f(vec3f(0.36, 0.48, -0.8), vec3f(-0.8, 0.6, 0.0), vec3f(0.48, 0.64, 0.6));  // the noise's own axes lie across the galaxy's
fn place(p: vec2f) -> vec4f {
  let v = (p - vec2f(d.r0.w, d.r1.w)) / d.orig.w; let dir = d.r0.xyz * v.x + d.r1.xyz * v.y - d.r2.xyz; let eye = d.orig.xyz + d.r2.xyz * d.r2.w; let t = -eye.z / select(dir.z, 1e-9, abs(dir.z) < 1e-9);
  // Seen through a telescope the galaxy is far off: what counts is how much farther than its middle a ray meets the plane.
  if (t <= 1e-4 || t > 4.0 * d.hold.x) { let k = log2(d.orig.w / (1650.0 * d.touch.y)); let o = ceil(k); return vec4f(TURNED * normalize(dir) * 16.0 * exp2(o), o - k); }
  let k = log2(t * 1650.0 * d.touch.y / d.orig.w / 14.0); let o = floor(k); return vec4f(TURNED * (eye + dir * t) * 0.9 * exp2(-o), k - o);
}
fn on(s: u32, q: vec4f, k: f32) -> f32 { return mix(noise3(s, q.xyz * k), noise3(s, q.xyz * k * 0.5), q.w); }
fn on4(q: vec4f, k: f32, layer: f32) -> vec4f { let o = vec3f(7.3, 13.1, 3.7) * layer; return mix(quick(q.xyz * k + o), quick(q.xyz * k * 0.5 + o), q.w); }
fn weigh(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.55, 0.15)); }
fn tooth_at(p: vec2i) -> f32 { let n = vec2i(textureDimensions(paper)); return textureLoad(paper, ((p % n) + n) % n, 0).a; }
