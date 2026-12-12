// #import ./splat-types.wgsl

struct SpikeSkyMini {
  pad0: vec4<f32>,
  pad1: vec4<f32>,
  pad2: vec4<f32>,
  pad3: vec4<f32>,
  pad4: vec4<f32>,
  pad5: vec4<f32>,
  sky_fx_cfg: vec4<f32>, // w = ccd_bleed
  pad7: vec4<f32>,
}

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> tile_bounds: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read_write> tile_counts: array<u32>;
@group(0) @binding(3) var<storage, read_write> tile_offsets: array<u32>;
@group(0) @binding(4) var<storage, read_write> spill_dispatch: array<u32>;
@group(0) @binding(5) var<storage, read_write> tile_cursors: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> tile_entries: array<u32>;
@group(0) @binding(7) var<storage, read_write> bright_spikes: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read> fg_trans_ro: array<vec4<f32>>;
@group(0) @binding(9) var<storage, read_write> prepped_spikes: array<PreppedSpike>;
@group(0) @binding(10) var<storage, read_write> spike_tile_masks: array<atomic<u32>>;
@group(0) @binding(11) var<uniform> u_sky_mini: SpikeSkyMini;

var<workgroup> sh_part: array<vec2<u32>, 256>;
var<workgroup> sh_peak: array<u32, 256>;

// Saturate the prefix once the first batch is full. Even if total demand exceeds
// 2^32, no later tile can wrap round and alias the beginning of the pool.
fn advance_prefix(prefix: vec2<u32>, count: u32, pool: u32) -> vec2<u32> {
  let scratch = select(0u, count, count > MAX_PRIMS_PER_TILE);
  return min(prefix + vec2<u32>(count, scratch), vec2<u32>(pool + 1u));
}

fn batch_offset(prefix: vec2<u32>, count: u32, pool: u32) -> u32 {
  // Empty tiles can always clear their pixels in the first raster, avoiding
  // a scan of every primitive for blank sky in the spill pass.
  if (count == 0u) {
    return 0u;
  }
  let end = advance_prefix(prefix, count, pool);
  return select(DEFERRED_TILE, prefix.x + prefix.y, end.x + end.y <= pool);
}

// Every primitive intersects a tile at most once. The renderer backs the pool
// with at least two words per slot, even for a single tile larger than the budget.
fn spill_workers(peak: u32, words: u32, tiles: u32) -> u32 {
  return min(min(tiles, 65535u), words / (2u * max(peak, 1u)));
}

@compute @workgroup_size(256)
fn clear_tiles(@builtin(global_invocation_id) gid: vec3<u32>) {
  let t = gid.x;
  // Even a one-tile viewport dispatches one workgroup. Each lane clears all its banks.
  if (t < MAX_BRIGHT_SPIKES) {
    let banks = spike_bank_count(obs.counts_pad.x);
    for (var bank = 0u; bank < banks; bank++) {
      atomicStore(&bright_spikes[bank * MAX_BRIGHT_SPIKES + t], 0u);
    }
  }
  let num_tiles = u32(obs.tile_cfg.z);
  if (t >= num_tiles) {
    return;
  }
  tile_counts[2u * t] = 0u;
  tile_counts[2u * t + 1u] = 0u;
  atomicStore(&tile_cursors[t], 0u);
}

