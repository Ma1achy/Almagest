// #import ../../../core/random/lattice.wgsl
// #import ../../../core/math/integration/ray-step.wgsl
// #import ../../../engine/render/shaders/phase.wgsl

// source: engine/render/volume/bindings.ts VT_FLOW_BINDINGS (27..30) and live-jets/cost.py stepping parameters.
const FL_STEP_CELLS: f32 = 1.5;
const FL_FOOT_SCALE: f32 = 0.5;
const FL_MAP_MAX_LOD: f32 = 2.0;
const FL_SMALL_PX: f32 = 75.0;

struct FlRecord {
  origin_scale: vec4f,
  axis_x_star: vec4f,
  axis_y_star: vec4f,
  axis_z_star: vec4f,
  dims_levels: vec4f,
  decades_dust_kind: vec4f,
  channel_share: vec4f,
  channel_lines: vec4f,
  block_dims: vec4f,
  spare: vec4f,
}

struct FlSpanResult {
  light_rgb: vec3f,
  tau_dust: f32,
  steps: u32,
  reads: u32,
}

@group(1) @binding(27) var<storage, read> fl_records: array<FlRecord>;
@group(1) @binding(28) var t_flow_vol: texture_3d<f32>;
@group(1) @binding(29) var t_flow_map: texture_3d<u32>;
@group(1) @binding(30) var s_flow: sampler;

// source: live-jets/bake.py decode, logarithmic 8-bit code to normalised emissivity.
fn fl_decode_log(code: vec4f, decades: f32) -> vec4f {
  let powered = pow(vec4f(10.0), (code - vec4f(1.0)) * decades);
  return select(vec4f(0.0), powered, code > vec4f(0.0));
}

fn fl_box_bounds(ro: vec3f, rd: vec3f, dims: vec3f) -> vec2f {
  let safe_rd = select(rd, vec3f(1e-9), abs(rd) < vec3f(1e-9));
  let inv_rd = vec3f(1.0) / safe_rd;
  let t_a = -ro * inv_rd;
  let t_b = (dims - ro) * inv_rd;
  let t_lo = min(t_a, t_b);
  let t_hi = max(t_a, t_b);
  return vec2f(max(t_lo.x, max(t_lo.y, t_lo.z)), min(t_hi.x, min(t_hi.y, t_hi.z)));
}

// source: live-jets/cost.py walk, steps a ray through one stored-flow volume using its 8^3 block clearance map.
fn fl_march_span(
  rec_idx: u32,
  ro_cells: vec3f,
  rd_cells: vec3f,
  t_enter: f32,
  t_exit: f32,
  texel_cells: f32,
  band_r: vec3f,
  band_g: vec3f,
  band_b: vec3f,
  ext_rgb: vec3f,
  jitter: f32,
) -> FlSpanResult {
  let rec = fl_records[rec_idx];
  let dims = rec.dims_levels.xyz;
  let levels = rec.dims_levels.w;
  let bounds = fl_box_bounds(ro_cells, rd_cells, dims);
  var t_cur = max(t_enter, bounds.x);
  let t_end = min(t_exit, bounds.y);
  var acc_rgb = vec3f(0.0);
  var acc_tau = 0.0;
  var steps: u32 = 0u;
  var reads: u32 = 0u;
  if (t_end <= t_cur) {
    return FlSpanResult(acc_rgb, acc_tau, steps, reads);
  }
  let small = clamp(2.0 - dims.x / max(texel_cells * FL_SMALL_PX, 1e-6), 0.0, 1.0);
  let lod = clamp(log2(max(texel_cells * (FL_FOOT_SCALE + (1.25 - FL_FOOT_SCALE) * small), 1.0)), 0.0, max(levels - 1.0, 0.0));
  let step_cells = FL_STEP_CELLS * (1.0 - 0.5 * small) * exp2(floor(lod));
  let use_map = lod <= FL_MAP_MAX_LOD;
  let coarse_bits = lod > 1.0;
  let safe_rd = select(rd_cells, vec3f(1e-9), abs(rd_cells) < vec3f(1e-9));
  let inv_rd = vec3f(1.0) / safe_rd;
  let blk_max = max(vec3i(rec.block_dims.xyz) - vec3i(1), vec3i(0));
  t_cur += step_cells * clamp(jitter, 0.0, 1.0);

  for (var iter: u32 = 0u; iter < 512u; iter++) {
    if (t_cur >= t_end) { break; }
    let pos = ro_cells + t_cur * rd_cells;
    steps += 1u;
    if (use_map) {
      let b_coord = clamp(vec3i(floor(pos * 0.125)), vec3i(0), blk_max);
      let packed_word = textureLoad(t_flow_map, b_coord, 0).x;
      let clear_n = select(packed_word & 15u, (packed_word >> 4u) & 15u, coarse_bits);
      if (clear_n > 0u) {
        let cf = f32(clear_n);
        let bf = vec3f(b_coord);
        let face = select(bf - vec3f(cf) + vec3f(1.0), bf + vec3f(cf), rd_cells > vec3f(0.0)) * 8.0;
        let run = (face - pos) * inv_rd;
        let skip_dist = min(run.x, min(run.y, run.z));
        t_cur += ray_step(t_cur, skip_dist + 0.05, 0.05);
        continue;
      }
    }
    let uvw = clamp(pos / dims, vec3f(0.0), vec3f(1.0));
    let raw_code = textureSampleLevel(t_flow_vol, s_flow, uvw, lod);
    reads += 1u;
    let decoded = fl_decode_log(raw_code, rec.decades_dust_kind.x);
    let groups = decoded.xyz * rec.channel_share.xyz * rec.channel_lines.xyz;
    let dt = min(step_cells, t_end - t_cur);
    let trans = exp(-acc_tau * ext_rgb);
    let emit = vec3f(dot(groups, band_r), dot(groups, band_g), dot(groups, band_b));
    acc_rgb += emit * dt * trans;
    acc_tau += decoded.w * rec.decades_dust_kind.y * dt;
    t_cur += ray_step(t_cur, step_cells, 0.0);
  }
  return FlSpanResult(acc_rgb, acc_tau, steps, reads);
}

// source: jets-nuclei/nucleus.py & engine/render/shaders/phase.wgsl, nuclear dust scattering phase and attenuation.
fn fl_torus_scatter(pos_pc: vec3f, ray_dir: vec3f, tau_centre: f32, k_rel: f32, g_asym: f32) -> f32 {
  let dist = max(length(pos_pc), 1e-6);
  let cos_sc = -dot(pos_pc, ray_dir) / dist;
  let ph = phase_hg(cos_sc, g_asym) / INV_FOUR_PI;
  return exp(-tau_centre * k_rel) * ph + 0.22 * exp(-0.30 * tau_centre * k_rel);
}

// source: jets-nuclei/field.py, relativistic Doppler factor for a beam segment.
fn fl_doppler_factor(tangent: vec3f, view_dir: vec3f, beta_c: f32) -> f32 {
  let beta = clamp(beta_c, 0.0, 0.9975);
  let gamma = inverseSqrt(1.0 - beta * beta);
  let mu = dot(view_dir, tangent);
  return 1.0 / (gamma * (1.0 - beta * mu));
}

fn fl_pixel_jitter(pixel: vec2u, seed: u32) -> f32 {
  return f32(lattice_gas(pixel.x, pixel.y, 77u, seed)) / 4294967296.0;
}
