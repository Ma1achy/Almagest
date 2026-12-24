// #import common.wgsl
// Watercolour: the recipe of wash() in src/photometric/drawn/paint.ts. Transparent layers over bare paper, light to dark; the edge of a layer is a line of equal
// darkness of the picture, shaken by noise that lies on the galaxy's plane, or on the sky where a ray misses it. d.touch.y: pixels a unit; d.touch.w: 1 with pencil lines.
@group(0) @binding(0) var<uniform> d: Drawn;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(4) var soft: texture_2d<f32>;
@group(0) @binding(5) var wide: texture_2d<f32>;
@group(0) @binding(6) var<storage, read_write> dark_out: array<vec2f>;
@group(0) @binding(7) var<storage, read> dark_in: array<vec2f>;  // darkness shaken, and as it is
@group(0) @binding(8) var paper: texture_2d<f32>;
@group(0) @binding(9) var lattice: texture_3d<f32>;
@group(0) @binding(10) var lines: texture_2d<f32>;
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
// The wash was laid by eye beside the pencil line, not into it.
fn beside(p: vec2f) -> vec2f { return p + d.touch.w * d.touch.y * (vec2f(3.0, -2.0) + 5.0 * vec2f(noise3(61u, vec3f(p / (120.0 * d.touch.y), 0.0)), noise3(62u, vec3f(p / (120.0 * d.touch.y), 0.0)))); }
fn dark(c: vec3f) -> vec3f { return max(vec3f(0.0), -log(max(vec3f(0.018, 0.025, 0.03), c) / PAPER)); }
fn weigh(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.55, 0.15)); }

@compute @workgroup_size(8, 8)
fn darkness(@builtin(global_invocation_id) id: vec3u) {
  let w = u32(d.page.x); if (any(vec2f(id.xy) >= d.page.xy)) { return; } let p = vec2f(id.xy) + 0.5; let q = place(p);
  let plain = weigh(dark(textureSampleLevel(soft, smooth_read, beside(p) / d.page.xy, 0.0).rgb)) * mix(1.0, 0.62, d.touch.w); dark_out[id.y * w + id.x] = vec2f(plain * (1.0 + 0.2 * on(73u, q, 2.1) + 0.035 * on(74u, q, 5.0)), plain);
}
fn at(p: vec2i) -> vec2f { let q = clamp(p, vec2i(0), vec2i(d.page.xy) - 1); return dark_in[u32(q.y) * u32(d.page.x) + u32(q.x)]; }
fn tooth_at(p: vec2i) -> f32 { let n = vec2i(textureDimensions(paper)); return textureLoad(paper, ((p % n) + n) % n, 0).a; }

