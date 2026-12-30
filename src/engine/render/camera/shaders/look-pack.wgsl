// #import ../../shaders/srgb.wgsl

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
@group(0) @binding(1) var<storage, read> plane_in: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> screen_out: array<u32>;

fn filmic_anchored(y: f32, key: f32, contrast: f32, shoulder: f32) -> f32 {
  if (!(y > 0.0)) { return 0.0; }
  let safe_key = clamp(key, 0.02, 0.85);
  let u = pow(y / safe_key, max(0.2, contrast));
  let white_stops = max(1.5, shoulder);
  let w = exp2(white_stops);
  let w2 = w * w;
  let boost = 1.0 + 1.0 / w2;
  let mapped_u = u * (1.0 + u / w2);
  let denom = mapped_u + (1.0 / safe_key - 1.0) * boost;
  return clamp(mapped_u / max(1e-12, denom), 0.0, 1.0);
}

fn pack_rgba8(srgb: vec3f) -> u32 {
  let c = clamp(srgb, vec3f(0.0), vec3f(1.0)) * 255.0;
  let r = u32(floor(c.r + 0.5));
  let g = u32(floor(c.g + 0.5));
  let b = u32(floor(c.b + 0.5));
  return r | (g << 8u) | (b << 16u) | 0xff000000u;
}

