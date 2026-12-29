// #import ./tile-slot.wgsl
// #import ./splat-types.wgsl

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> tile_bounds: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read_write> tile_counts: array<u32>;
@group(0) @binding(3) var<storage, read_write> tile_offsets: array<u32>;
@group(0) @binding(4) var<storage, read_write> spill_dispatch: array<u32>;
@group(0) @binding(5) var<storage, read_write> tile_cursors: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> tile_entries: array<u32>;
@group(0) @binding(7) var<storage, read_write> bright_spikes: array<atomic<u32>>;

@group(0) @binding(8) var<storage, read> projected: array<TileProjectedPrim>;

@group(0) @binding(9) var<storage, read> lod_weights: array<f32>;

var<workgroup> sh_part: array<vec2<u32>, 256>;
var<workgroup> sh_peak: array<u32, 256>;
var<workgroup> pool_end: u32;
var<workgroup> sh_sorts: array<u32, 256>;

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

fn retained_words(pool: u32, words: u32, peak: u32) -> u32 {
  return min(pool, words - 2u * peak);
}

@compute @workgroup_size(256)
fn clear_tiles(@builtin(global_invocation_id) gid: vec3<u32>) {
  let t = gid.x;
  let num_tiles = u32(obs.tile_cfg.z);
  if (t >= num_tiles) {
    return;
  }
  if (t == 0u) { tile_counts[2u*num_tiles] = 0u; }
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
  var sorts = 0u;
  for (var t = start_t; t < end_t; t++) {
    let count = tile_counts[2u * t] + tile_counts[2u * t + 1u];
    part = advance_prefix(part, count, max_pairs);
    peak = max(peak, count);
    sorts += u32(count > SHORT_SORT_LIMIT);
  }
  sh_part[tid] = part;
  sh_peak[tid] = peak;
  sh_sorts[tid] = sorts;
  workgroupBarrier();

  if (tid == 0u) {
    var total = vec2<u32>(0u);
    var groups = 0u;
    for (var i = 0u; i < 256u; i++) {
      let delta = sh_part[i];
      sh_part[i] = total;
      total = min(total + delta, vec2<u32>(max_pairs + 1u));
      peak = max(peak, sh_peak[i]);
      let n = sh_sorts[i];
      sh_sorts[i] = groups;
      groups += n;
    }
    var workers = 0u;
    pool_end = max_pairs;
    if (total.x + total.y > max_pairs) {
      let words = arrayLength(&tile_entries);
      pool_end = retained_words(max_pairs, words, peak);
      workers = spill_workers(peak, words - pool_end, num_tiles);
    }
    spill_dispatch[0] = workers;
    spill_dispatch[1] = 1u;
    spill_dispatch[2] = 1u;
    // Short lists use a separate rank sort. Only longer lists use
    // the indirect sort. Their ids follow the offsets, then their count.
    spill_dispatch[3] = min(groups, SORT_GROUPS_X);
    spill_dispatch[4] = (groups + SORT_GROUPS_X - 1u) / SORT_GROUPS_X;
    spill_dispatch[5] = 1u;
    tile_offsets[2u * num_tiles] = groups;
    tile_offsets[2u * num_tiles + 1u] = pool_end;
  }
  workgroupBarrier();

  var prefix = sh_part[tid];
  var next_sort = num_tiles + sh_sorts[tid];
  for (var t = start_t; t < end_t; t++) {
    let count = tile_counts[2u * t] + tile_counts[2u * t + 1u];
    tile_offsets[t] = batch_offset(prefix, count, pool_end);
    if (count > SHORT_SORT_LIMIT) {
      tile_offsets[next_sort] = t;
      next_sort++;
    }
    prefix = advance_prefix(prefix, count, max_pairs);
  }
}

@compute @workgroup_size(64)
fn scatter_tiles(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
) {
  // Adjacent lanes share a splat and stripe its row across the SIMD group.
  // Flatten the extra dispatch dimension so large catalogues still fit.
  let lanes = groups.y;
  let idx = tile_slot((gid.x + gid.y * groups.x * 64u) / lanes, false);
  let lane = gid.x % lanes;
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

  if ((b_word & 8u) != 0u) {
    let axes = projected[idx].a_row2.xy;
    let mu = projected[idx].mu_qmax.xyz;
    let scale = -.70710678 / mu.z;
    let first = max(vec2i(utx0,uty0),vec2i(0))*16;
    let end = min(vec2i(utx1,uty1)+1,vec2i(tiles_x_i,tiles_y_i))*16;
    for (var axis=0u; axis<2u; axis++) {
      for (var i=first[axis]+i32(lane); i<end[axis]; i+=i32(lanes)) {
        let delta = (f32(i)+.5)-mu[axis];
        let w = erf_approx_f32((delta+.5)*scale) - erf_approx_f32((delta-.5)*scale);
        tile_counts[u32(i32(axes[axis])+i)] = bitcast<u32>(w);
      }
    }
  }
  let ty_lo = max(uty0, 0);
  let ty_hi = min(uty1, tiles_y_i - 1);
  for (var ty: i32 = ty_lo; ty <= ty_hi; ty = ty + 1) {
    let span = conic_row_tile_span_i32(utx0, utx1, uty0, uty1, ty, tiles_x_i, b_word);
    if (span.x > span.y) {
      continue;
    }
    let row_off = u32(ty) * tiles_x_u;
    for (var tx = span.x + i32(lane); tx <= span.y; tx += i32(lanes)) {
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
