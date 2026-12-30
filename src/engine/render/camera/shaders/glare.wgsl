struct GlareParams {
  size: vec2u,
  stride: u32,
  flags: u32,
  sensor: vec4f,
  aperture: vec4f,
  atlas: vec4f,
  veil: vec4f,
  halo: vec4f,
  counts: vec4f,
}

@group(0) @binding(0) var<uniform> params: GlareParams;
@group(0) @binding(1) var<storage, read> plane_in: array<vec4f>;
@group(0) @binding(2) var<storage, read> ghost_meta: array<vec4f>;
@group(0) @binding(3) var<storage, read> ghost_patches: array<vec4f>;
@group(0) @binding(4) var<storage, read> sources: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> plane_out: array<vec4f>;

const PI_F = 3.14159265359;

fn glare_iris_clip(u_merid: f32, v_merid: f32, cos_phi: f32, sin_phi: f32) -> f32 {
  let blades = params.aperture.y;
  let wide_open = params.aperture.x;
  let f_num = params.sensor.z;
  if (blades < 2.5 || f_num <= wide_open * 1.02) { return 1.0; }
  let x = u_merid * cos_phi - v_merid * sin_phi;
  let y = u_merid * sin_phi + v_merid * cos_phi;
  let r = length(vec2f(x, y));
  if (r <= 1e-4) { return 1.0; }
  let sector = (2.0 * PI_F) / blades;
  let angle = atan2(y, x) - params.aperture.z;
  let wrapped = angle - sector * floor(angle / sector) - 0.5 * sector;
  let half_s = 0.5 * sector;
  let poly_r = sqrt(PI_F / (blades * tan(half_s))) / max(0.2, cos(wrapped));
  let stop_ratio = clamp((f_num / wide_open - 1.0) / 0.55, 0.0, 1.0);
  let blade_arc_ratio = params.aperture.w;
  let curve_eff = select(0.0, clamp((wide_open / f_num) / max(blade_arc_ratio, 1.0), 0.0, 1.0), blade_arc_ratio > 0.0 && blade_arc_ratio < 50.0);
  let boundary = 1.0 + stop_ratio * (1.0 - curve_eff) * (poly_r - 1.0);
  return smoothstep(boundary + 0.045, boundary - 0.045, r);
}

fn unpack_iris_uv(word_f: f32) -> vec2f {
  let bits = bitcast<u32>(word_f);
  let u_i = i32(bits & 0xffffu) - 32768;
  let v_i = i32((bits >> 16u) & 0xffffu) - 32768;
  return vec2f(f32(u_i) / 16384.0, f32(v_i) / 16384.0);
}

struct GhostSample {
  rgb: vec3f,
  uv: vec2f,
}

fn sample_ghost_slice(slice_idx: u32, p_size: u32, u: f32, v: f32) -> GhostSample {
  let ps = f32(p_size);
  let fx = clamp(u * ps - 0.5, 0.0, ps - 1.0);
  let fy = clamp(v * ps - 0.5, 0.0, ps - 1.0);
  let x0 = u32(floor(fx));
  let y0 = u32(floor(fy));
  let x1 = min(p_size - 1u, x0 + 1u);
  let y1 = min(p_size - 1u, y0 + 1u);
  let tx = fx - f32(x0);
  let ty = fy - f32(y0);
  let base = slice_idx * p_size * p_size;
  let c00 = ghost_patches[base + y0 * p_size + x0];
  let c10 = ghost_patches[base + y0 * p_size + x1];
  let c01 = ghost_patches[base + y1 * p_size + x0];
  let c11 = ghost_patches[base + y1 * p_size + x1];

  let w00 = (1.0 - tx) * (1.0 - ty);
  let w10 = tx * (1.0 - ty);
  let w01 = (1.0 - tx) * ty;
  let w11 = tx * ty;
  let rgb = c00.rgb * w00 + c10.rgb * w10 + c01.rgb * w01 + c11.rgb * w11;

  let l00 = (c00.r + c00.g + c00.b) * w00;
  let l10 = (c10.r + c10.g + c10.b) * w10;
  let l01 = (c01.r + c01.g + c01.b) * w01;
  let l11 = (c11.r + c11.g + c11.b) * w11;
  let l_sum = l00 + l10 + l01 + l11;
  var uv = vec2f(0.0);
  if (l_sum > 1e-18) {
    uv = (unpack_iris_uv(c00.w) * l00 + unpack_iris_uv(c10.w) * l10 + unpack_iris_uv(c01.w) * l01 + unpack_iris_uv(c11.w) * l11) / l_sum;
  }
  return GhostSample(rgb, uv);
}

