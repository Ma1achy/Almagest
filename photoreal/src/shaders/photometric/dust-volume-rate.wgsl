// Where the march's rays may thin out (dust-volume-march.wgsl KsRate), from
// what recent frames saw. 'history' carries each thinned layer's light with
// the camera and averages it, as one frame is too noisy to judge. 'control'
// then compares each ray with its neighbours: a layer whose rays differ hides
// detail between them. Every tile moves its cuts a few per cent a frame until
// that detail is worth 'aim' of the picture's light, so rates never jump. A
// tile without history starts at the far end and thins out from there.
struct Aim {
  start: vec4f,    // cuts of a tile with no history, scene units along the view axis
  least: f32,      // nearest cut
  aim: f32,
  tile: f32,       // half-resolution texels to a map texel
  layer: f32,      // layer being averaged
}
// Rows of ObsUniform (splat-types.wgsl).
const ROW_CAM: u32 = 0u;
const ROW_INV: u32 = 3u;
const ROW_SCREEN: u32 = 6u;
const ROW_EXT: u32 = 9u;
const ROW_FOCAL: u32 = 12u;
@group(0) @binding(0) var<uniform> now: array<vec4f, 19>;
@group(0) @binding(1) var<uniform> was: array<vec4f, 19>;
@group(0) @binding(2) var<uniform> aim: Aim;
@group(0) @binding(3) var cuts_was: texture_2d<f32>;
@group(0) @binding(4) var seen: texture_2d<f32>;       // history: this layer and all behind it, this frame. control: the whole picture
@group(0) @binding(5) var mean1: texture_2d<f32>;      // history: this layer's mean so far. control: layer 1's
@group(0) @binding(6) var mean2: texture_2d<f32>;      // control: layer 2's (or layer 1's again)
@group(0) @binding(7) var front1: texture_2d<f32>;     // w: optical depth in front of layers 1 and 2
@group(0) @binding(8) var front2: texture_2d<f32>;
@group(0) @binding(9) var made: texture_storage_2d<rgba32float, write>;

fn lum(c: vec3f) -> f32 { return (c.x + c.y + c.z) / 3.0; }
// Last frame's half-resolution position of what this one sees at xh, 'a' along the axis; z: how far the eye moved.
fn before(xh: vec2f, a: f32) -> vec3f {
  let shift = now[ROW_SCREEN].z;
  let d = (2.0 * xh - vec2f(now[ROW_CAM].w, now[ROW_CAM + 1u].w)) / now[ROW_FOCAL].y;
  let v = vec3f(d * a, shift - a);
  let i0 = now[ROW_INV]; let i1 = now[ROW_INV + 1u]; let i2 = now[ROW_INV + 2u];
  let j0 = was[ROW_INV]; let j1 = was[ROW_INV + 1u]; let j2 = was[ROW_INV + 2u];
  let p = vec3f(i0.w - j0.w, i1.w - j1.w, i2.w - j2.w) + vec3f(dot(i0.xyz, v), dot(i1.xyz, v), dot(i2.xyz, v));
  let q = vec3f(dot(was[ROW_CAM].xyz, p), dot(was[ROW_CAM + 1u].xyz, p), dot(was[ROW_CAM + 2u].xyz, p));
  let b = was[ROW_SCREEN].z - q.z;
  let e = vec3f(i0.w - j0.w, i1.w - j1.w, i2.w - j2.w) + shift * vec3f(i0.z, i1.z, i2.z) - was[ROW_SCREEN].z * vec3f(j0.z, j1.z, j2.z);
  if (b <= 0.0) { return vec3f(-1e6, -1e6, length(e)); }
  return vec3f(0.5 * (vec2f(was[ROW_CAM].w, was[ROW_CAM + 1u].w) + was[ROW_FOCAL].y * q.xy / b), length(e));
}
fn cut_at(xh: vec2f) -> vec4f {
  let top = vec2<i32>(textureDimensions(cuts_was)) - 1;
  return textureLoad(cuts_was, clamp(vec2<i32>(floor(xh / aim.tile)), vec2<i32>(0), top), 0);
}
fn bilinear(t: texture_2d<f32>, u: vec2f) -> vec4f {
  let top = vec2<i32>(textureDimensions(t)) - 1;
  let i = vec2<i32>(floor(u)); let f = u - floor(u);
  return mix(mix(textureLoad(t, clamp(i, vec2<i32>(0), top), 0), textureLoad(t, clamp(i + vec2<i32>(1, 0), vec2<i32>(0), top), 0), f.x),
             mix(textureLoad(t, clamp(i + vec2<i32>(0, 1), vec2<i32>(0), top), 0), textureLoad(t, clamp(i + 1, vec2<i32>(0), top), 0), f.x), f.y);
}

