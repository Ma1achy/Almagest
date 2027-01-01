// #import ../shaders/srgb.wgsl
// #import ../shaders/unsound.wgsl
// #import ../shaders/spread.wgsl

struct RadianceSample {
  radiance: vec3f,
  depth_m: f32,
  transmission: vec3f,
  samples: u32,
  motion_px: vec2f,
  emitter_id: u32,
  flags: u32,
}

struct BridgeParams {
  size: vec2u,
  stride: u32,
  mode: u32,
  layer_r: vec4f,
  layer_g: vec4f,
  layer_b: vec4f,
  tone: vec4f,
  flash: vec4f,
  vignette: vec4f,
  eye: vec4f,
  eye_tint: vec4f,
  eye_scotopic: vec4f,
}

@group(0) @binding(0) var<uniform> bridge: BridgeParams;
@group(0) @binding(1) var<storage, read> samples_in: array<RadianceSample>;
@group(0) @binding(2) var<storage, read_write> plane_out: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> meter_out: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> aux_out: array<vec4f>;

// source: OURS, beside the count of each bin of light and of distance stand the sums of the places in it and of their squares
const BRIDGE_DEPTHS = 260u;
const BRIDGE_SUMS = 324u;
const BRIDGE_SQUARES = 580u;
const BRIDGE_DEPTH_SUMS = 836u;
const BRIDGE_DEPTH_SQUARES = 900u;
// source: OURS, 127 steps for each of the 33 million pixels of an 8K picture fill a word and no more
const BRIDGE_STEPS = 127.0;

fn bridge_step(place: f32, bin: u32) -> u32 { return u32(round(BRIDGE_STEPS * clamp(place - f32(bin), 0.0, 1.0))); }
fn bridge_squared(step: u32) -> u32 {
  return spread_halved(step * step, spread_halvings(f32(bridge.size.x) * f32(bridge.size.y), BRIDGE_STEPS));
}

@compute @workgroup_size(8, 8)
fn unpack_radiance(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x == 0u && y == 0u) {
    atomicStore(&meter_out[259], bitcast<u32>(max(bridge.vignette.y, 1e-12)));
  }
  if (x >= bridge.size.x || y >= bridge.size.y) { return; }
  let flat_idx = y * bridge.size.x + x;
  let s = samples_in[flat_idx];
  // source: resolve.wgsl counts this light as a fault with its place; one such pixel would spoil every pixel that the lens spreads it over
  var rad = select(max(s.radiance, vec3f(0.0)), vec3f(0.0), pic_unsound(s.radiance));

  if (bridge.flash.x > 0.0 && s.depth_m > 0.0 && s.depth_m < 1e20) {
    let add_cd = bridge.flash.x / (s.depth_m * s.depth_m);
    let refl = max(s.transmission, vec3f(0.0));
    rad += vec3f(add_cd) * bridge.flash.yzw * refl;
  }

  if (bridge.vignette.x > 0.0) {
    let cx = 0.5 * f32(bridge.size.x - 1u);
    let cy = 0.5 * f32(bridge.size.y - 1u);
    let corner = max(1.0, length(vec2f(cx, cy)));
    let r_frac = length(vec2f(f32(x) - cx, f32(y) - cy)) / corner;
    let cos4 = 1.0 / pow(1.0 + 0.12 * r_frac * r_frac, 2.0);
    let vig = clamp(cos4 * exp2(-bridge.vignette.x * r_frac * r_frac * r_frac), 0.05, 1.0);
    rad *= vig;
  }

  let projected = max(vec3f(
    dot(bridge.layer_r.xyz, rad),
    dot(bridge.layer_g.xyz, rad),
    dot(bridge.layer_b.xyz, rad),
  ), vec3f(0.0));

  let row_idx = y * bridge.stride + x;
  plane_out[row_idx] = vec4f(projected, 1.0);
  aux_out[row_idx] = vec4f(s.depth_m, 0.0, s.motion_px.x, s.motion_px.y);

  let off_middle = vec2f(f32(x), f32(y)) - 0.5 * vec2f(bridge.size);
  if (dot(off_middle, off_middle) < 0.0144 * f32(bridge.size.y) * f32(bridge.size.y) && s.depth_m > 0.0) {
    let place = clamp(2.0 * (log2(s.depth_m) + 6.0), 0.0, 64.0);
    let bin = min(u32(place), 63u);
    let step = bridge_step(place, bin);
    atomicAdd(&meter_out[BRIDGE_DEPTHS + bin], 1u);
    atomicAdd(&meter_out[BRIDGE_DEPTH_SUMS + bin], step);
    atomicAdd(&meter_out[BRIDGE_DEPTH_SQUARES + bin], bridge_squared(step));
  }

  let luma = rec709_luma(projected);
  if (s.samples > 0u) {
    atomicAdd(&meter_out[257], s.samples);
    atomicMax(&meter_out[258], s.samples);
  }
  if (luma > 0.0 && luma < 1e37) {
    atomicAdd(&meter_out[256], 1u);
    let log2_l = clamp(log2(max(luma, 1e-12)), -16.0, 16.0);
    let place = (log2_l + 16.0) * (255.0 / 32.0);
    let bin = u32(clamp(floor(place), 0.0, 255.0));
    let step = bridge_step(place, bin);
    atomicAdd(&meter_out[bin], 1u);
    atomicAdd(&meter_out[BRIDGE_SUMS + bin], step);
    atomicAdd(&meter_out[BRIDGE_SQUARES + bin], bridge_squared(step));
  }
}
