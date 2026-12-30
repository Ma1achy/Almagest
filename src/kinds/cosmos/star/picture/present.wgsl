// #import ../../../../engine/render/shaders/srgb.wgsl

struct PresentParams {
  width: u32,
  height: u32,
  exposure: f32,
  nearM: f32,
  wbR: f32,
  wbG: f32,
  wbB: f32,
  pad: f32,
}

@group(0) @binding(0) var<uniform> present_cfg: PresentParams;
@group(0) @binding(1) var<storage, read> star_hits: array<vec4f>;

struct PresentOut {
  @builtin(position) pos: vec4f,
}

struct FragOut {
  @location(0) colour: vec4f,
  @builtin(frag_depth) depth: f32,
}

@vertex
fn starCorner(@builtin(vertex_index) idx: u32) -> PresentOut {
  let x = select(-1.0, 3.0, idx == 1u);
  let y = select(-1.0, 3.0, idx == 2u);
  return PresentOut(vec4f(x, y, 0.0, 1.0));
}

// source: cloud/compact-look-4 compact-look/scenes3.py (film3 highlight-preserving shoulder)
fn star_film(x: vec3f) -> vec3f {
  let y = max(rec709_luma(x), 1e-9);
  var u = log(y / 0.18);
  let z = (u - 1.1) / 0.35;
  let soft = max(z, 0.0) + log(1.0 + exp(-abs(z)));
  u = 1.65 * u - (1.65 - 0.72) * 0.35 * soft;
  let d = 1.0 / (1.0 + (0.82 / 0.18) * exp(-clamp(u, -40.0, 40.0)));
  let r = max(vec3f(1.0) + 1.25 * (max(x, vec3f(0.0)) / y - vec3f(1.0)), vec3f(0.0));
  let keep = 1.0 - (1.0 - 0.62) * pow(clamp((d - 0.30) / 0.70, 0.0, 1.0), 1.3);
  var b = vec3f(d) * (vec3f(1.0) + (r - vec3f(1.0)) * keep);
  let top = max(b.x, max(b.y, b.z));
  let over = clamp((top - 1.0) / max(top - d, 1e-6), 0.0, 1.0);
  b = max(0.7 * (b + (vec3f(d) - b) * over) + 0.3 * b / max(top, 1.0), vec3f(0.0));
  return linear_to_srgb(b);
}

@fragment
fn starPresent(@builtin(position) pos: vec4f) -> FragOut {
  let px = u32(pos.x);
  let py = u32(pos.y);
  if (px >= present_cfg.width || py >= present_cfg.height) { discard; }
  let base = 4u * (py * present_cfg.width + px);
  let s0 = star_hits[base];
  if (!(s0.x > 0.0 && s0.x < 1e37)) { discard; }
  let s1 = star_hits[base + 1u];
  let s3 = star_hits[base + 3u];
  let alpha = clamp(1.0 - (s3.x + s3.y + s3.z) / 3.0, 0.0, 1.0);
  let wb = vec3f(present_cfg.wbR, present_cfg.wbG, present_cfg.wbB);
  let exposed = max(s1.xyz * wb * present_cfg.exposure, vec3f(0.0));
  let rgb = star_film(exposed);
  let depth = min(1.0, present_cfg.nearM / max(s0.x, present_cfg.nearM));
  return FragOut(vec4f(rgb, max(alpha, select(0.0, 1.0, any(exposed > vec3f(1e-4))))), depth);
}