@compute @workgroup_size(8, 8)
fn camera_glare(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let idx = y * params.stride + x;
  var color = max(plane_in[idx].rgb, vec3f(0.0)) + params.veil.xyz;

  let src_count = u32(params.counts.y);
  let pair_count = u32(params.counts.x);
  if (src_count == 0u) {
    plane_out[idx] = vec4f(color, 1.0);
    return;
  }

  let cx = 0.5 * f32(params.size.x - 1u);
  let cy = 0.5 * f32(params.size.y - 1u);
  let half_diag_px = max(1.0, 0.5 * length(vec2f(f32(params.size.x), f32(params.size.y))));
  let half_diag_mm = params.sensor.x;
  let mm_per_px = half_diag_mm / half_diag_px;
  let px_area_mm2 = select(mm_per_px * mm_per_px, params.sensor.w, params.sensor.w > 0.0);
  let dx_mm = (f32(x) - cx) * mm_per_px;
  let dy_mm = (f32(y) - cy) * mm_per_px;

  let p_size = u32(params.atlas.x);
  let field_count = u32(params.atlas.y);
  let max_field = max(0.1, params.atlas.z);
  let do_ghosts = (params.flags & 2u) != 0u && pair_count > 0u && p_size > 1u && field_count >= 2u;
  let halo_coeff = params.halo.xyz;
  let has_halo = max(halo_coeff.x, max(halo_coeff.y, halo_coeff.z)) > 1e-12;

  for (var s = 0u; s < src_count; s++) {
    let sp = sources[2u * s];
    let flux = sources[2u * s + 1u].rgb;
    let ox_mm = (sp.x - cx) * mm_per_px;
    let oy_mm = (sp.y - cy) * mm_per_px;

    if (has_halo) {
      let sep_mm = length(vec2f(dx_mm - ox_mm, dy_mm - oy_mm));
      let core_mm = max(0.5, params.halo.w);
      let u_r = 1.0 + (sep_mm * sep_mm) / (core_mm * core_mm);
      let scatter = 1.0 / (u_r * sqrt(u_r));
      color += flux * halo_coeff * (scatter * px_area_mm2);
    }

    if (!do_ghosts) { continue; }
    let r_src_mm = length(vec2f(ox_mm, oy_mm));
    let cos_phi = select(1.0, ox_mm / r_src_mm, r_src_mm > 1e-4);
    let sin_phi = select(0.0, oy_mm / r_src_mm, r_src_mm > 1e-4);
    let mx = dx_mm * cos_phi + dy_mm * sin_phi;
    let my = -dx_mm * sin_phi + dy_mm * cos_phi;

    let h = clamp(r_src_mm / max(half_diag_mm, 1e-4), 0.0, max_field);
    let f_pos = (h / max_field) * f32(field_count - 1u);
    let k0 = min(field_count - 2u, u32(floor(f_pos)));
    let k1 = k0 + 1u;
    let frac = f_pos - f32(k0);

    for (var g = 0u; g < pair_count; g++) {
      let idx0 = g * field_count + k0;
      let idx1 = g * field_count + k1;
      let m0 = ghost_meta[idx0];
      let m1 = ghost_meta[idx1];
      let a0 = m0.w > 0.5;
      let a1 = m1.w > 0.5;
      if (!a0 && !a1) { continue; }

      let x_min = select(select(m1.x, m0.x, a0), mix(m0.x, m1.x, frac), a0 && a1);
      let x_max = select(select(m1.y, m0.y, a0), mix(m0.y, m1.y, frac), a0 && a1);
      let y_half = select(select(m1.z, m0.z, a0), mix(m0.z, m1.z, frac), a0 && a1);

      if (mx < x_min || mx > x_max || abs(my) > y_half) { continue; }

      let u = (mx - x_min) / max(1e-5, x_max - x_min);
      let v = (my + y_half) / max(1e-5, 2.0 * y_half);

      var irrad = vec3f(0.0);
      var uv_iris = vec2f(0.0);
      var uv_wt = 0.0;
      if (a0) {
        let s0 = sample_ghost_slice(idx0, p_size, u, v);
        let w = (1.0 - frac);
        irrad += s0.rgb * w;
        let lw = (s0.rgb.r + s0.rgb.g + s0.rgb.b) * w;
        uv_iris += s0.uv * lw;
        uv_wt += lw;
      }
      if (a1) {
        let s1 = sample_ghost_slice(idx1, p_size, u, v);
        irrad += s1.rgb * frac;
        let lw = (s1.rgb.r + s1.rgb.g + s1.rgb.b) * frac;
        uv_iris += s1.uv * lw;
        uv_wt += lw;
      }

      if (max(irrad.r, max(irrad.g, irrad.b)) <= 1e-12) { continue; }
      let uv_norm = select(vec2f(0.0), uv_iris / uv_wt, uv_wt > 1e-18);
      let clip = glare_iris_clip(uv_norm.x, uv_norm.y, cos_phi, sin_phi);
      color += flux * irrad * (clip * px_area_mm2);
    }
  }

  plane_out[idx] = vec4f(max(color, vec3f(0.0)), 1.0);
}
