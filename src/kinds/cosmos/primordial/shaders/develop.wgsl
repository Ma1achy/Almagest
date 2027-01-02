// #import ../../../../engine/render/camera/shaders/display-response.wgsl
// source: cloud/early-universe film.py (glare)
struct DevelopParams {
  dims: vec4u,
  tone: vec4f,
  curve: vec4f,
  halo: vec4f,
  points: array<vec4f, 32>,
}

@group(0) @binding(0) var<uniform> p: DevelopParams;
@group(0) @binding(1) var<storage, read> linear_in: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> srgb_out: array<vec4f>;

fn star_glow(pos: vec2f, size: vec2f) -> vec3f {
  let count = p.dims.z;
  if (count == 0u) { return vec3f(0.0); }
  let k = p.halo.w / size.x;
  let sigma = max(0.55, 0.5 * k);
  var sum = vec3f(0.0);
  for (var i = 0u; i < count; i++) {
    let d = (pos - p.points[2u * i].xy * size) * k;
    let r2 = dot(d, d);
    let psf = p.halo.x * pow(1.0 + r2 / 1.44, -1.1) * exp(-r2 / (p.halo.w * p.halo.w)) / p.halo.y
      + (1.0 - p.halo.x) * exp(-0.5 * r2 / (sigma * sigma)) / (6.2831853 * sigma * sigma);
    sum += p.points[2u * i + 1u].xyz * psf;
  }
  return sum;
}

@compute @workgroup_size(8, 8)
fn cs_develop(@builtin(global_invocation_id) gid: vec3u) {
  let width = p.dims.x;
  let height = p.dims.y;
  if (gid.x >= width || gid.y >= height) { return; }
  let idx = gid.y * width + gid.x;
  let size = vec2f(f32(width), f32(height));
  let rgb = max(linear_in[idx].rgb + star_glow(vec2f(f32(gid.x) + 0.5, f32(gid.y) + 0.5), size), vec3f(0.0));

  let mapped = display_response(rgb, p.tone, p.curve);
  srgb_out[idx] = vec4f(linear_to_srgb(clamp(mapped, vec3f(0.0), vec3f(1.0))), 1.0);
}