@compute @workgroup_size(256)
fn prefix_sum_tiles(@builtin(local_invocation_index) tid: u32) {
  let num_tiles = u32(obs.tile_cfg.z);
  let max_pairs = u32(obs.tile_cfg.w);
  let chunk = (num_tiles + 255u) / 256u;
  let start_t = tid * chunk;
  let end_t = min(start_t + chunk, num_tiles);

  var part = vec2<u32>(0u);
  var peak = 0u;
  for (var t = start_t; t < end_t; t++) {
    let count = tile_counts[2u * t] + tile_counts[2u * t + 1u];
    part = advance_prefix(part, count, max_pairs);
    peak = max(peak, count);
  }
  sh_part[tid] = part;
  sh_peak[tid] = peak;
  workgroupBarrier();

  if (tid == 0u) {
    var total = vec2<u32>(0u);
    for (var i = 0u; i < 256u; i++) {
      let delta = sh_part[i];
      sh_part[i] = total;
      total = min(total + delta, vec2<u32>(max_pairs + 1u));
      peak = max(peak, sh_peak[i]);
    }
    var workers = 0u;
    if (total.x + total.y > max_pairs) {
      workers = spill_workers(peak, arrayLength(&tile_entries), num_tiles);
    }
    spill_dispatch[0] = workers;
    spill_dispatch[1] = 1u;
    spill_dispatch[2] = 1u;
  }
  workgroupBarrier();

  var prefix = sh_part[tid];
  for (var t = start_t; t < end_t; t++) {
    let count = tile_counts[2u * t] + tile_counts[2u * t + 1u];
    tile_offsets[t] = batch_offset(prefix, count, max_pairs);
    prefix = advance_prefix(prefix, count, max_pairs);
  }
}

@compute @workgroup_size(64)
fn scatter_tiles(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= obs.counts_pad.x) {
    return;
  }
  let b = tile_bounds[idx];
  let b_word = b.w;
  let prio_tag = b_word & 3u;
  if (prio_tag == 0u) {
    return;
  }

  let utx0 = unpack_tile_i16(b.x);
  let uty0 = unpack_tile_i16(b.x >> 16u);
  let utx1 = unpack_tile_i16(b.y);
  let uty1 = unpack_tile_i16(b.y >> 16u);
  let entry = tile_entry(b.z, idx, obs.counts_pad.x);

  let tiles_x_u = u32(obs.tile_cfg.x);
  let tiles_x_i = i32(tiles_x_u);
  let tiles_y_i = i32(u32(obs.tile_cfg.y));

  let ty_lo = max(uty0, 0);
  let ty_hi = min(uty1, tiles_y_i - 1);
  for (var ty: i32 = ty_lo; ty <= ty_hi; ty = ty + 1) {
    let span = conic_row_tile_span_i32(utx0, utx1, uty0, uty1, ty, tiles_x_i, b_word);
    if (span.x > span.y) {
      continue;
    }
    let row_off = u32(ty) * tiles_x_u;
    for (var tx: i32 = span.x; tx <= span.y; tx = tx + 1) {
      let t = row_off + u32(tx);
      let off = tile_offsets[t];
      if (off != DEFERRED_TILE) {
        let slot = atomicAdd(&tile_cursors[t], 1u);
        tile_entries[off + slot] = entry;
      }
    }
  }
}

// Each bank's atomicMax already picked the highest local index on a flux tie.
// Visit banks in ascending order, so equal flux favours the larger full index.
fn spike_winner(bucket: u32, slots: u32) -> u32 {
  var best_flux = 0u;
  var winner = 0xffffffffu;
  let banks = spike_bank_count(slots);
  for (var bank = 0u; bank < banks; bank++) {
    let key = atomicLoad(&bright_spikes[bank * MAX_BRIGHT_SPIKES + bucket]);
    let flux = key >> TILE_PRIM_INDEX_BITS;
    if (key != 0u && flux >= best_flux) {
      best_flux = flux;
      winner = (bank << TILE_PRIM_INDEX_BITS) | (key & TILE_PRIM_INDEX_MASK);
    }
  }
  return winner;
}

