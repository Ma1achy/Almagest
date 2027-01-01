struct SensorParams {
  size: vec2u,
  stride: u32,
  flags: u32,
  conversion: vec4f,
  noise: vec4f,
  adc: vec4f,
  seed_u: vec4u,
  gaps: vec4u,
}

@group(0) @binding(0) var<uniform> params: SensorParams;
@group(0) @binding(1) var<storage, read> plane_in: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> plane_out: array<vec4f>;

fn pcg_u32(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn normal_pair(x: u32, y: u32, channel: u32, seed: u32) -> f32 {
  let h0 = pcg_u32((x * 374761393u) ^ (y * 668265263u) ^ (channel * 2246822519u) ^ seed);
  let h1 = pcg_u32(h0 ^ 0x9e3779b9u);
  let u0 = (f32(h0) + 0.5) / 4294967296.0;
  let u1 = (f32(h1) + 0.5) / 4294967296.0;
  return normal_radius(u0) * cos(6.28318530718 * u1);
}

@compute @workgroup_size(8, 8)
fn camera_sensor(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let idx = y * params.stride + x;

  let in_h_gap = params.gaps.x < params.gaps.y && y >= params.gaps.x && y < params.gaps.y;
  let in_v_gap = params.gaps.z < params.gaps.w && x >= params.gaps.z && x < params.gaps.w;
  if (in_h_gap || in_v_gap) {
    plane_out[idx] = vec4f(0.0, 0.0, 0.0, 1.0);
    return;
  }

  let rad = max(plane_in[idx].rgb, vec3f(0.0));
  let freeze = (params.flags & 1u) != 0u;
  let conv = params.conversion.xyz;
  let dark_e = params.conversion.w;
  let n_samples = max(1.0, params.noise.x);
  let read_sigma = params.noise.y;
  let full_well = params.noise.z;
  let eff_step_e = params.noise.w;
  let offset_adu = params.adc.x;
  let prnu_sigma = params.adc.y;
  let bleed_strength = params.adc.z;
  let cosmic_prob = params.adc.w;
  let seed = params.seed_u.x;
  let frames = f32(max(1u, params.seed_u.y));
  let rated = bitcast<f32>(params.seed_u.z);

  let prnu_gain = select(clamp(1.0 + prnu_sigma * normal_pair(x, y, 7u, seed), 0.5, 1.5), 1.0, freeze || prnu_sigma <= 0.0);

  var out_rad = vec3f(0.0);
  for (var c = 0u; c < 3u; c++) {
    let expected = max(0.0, rad[c] * conv[c] * prnu_gain + dark_e);
    var e = expected;
    if (!freeze) {
      let total = expected * n_samples;
      let shot = sqrt(max(total, 0.0)) * normal_pair(x, y, c, seed);
      let read_noise = (read_sigma / sqrt(n_samples)) * normal_pair(x, y, c + 3u, seed);
      e = max(0.0, (total + shot) / n_samples + read_noise);
      if (cosmic_prob > 0.0) {
        let ch = pcg_u32((x * 19349663u) ^ (y * 83492791u) ^ (c * 2971215073u) ^ (seed ^ 0x51a7c05du));
        let u_hit = (f32(ch) + 0.5) / 4294967296.0;
        if (u_hit < cosmic_prob) {
          let u_e = (f32(pcg_u32(ch ^ 0x9e3779b9u)) + 0.5) / 4294967296.0;
          e += (800.0 + 5200.0 * u_e) / frames;
        }
      }
    }
    if (bleed_strength > 0.0 && full_well < 1e20 && e < full_well) {
      let h_i = i32(params.size.y);
      let y_i = i32(y);
      for (var dy = -16; dy <= 16; dy++) {
        if (dy == 0) { continue; }
        let ny = y_i + dy;
        if (ny < 0 || ny >= h_i) { continue; }
        let n_rad = max(plane_in[u32(ny) * params.stride + x].rgb[c], 0.0);
        let n_exp = n_rad * conv[c] + dark_e;
        if (n_exp > full_well) {
          let dist = f32(abs(dy));
          let excess = (n_exp - full_well) * bleed_strength * 0.5;
          e += excess / (dist * dist + 1.0);
        }
      }
    }
    e = min(e, full_well);
    if (!freeze && eff_step_e > 0.0) {
      let adu = max(0.0, floor(e / eff_step_e + offset_adu + 0.5));
      e = max(0.0, (adu - offset_adu) * eff_step_e);
    }
    let net_e = max(0.0, e - dark_e);
    out_rad[c] = select(0.0, net_e / conv[c], conv[c] > 0.0);
    if (rated > 0.0) { out_rad[c] = min(out_rad[c], rated); }
  }

  plane_out[idx] = vec4f(out_rad, 1.0);
}