// x: mean light, y: frames in it. Rays that change places in their block average to the block's mean.
@compute @workgroup_size(8, 8, 1)
fn history(@builtin(global_invocation_id) id: vec3<u32>) {
  let c = vec2<i32>(id.xy);
  let dims = vec2<i32>(textureDimensions(seen));
  if (any(c >= dims)) { return; }
  let spacing = exp2(aim.layer);
  let xh = vec2f(c) * spacing + 0.5 * (spacing - 1.0) + 0.5;
  let cut = cut_at(xh);
  let i = u32(aim.layer) - 1u;
  // Most of a layer's detail lies just behind its cut.
  let far = select(1e20, cut[i + 1u], i < 2u);
  let p = before(xh, sqrt(cut[i] * min(far, 3.0 * cut[i])));
  let u = (p.xy - 0.5 - 0.5 * (spacing - 1.0)) / spacing;
  let inside = all(u > vec2f(-0.5)) && all(u < vec2f(dims) - 0.5) && p.z < 0.1 * cut[i];
  let x = lum(textureLoad(seen, c, 0).yzw);
  var h = vec2f(x, 0.0);
  if (inside) { h = bilinear(mean1, u).xy; }
  let n = min(h.y + 1.0, 16.0);
  textureStore(made, c, vec4f(select(x, mix(h.x, x, 1.0 / n), inside), n, 0.0, 0.0));
}

// RMS difference of a ray's mean light from its neighbours' over a tile, dimmed by the dust in front; y: frames behind it.
fn detail(t: texture_2d<f32>, front: texture_2d<f32>, tile: vec2<i32>, spacing: i32) -> vec2f {
  let n = i32(aim.tile) / spacing;
  let top = vec2<i32>(textureDimensions(t)) - 1;
  let ftop = vec2<i32>(textureDimensions(front)) - 1;
  let kx = now[ROW_EXT].xyz;
  var s = 0.0; var dim = 0.0; var frames = 0.0;
  for (var y = 0; y < n; y++) {
    for (var x = 0; x < n; x++) {
      let c = min(tile * n + vec2<i32>(x, y), top);
      let v = textureLoad(t, c, 0);
      let a = textureLoad(t, clamp(c + vec2<i32>(1, 0), vec2<i32>(0), top), 0).x + textureLoad(t, clamp(c - vec2<i32>(1, 0), vec2<i32>(0), top), 0).x
            + textureLoad(t, clamp(c + vec2<i32>(0, 1), vec2<i32>(0), top), 0).x + textureLoad(t, clamp(c - vec2<i32>(0, 1), vec2<i32>(0), top), 0).x;
      let d = v.x - 0.25 * a;
      s += d * d;
      frames += v.y;
      dim += lum(exp(-min(kx * textureLoad(front, min(2 * c, ftop), 0).w, vec3f(60.0))));
    }
  }
  let m = 1.0 / f32(n * n);
  return vec2f(sqrt(s * m) * dim * m, frames * m);
}

@compute @workgroup_size(4, 4, 1)
fn control(@builtin(global_invocation_id) id: vec3<u32>) {
  let c = vec2<i32>(id.xy);
  if (any(c >= vec2<i32>(textureDimensions(cuts_was)))) { return; }
  let xh = (vec2f(c) + 0.5) * aim.tile;
  let old = cut_at(xh);
  let size = vec2f(textureDimensions(seen));
  let p = before(xh, old.x);
  let kept = all(p.xy >= vec2f(0.0)) && all(p.xy < size) && p.z < 0.1 * old.x;
  var cut = aim.start;
  if (kept) { cut = bilinear(cuts_was, p.xy / aim.tile - 0.5); }
  let top = vec2<i32>(size) - 1;
  var light = 0.0;
  for (var y = 0; y < 8; y++) {
    for (var x = 0; x < 8; x++) {
      light += lum(textureLoad(seen, min(c * i32(aim.tile) + vec2<i32>(x, y) * i32(aim.tile) / 8 + 1, top), 0).yzw) / 64.0;
    }
  }
  let d1 = detail(mean1, front1, c, 2);
  let d2 = detail(mean2, front2, c, 4);
  let r = log2(max(vec2f(d1.x, d2.x) / max(light * aim.aim, 1e-30), vec2f(1e-6)));
  // Out at once where detail shows; in slowly, once enough frames agree. Still between: neighbouring rates do not hunt.
  let out_by = clamp(0.1 * r, vec2f(0.0), vec2f(0.15));
  let in_by = clamp(0.1 * (r + 0.4), vec2f(-0.06), vec2f(0.0)) * vec2f(smoothstep(6.0, 10.0, d1.y), smoothstep(6.0, 10.0, d2.y));
  let by = select(vec2f(0.0), out_by + in_by, kept);
  cut.x = clamp(cut.x * exp2(by.x), aim.least, aim.start.x);
  cut.y = clamp(cut.y * exp2(by.y), cut.x, max(aim.start.y, cut.x));
  textureStore(made, c, cut);
}