// Single-workgroup post-raster pass: precomputes dust-attenuated spike colours & scatters 256-bit masks into 64x64 screen tiles
@compute @workgroup_size(256)
fn build_spike_tile_masks(@builtin(local_invocation_index) tid: u32) {
  let w_scr = obs.screen_cfg.x;
  let h_scr = obs.screen_cfg.y;
  let w_u = max(u32(w_scr), 1u);
  let h_u = max(u32(h_scr), 1u);
  let mtx_cnt = (w_u + SPIKE_MACRO_TILE_PX - 1u) / SPIKE_MACRO_TILE_PX;
  let mty_cnt = (h_u + SPIKE_MACRO_TILE_PX - 1u) / SPIKE_MACRO_TILE_PX;
  let mask_words = mtx_cnt * mty_cnt * 8u;

  for (var i: u32 = tid; i < mask_words; i = i + 256u) {
    atomicStore(&spike_tile_masks[i], 0u);
  }
  workgroupBarrier();

  let win_idx = spike_winner(tid, obs.counts_pad.x);
  if (win_idx >= obs.counts_pad.x) {
    prepped_spikes[tid] = PreppedSpike(vec4<f32>(0.0), vec4<f32>(0.0));
    return;
  }

  let pay_base = spike_payload_offset(obs.counts_pad.x, win_idx);
  let cx_s = bitcast<f32>(atomicLoad(&bright_spikes[pay_base + 0u]));
  let cy_s = bitcast<f32>(atomicLoad(&bright_spikes[pay_base + 1u]));
  let col_s = unpack4x8unorm(atomicLoad(&bright_spikes[pay_base + 2u])).xyz;
  let signed_flux = bitcast<f32>(atomicLoad(&bright_spikes[pay_base + 3u]));
  // Unclamped f32 post-extinction integrated star flux (`f_tot_post`), unified across in-galaxy & placed 3D stars
  let f_tot_eff = clamp(select(abs(signed_flux), abs(signed_flux) * 2.5, signed_flux < 0.0), 0.0, 8.5e4);
  // Physical 1/r^2 Fraunhofer diffraction spike detection reach: r_vis ~ sqrt(F_tot), smooth from 14 px mini-spikes to 180 px beacons!
  let r_dyn = clamp(1.08 * sqrt(max(f_tot_eff, 1.0)), 14.0, 180.0);
  let ccd_bleed = u_sky_mini.sky_fx_cfg.w;
  let y_reach = select(r_dyn, max(r_dyn, 280.0), ccd_bleed > 0.01 && f_tot_eff > 450.0);
  let keep_layout_alive = fg_trans_ro[0].w * 0.0;
  prepped_spikes[tid] = PreppedSpike(
    vec4<f32>(cx_s, cy_s, r_dyn + keep_layout_alive, y_reach),
    vec4<f32>(col_s, f_tot_eff),
  );

  let mtx_i = i32(mtx_cnt);
  let mty_i = i32(mty_cnt);
  let x0 = clamp(i32(floor((cx_s - r_dyn) / f32(SPIKE_MACRO_TILE_PX))), 0, mtx_i - 1);
  let x1 = clamp(i32(floor((cx_s + r_dyn) / f32(SPIKE_MACRO_TILE_PX))), 0, mtx_i - 1);
  let y0 = clamp(i32(floor((cy_s - y_reach) / f32(SPIKE_MACRO_TILE_PX))), 0, mty_i - 1);
  let y1 = clamp(i32(floor((cy_s + y_reach) / f32(SPIKE_MACRO_TILE_PX))), 0, mty_i - 1);

  if (cx_s + r_dyn < 0.0 || cx_s - r_dyn >= w_scr || cy_s + y_reach < 0.0 || cy_s - y_reach >= h_scr) {
    return;
  }

  let word_idx = tid >> 5u;
  let bit_mask = 1u << (tid & 31u);
  for (var my: i32 = y0; my <= y1; my = my + 1) {
    let row_m = u32(my) * mtx_cnt;
    for (var mx: i32 = x0; mx <= x1; mx = mx + 1) {
      atomicOr(&spike_tile_masks[(row_m + u32(mx)) * 8u + word_idx], bit_mask);
    }
  }
}
