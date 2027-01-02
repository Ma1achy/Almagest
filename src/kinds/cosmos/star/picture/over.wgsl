// source: cloud/stars-look-3 stars-look/threads.py (over, limb_share)
struct OverParams {
  width: u32,
  height: u32,
  mode: u32,
  flags: u32,
  eye: vec4f,
  right: vec4f,
  up: vec4f,
  ahead: vec4f,
}

@group(0) @binding(0) var<uniform> ov_cfg: OverParams;
@group(0) @binding(1) var ov_drawn: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> ov_state: array<vec4f>;
@group(0) @binding(3) var ov_kept: texture_storage_2d<rgba32uint, write>;

@compute @workgroup_size(8, 8, 1)
fn overStep(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= ov_cfg.width || gid.y >= ov_cfg.height) { return; }
  let idx = gid.y * ov_cfg.width + gid.x;
  if (ov_cfg.mode == 0u) {
    let init = vec4f(0.0, 0.0, 0.0, 1.0);
    ov_state[idx] = init;
    if ((ov_cfg.flags & 2u) != 0u) { textureStore(ov_kept, gid.xy, bitcast<vec4u>(init)); }
    return;
  }
  let th = textureLoad(ov_drawn, gid.xy, 0);
  var doppler = 1.0;
  var sourceCool = 1.0;
  if ((ov_cfg.flags & 1u) != 0u) {
    let sx = (f32(gid.x) + 0.5 - 0.5 * f32(ov_cfg.width)) / max(ov_cfg.eye.w, 1e-6);
    let sy = (0.5 * f32(ov_cfg.height) - f32(gid.y) - 0.5) / max(ov_cfg.eye.w, 1e-6);
    let d = normalize(ov_cfg.ahead.xyz + sx * ov_cfg.right.xyz + sy * ov_cfg.up.xyz);
    let b = dot(d, ov_cfg.eye.xyz);
    let h = 1.0 - (dot(ov_cfg.eye.xyz, ov_cfg.eye.xyz) - b * b);
    let mu = sqrt(max(h, 0.0));
    // source: Leenaarts, Carlsson & Rouppe van der Voort, ApJ 749, 136 (2012); Pereira et al. (2012) spicule Doppler profile
    let shift = (25.0 / 12.0) * mu;
    doppler = exp(-min(shift * shift, 20.0));
    sourceCool = 0.58 + 0.42 * exp(-mu / 0.10);
  }
  let tau = max(th.x, 0.0) * doppler;
  let tr = exp(-min(tau, 40.0));
  let src = (max(th.y, 0.0) / max(th.x, 1e-6)) * sourceCool;
  let prev = ov_state[idx];
  let next = vec4f(prev.x * tr + src * (1.0 - tr), 0.0, 0.0, prev.w * tr);
  ov_state[idx] = next;
  if ((ov_cfg.flags & 2u) != 0u) {
    textureStore(ov_kept, gid.xy, bitcast<vec4u>(next));
  }
}
