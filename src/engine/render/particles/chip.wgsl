// #import ../../simulate/particles/law.wgsl

@group(0) @binding(0) var<storage, read> batch_words: array<u32>;
@group(0) @binding(1) var<storage, read> sources_cfg: array<f32>;
@group(0) @binding(2) var<storage, read> sources_words: array<u32>;
@group(0) @binding(3) var<storage, read> sources_timing: array<u32>;
@group(0) @binding(4) var<storage, read> source_spans: array<u32>;
@group(0) @binding(5) var<storage, read_write> marks_buf: array<u32>;
@group(0) @binding(6) var<storage, read_write> lines_buf: array<u32>;
@group(0) @binding(7) var<storage, read_write> slot_meta_buf: array<u32>;

@compute @workgroup_size(64, 1, 1)
fn particle_batch_main(@builtin(global_invocation_id) gid: vec3u) {
  let idx: u32 = gid.x;
  let total_slots: u32 = batch_words[0u];
  let max_slots: u32 = batch_words[1u];
  let source_count: u32 = batch_words[2u];

  if (idx >= total_slots) {
    return;
  }
  if (idx >= max_slots) {
    if (idx == max_slots && max_slots > 0u) {
      let last_meta: u32 = (max_slots - 1u) * 4u + 3u;
      slot_meta_buf[last_meta] = slot_meta_buf[last_meta] | 1u;
    }
    return;
  }

  var src_idx: u32 = 0u;
  for (var s: u32 = 0u; s < source_count; s = s + 1u) {
    let span_start: u32 = source_spans[s * 4u];
    let span_len: u32 = source_spans[s * 4u + 1u];
    if (idx >= span_start && idx < span_start + span_len) {
      src_idx = s;
      break;
    }
  }

  let span_base: u32 = src_idx * 4u;
  let local_k: u32 = idx - source_spans[span_base];
  let first_lo: u32 = source_spans[span_base + 2u];
  let first_hi: u32 = source_spans[span_base + 3u];

  let cfg_base: u32 = src_idx * 46u;
  var cfg: array<f32, 46>;
  for (var c: u32 = 0u; c < 46u; c = c + 1u) {
    cfg[c] = sources_cfg[cfg_base + c];
  }

  let words_base: u32 = src_idx * 8u;
  var words: array<u32, 8>;
  for (var w: u32 = 0u; w < 8u; w = w + 1u) {
    words[w] = sources_words[words_base + w];
  }

  let timing_base: u32 = src_idx * 9u;
  var timing_words: array<u32, 9>;
  for (var t: u32 = 0u; t < 9u; t = t + 1u) {
    timing_words[t] = sources_timing[timing_base + t];
  }

  let grid_exp: u32 = timing_words[4u];
  var grid_step_s: f32 = 1.0;
  if (grid_exp < 32u) {
    grid_step_s = 1.0 / f32(1u << (32u - grid_exp));
  } else if (grid_exp > 32u) {
    grid_step_s = f32(1u << (grid_exp - 32u));
  }

  let stride_group: u32 = max(words[3u], 1u);
  let slot_index: u32 = local_k * stride_group;
  let slot_info: array<f32, 5> = particle_slot_timing(
    words[0u],
    first_lo,
    first_hi,
    slot_index,
    timing_words,
    grid_step_s,
  );

  let num_lo: u32 = particle_add32(first_lo, slot_index);
  let num_hi: u32 = particle_add32(first_hi, select(0u, 1u, num_lo < first_lo));
  let state: array<f32, 14> = particle_evaluate(
    cfg,
    words,
    num_lo,
    num_hi,
    slot_info[0u],
    slot_info[1u],
    grid_step_s,
    slot_info[2u],
    slot_info[3u],
  );

  let is_alive: bool = state[0u] > 0.5;
  let px: f32 = state[3u];
  let py: f32 = state[4u];
  let pz: f32 = state[5u];
  let vx: f32 = state[6u];
  let vy: f32 = state[7u];
  let vz: f32 = state[8u];
  let diam_m: f32 = state[9u];
  let steps_u: u32 = u32(max(state[13u], 0.0));

  let bad_num: bool = !(px == px && py == py && pz == pz && abs(px) < 1e30 && abs(py) < 1e30 && abs(pz) < 1e30);
  let fault_bits: u32 = select(0u, 2u, bad_num);
  let alive_u: u32 = select(0u, 1u, is_alive && !bad_num);
  let meta_base: u32 = idx * 4u;
  slot_meta_buf[meta_base + 0u] = alive_u;
  slot_meta_buf[meta_base + 1u] = u32(max(state[1u], 0.0));
  slot_meta_buf[meta_base + 2u] = steps_u;
  slot_meta_buf[meta_base + 3u] = fault_bits;

  let mbase: u32 = idx * 12u;
  let lbase: u32 = idx * 16u;

  if (alive_u == 0u) {
    for (var z: u32 = 0u; z < 12u; z = z + 1u) {
      marks_buf[mbase + z] = 0u;
    }
    for (var z: u32 = 0u; z < 16u; z = z + 1u) {
      lines_buf[lbase + z] = 0u;
    }
    return;
  }

  let colour: u32 = particle_tint(words[4u], diam_m * cfg[45u]);
  let shape_code: u32 = words[5u];
  let frame_idx: u32 = words[6u];
  let shutter_s: f32 = cfg[43u];

  marks_buf[mbase + 0u] = bitcast<u32>(px);
  marks_buf[mbase + 1u] = bitcast<u32>(py);
  marks_buf[mbase + 2u] = bitcast<u32>(pz);
  marks_buf[mbase + 3u] = colour;
  marks_buf[mbase + 4u] = 0u;
  marks_buf[mbase + 5u] = 0u;
  marks_buf[mbase + 6u] = 0u;
  marks_buf[mbase + 7u] = frame_idx;
  marks_buf[mbase + 8u] = 0u;
  marks_buf[mbase + 9u] = bitcast<u32>(1.0);
  marks_buf[mbase + 10u] = shape_code;
  marks_buf[mbase + 11u] = bitcast<u32>(diam_m);

  let tx: f32 = px - vx * shutter_s;
  let ty: f32 = py - vy * shutter_s;
  let tz: f32 = pz - vz * shutter_s;

  lines_buf[lbase + 0u] = bitcast<u32>(px);
  lines_buf[lbase + 1u] = bitcast<u32>(py);
  lines_buf[lbase + 2u] = bitcast<u32>(pz);
  lines_buf[lbase + 3u] = colour;
  lines_buf[lbase + 4u] = 0u;
  lines_buf[lbase + 5u] = 0u;
  lines_buf[lbase + 6u] = 0u;
  lines_buf[lbase + 7u] = frame_idx;

  lines_buf[lbase + 8u] = bitcast<u32>(tx);
  lines_buf[lbase + 9u] = bitcast<u32>(ty);
  lines_buf[lbase + 10u] = bitcast<u32>(tz);
  lines_buf[lbase + 11u] = colour;
  lines_buf[lbase + 12u] = 0u;
  lines_buf[lbase + 13u] = 0u;
  lines_buf[lbase + 14u] = 0u;
  lines_buf[lbase + 15u] = frame_idx;
}