@vertex fn vs_wash(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs_wash(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy); let here = at(p); let e = vec2f(at(p + vec2i(1, 0)).x - at(p - vec2i(1, 0)).x, at(p + vec2i(0, 1)).x - at(p - vec2i(0, 1)).x); let g = length(e) * 0.5 * d.touch.y;
  let far = i32(max(2.0, 2.0 * d.touch.y)); let g0 = length(vec2f(at(p + vec2i(far, 0)).y - at(p - vec2i(far, 0)).y, at(p + vec2i(0, far)).y - at(p - vec2i(0, far)).y)) * d.touch.y / (2.0 * f32(far)); let flat_ = 1.0 - clamp((g0 - 0.0008) / 0.0035, 0.0, 1.0);
  let pencil = d.touch.w > 0.5; var steps = array<f32, 8>(0.1, 0.25, 0.45, 0.72, 1.1, 1.6, 2.2, 3.1); var count = 7; if (pencil) { steps = array<f32, 8>(0.12, 0.45, 0.9, 1.35, 2.6, 9.0, 9.0, 9.0); count = 4; /* the last well below the night's own darkness: a layer that ends just there draws a net over the sky */ }
  let q = place(pos.xy); let grit = tooth_at(p); let rim_on = select(0.45, 0.5, pencil); let wetness = select(0.66, 0.6, pencil); var deep = 0.0;
  for (var k = 0; k < count; k++) {
    let t = steps[k]; if (here.x < t * 0.55) { break; } var amount = (steps[1] + t) * 0.5; if (k > 0) { amount = (steps[k + 1] - t) * 0.62 + (t - steps[k - 1]) * 0.38; }
    let n = on4(q, 1.6, f32(k)); let m = on4(q, 3.1, f32(k) + 9.0); let wet = clamp((n.x + 2.0 * wetness - 0.8) * 3.0, 0.0, 1.0);
    let px = (here.x - t) / max(g, (0.0035 + 0.3 * flat_) * t + 0.0008); let dry = (1.0 - flat_) * select((grit - 0.5) * 1.2, (grit - 0.5) * 5.0, m.x > 0.5 + flat_); let past = here.x / t - 1.0; let a = max(clamp((px + dry) / (1.4 + 22.0 * wet) + 0.5, 0.0, 1.0), smoothstep(0.02, 0.3, past)); /* well inside a layer nothing of its edge is left */ if (a <= 0.0) { continue; }
    let rim = rim_on * (1.0 - wet) * (1.0 - flat_) * exp(-max(0.0, px) / 3.2) * (1.0 - smoothstep(0.08, 0.35, past)); deep += amount * a * (1.0 + rim + 0.3 * m.y + 0.14 * on4(q, 9.0, f32(k) + 4.0).z);
  }
  let uv = beside(pos.xy) / d.page.xy; let near = dark(textureSampleLevel(soft, smooth_read, uv, 0.0).rgb); let run = dark(textureSampleLevel(wide, smooth_read, uv, 0.0).rgb); let v = 0.55 * run + 0.45 * near; let s = weigh(v); var hue = vec3f(1.0); if (s > 0.02) { hue = max(vec3f(0.0), 1.0 + (v / s - 1.0) * 1.35); }
  // Pigments part as they dry: the darks drift slowly between indigo and violet.
  let drift = clamp(on(81u, q, 0.55) + 0.5 * on(82u, q, 1.7), -1.0, 1.0) * clamp((deep - 1.2) / 1.2, 0.0, 1.0); hue *= vec3f(1.0 - 0.14 * drift, 1.0 + 0.07 * drift, 1.0 - 0.1 * drift);
  // Tape keeps the rim of the paper clean. Points come in three steps: a tinted speck, a pale one, and for the brightest the paper itself.
  let rim_at = min(min(pos.x, pos.y), min(d.page.x - pos.x, d.page.y - pos.y)); let margin = select(0.035, 0.06, pencil) * d.page.y; let mask = clamp((rim_at - margin * (1.0 + 0.012 * noise3(70u, vec3f(pos.xy / (9.0 * d.touch.y), 0.0)))) / 2.4 + 0.5 + 0.3 * (grit - 0.5), 0.0, 1.0);
  let own = textureLoad(source, p, 0); let extra = weigh(own.rgb) * (own.a - 1.0); let tint = smoothstep(0.05, 0.1, extra); let pale = smoothstep(0.24, 0.31, extra); let bare = smoothstep(0.55, 0.64, extra); let lifted = 0.34 * tint + 0.34 * pale + 0.32 * bare; let star = mix(vec3f(1.0), own.rgb / max(max(own.r, own.g), max(own.b, 1e-4)), 0.55 * tint * (1.0 - bare));
  let fine = tooth_at(2 * p); let load = min(3.1, deep) * mask * (1.0 + 0.13 * (1.0 - 2.0 * fine) * clamp((deep - 0.45) * 0.9, 0.0, 1.0)); var c = PAPER * (1.0 - 0.018 * fine) * exp(-load * hue * (1.0 - lifted)) * mix(vec3f(1.0), star, mask);
  if (pencil) { let i = textureLoad(lines, p, 0); let l = dot(c, vec3f(0.3, 0.59, 0.11)); let white = clamp((0.46 - l) / 0.14, 0.0, 1.0); c = c * (1.0 - i.a) + mix(i.rgb, vec3f(0.86) * i.a, white); } // on dark washes the line is a white pencil's
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
