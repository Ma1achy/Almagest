// #import ./hue.wgsl
// source: cloud/star-life petrova-look.wgsl hue(m) and tone law for GPU camera chain development.
struct ToneParams {
  width: u32,
  height: u32,
  lineOnly: u32,
  pad: u32,
  exposure: f32,
  hueThinG: f32,
  hueThinB: f32,
  hueFrom: f32,
  hueThickG: f32,
  hueThickB: f32,
  restR: f32,
  restG: f32,
  restB: f32,
  core: f32,
  heatScale: f32,
  gain: f32,
}

@group(0) @binding(0) var<uniform> p: ToneParams;
@group(0) @binding(1) var<storage, read> radiance: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> meter: array<u32>;
@group(0) @binding(3) var<storage, read_write> screen: array<u32>;

@compute @workgroup_size(8, 8)
fn develop_petrova(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.width || id.y >= p.height) { return; }
  let idx = id.y * p.width + id.x;
  let rad = radiance[idx];
  let cont = 0.5 * (max(rad.y, 0.0) + max(rad.z, 0.0));
  let onBand = max(rad.x, 0.0);
  let lineVal = select(onBand, max(onBand - cont, 0.0), p.lineOnly != 0u);
  let heatVal = select(cont, 0.0, p.lineOnly != 0u);
  let m = max(lineVal * p.core * p.gain, 0.0);
  let rgb = petrova_hue_rgb(m, vec2f(p.hueThinG, p.hueThinB), vec2f(p.hueThickG, p.hueThickB), p.hueFrom)
    + heatVal * p.heatScale * p.gain * vec3f(p.restR, p.restG, p.restB);
  let toned = pow(clamp(1.0 - exp(-p.exposure * rgb), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
  let r = u32(clamp(round(toned.x * 255.0), 0.0, 255.0));
  let g = u32(clamp(round(toned.y * 255.0), 0.0, 255.0));
  let b = u32(clamp(round(toned.z * 255.0), 0.0, 255.0));
  if (idx == 0u) {
    screen[0] = p.width;
    meter[256] = p.width * p.height;
  }
  screen[1u + idx] = r | (g << 8u) | (b << 16u) | (255u << 24u);
}