@compute @workgroup_size(8, 8)
fn pack_screen(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x == 0u && y == 0u) {
    screen_out[0] = bridge.size.x;
  }
  if (x >= bridge.size.x || y >= bridge.size.y) { return; }

  let px = max(plane_in[y * bridge.stride + x].rgb, vec3f(0.0));
  var srgb = vec3f(0.0);

  if (bridge.mode == 0u) {
    srgb = clamp(px, vec3f(0.0), vec3f(1.0));
  } else if (bridge.mode == 2u) {
    let adapt_cd = max(1e-7, bridge.eye.x);
    let log_lo = log2(max(1e-7, bridge.eye.y)) * 0.3010299957;
    let log_hi = log2(max(bridge.eye.y * 2.0, bridge.eye.z)) * 0.3010299957;
    let log_span = max(0.2, log_hi - log_lo);
    let log_adapt = log2(adapt_cd) * 0.3010299957;
    let scotopic_share = 1.0 - clamp((log_adapt - log_lo) / log_span, 0.0, 1.0);
    let perceived_key = 0.18 * (1.0 - 0.72 * scotopic_share);
    let half_sat = 1.0 / perceived_key - 1.0;

    let rel = px / adapt_cd;
    let y_rel = rec709_luma(rel);
    let mapped_y = y_rel / (y_rel + half_sat);
    let ratio = select(0.0, mapped_y / y_rel, y_rel > 1e-12);
    let desat = clamp((mapped_y - 0.65) / 0.35, 0.0, 1.0);
    let sat = 1.0 - 0.85 * desat * desat;
    let photopic = clamp(vec3f(mapped_y) + sat * (rel * ratio - vec3f(mapped_y)), vec3f(0.0), vec3f(1.0));

    let scotopic_cd = dot(px, bridge.eye_scotopic.xyz);
    let scotopic_rel = scotopic_cd / max(1e-7, adapt_cd * bridge.eye.w);
    let mapped_s = scotopic_rel / (scotopic_rel + half_sat);
    let scotopic = vec3f(mapped_s) * bridge.eye_tint.xyz;

    let local_cd = max(adapt_cd, y_rel * adapt_cd * 0.25);
    let log_local = log2(max(1e-7, local_cd)) * 0.3010299957;
    let local_scotopic = 1.0 - clamp((log_local - log_lo) / log_span, 0.0, 1.0);
    var lin = mix(photopic, scotopic, local_scotopic);
    let floor_lim = bridge.eye_tint.w * 0.25;
    let seen_y = rec709_luma(lin);
    lin = clamp(lin * max(0.0, seen_y - floor_lim) / (max(seen_y, 1e-9) * (1.0 - floor_lim)), vec3f(0.0), vec3f(1.0));
    srgb = linear_to_srgb(lin);
  } else if (bridge.mode == 3u) {
    let black = bridge.vignette.z;
    let span = max(1e-12, bridge.vignette.y);
    let q_stretch = max(0.1, bridge.vignette.w);
    let norm = asinh(q_stretch);
    let c = max(vec3f(0.0), (px - vec3f(black)) / span);
    let intensity = max(1e-9, (c.r + c.g + c.b) / 3.0);
    let factor = asinh(q_stretch * intensity) / (norm * intensity);
    let mapped = c * factor;
    let luma = rec709_luma(mapped);
    let over = max(1.0, max(mapped.r, max(mapped.g, mapped.b)));
    let lin = clamp((vec3f(luma) + bridge.tone.w * (mapped - vec3f(luma))) / over, vec3f(0.0), vec3f(1.0));
    srgb = linear_to_srgb(lin);
  } else if (bridge.mode == 4u) {
    let black = bridge.vignette.z;
    let span = max(1e-12, bridge.vignette.y);
    var c = max(vec3f(0.0), (px * bridge.eye_tint.xyz - vec3f(black)) / span);
    if (bridge.vignette.w > 0.0) {
      c.r = pow(c.r, 1.0 - bridge.vignette.w * 0.4);
    }
    let soft = asinh(12.0);
    let stretched = asinh(12.0 * c) / soft;
    let luma = rec709_luma(stretched);
    let shoulder = luma / (luma + 1.0 / max(0.5, bridge.tone.z));
    let gain = select(0.0, shoulder / luma, luma > 1e-9);
    let lin = clamp((vec3f(luma) + bridge.tone.w * (stretched - vec3f(luma))) * gain, vec3f(0.0), vec3f(1.0));
    srgb = linear_to_srgb(lin);
  } else if (bridge.mode == 5u) {
    let planck_a = bridge.eye.x;
    let planck_b = bridge.eye.y;
    let bw_um = max(bridge.eye.z, 1e-12);
    let watts_per_um = px.r / bw_um;
    var tb_k = 0.0;
    if (watts_per_um > 0.0) {
      let x_ratio = planck_b / watts_per_um;
      tb_k = select(planck_a / log(1.0 + x_ratio), watts_per_um * (planck_a / max(planck_b, 1e-37)), x_ratio < 1e-3);
    }
    let val = select(tb_k, log2(max(1e-6, tb_k)) * 0.3010299957, bridge.eye.w > 0.5);
    let t = clamp((val - bridge.vignette.z) / max(1e-9, bridge.vignette.y), 0.0, 1.0);
    let lin = vec3f(
      clamp(1.6 * pow(t, 0.72), 0.0, 1.0),
      clamp(1.35 * pow(max(0.0, t - 0.18), 1.05), 0.0, 1.0),
      clamp(1.8 * pow(max(0.0, t - 0.58), 1.4), 0.0, 1.0),
    );
    srgb = linear_to_srgb(lin);
  } else if (bridge.mode == 6u) {
    let white = max(1e-15, bridge.vignette.y);
    let stretch = max(0.5, bridge.vignette.w);
    let soft_n = asinh(stretch);
    let s = asinh(stretch * px.r / white) / soft_n;
    let m = asinh(stretch * px.g / white) / soft_n;
    let h = asinh(stretch * px.b / white) / soft_n;
    let lin = clamp(
      s * bridge.eye.xyz + m * bridge.eye_tint.xyz + h * bridge.eye_scotopic.xyz,
      vec3f(0.0),
      vec3f(1.0),
    );
    srgb = linear_to_srgb(lin);
  } else {
    let key = bridge.tone.x;
    let contrast = bridge.tone.y;
    let shoulder = bridge.tone.z;
    let saturation = bridge.tone.w;
    let scale = key / max(bridge.vignette.y, 1e-12);
    let scaled = max(vec3f(0.0), px - vec3f(bridge.vignette.z)) * scale;
    let y_lin = rec709_luma(scaled);
    let mapped_y = filmic_anchored(y_lin, key, contrast, shoulder);
    let ratio = select(0.0, mapped_y / y_lin, y_lin > 1e-12);
    let desat = clamp((mapped_y - 0.65) / 0.35, 0.0, 1.0);
    let eff_sat = saturation * (1.0 - 0.85 * desat * desat);
    let lin = clamp(vec3f(mapped_y) + eff_sat * (scaled * ratio - vec3f(mapped_y)), vec3f(0.0), vec3f(1.0));
    srgb = linear_to_srgb(lin);
  }

  screen_out[1u + y * bridge.size.x + x] = pack_rgba8(srgb);
}
