// #import ./splat-types.wgsl

// Pass 4: Deterministic workgroup-local Bitonic Sort per 16x16 screen tile.
// Sorts 4,096 packed keys or full u32 indices front-to-back in exactly 16,384 B
// shared SRAM (the guaranteed WebGPU workgroup storage limit), tie-breaking deterministically by prim_idx.

@group(0) @binding(12) var<uniform> first_row: u32;
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(2) var<storage, read_write> tile_offsets: array<u32>;
@group(0) @binding(3) var<storage, read_write> tile_cursors: array<u32>;
@group(0) @binding(4) var<storage, read_write> tile_entries: array<u32>;
@group(0) @binding(7) var<storage, read> tile_bounds: array<vec4<u32>>;

// The fused spill kernel also needs the raster cache in its 16 KiB workgroup.
override RUN_SIZE: u32 = MAX_PRIMS_PER_TILE;
var<workgroup> sh_packed: array<u32, RUN_SIZE>;

// Guard padding before reading tile_bounds. Both paths saturate depth to 8190
// and break ties by the complete primitive index, with no rank bits included.
fn tile_entry_after(a: u32, b: u32, wide: bool) -> bool {
  if (!wide || a == 0xffffffffu || b == 0xffffffffu) {
    return a > b;
  }
  let da = min(tile_bounds[a].z & 0x1fffu, 8190u);
  let db = min(tile_bounds[b].z & 0x1fffu, 8190u);
  return da > db || (da == db && a > b);
}

// Each key is unique within a tile. Its rank in the other run plus its local
// rank gives a unique destination, independent of the atomic scatter order.
fn merge_rank(key: u32, start: u32, count: u32, wide: bool) -> u32 {
  var lo = 0u;
  var hi = count;
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    if (tile_entry_after(key, tile_entries[start + mid], wide)) {
      lo = mid + 1u;
    } else {
      hi = mid;
    }
  }
  return lo;
}

fn merge_position(src: u32, count: u32, width: u32, i: u32, key: u32, wide: bool) -> u32 {
  let pair = i & ~(2u * width - 1u);
  let other = min(pair + select(width, 0u, (i & width) != 0u), count);
  let rank = merge_rank(key, src + other, min(width, count - other), wide);
  return pair + (i & (width - 1u)) + rank;
}

fn sort_run(off: u32, cnt: u32, tid: u32, wide: bool) {
  if (cnt <= 1u) {
    return;
  }
  let n_pow2 = 1u << (32u - countLeadingZeros(cnt - 1u));
  for (var base: u32 = 0u; base < n_pow2; base = base + 256u) {
    let i = base + tid;
    if (i < n_pow2) {
      if (i < cnt) {
        sh_packed[i] = tile_entries[off + i];
      } else {
        sh_packed[i] = 0xffffffffu;
      }
    }
  }
  workgroupBarrier();

  // Rank short packed lists without bitonic barriers.
  // Unique primitive indices guarantee disjoint ranks. The load barrier
  // above is sufficient even on devices with smaller subgroups.
  if (!wide && cnt <= 128u) {
    if (tid < cnt) {
      let key = sh_packed[tid];
      var rank = 0u;
      // n_pow2 pads with UINT_MAX. Handle the two-key case separately.
      if (cnt == 2u) {
        rank = u32(sh_packed[tid ^ 1u] < key);
      } else {
        for (var i = 0u; i < cnt; i += 4u) {
          rank += u32(sh_packed[i] < key) + u32(sh_packed[i+1u] < key)
                + u32(sh_packed[i+2u] < key) + u32(sh_packed[i+3u] < key);
        }
      }
      tile_entries[off + rank] = key;
    }
    return;
  }

  // One comparator per lane suffices for up to 512 packed keys.
  // Insert a zero at the stride bit of tid to get the low pair index.
  // Each stage visits disjoint pairs and preserves the bitonic directions.
  if (!wide && n_pow2 <= 512u) {
    for (var size = 2u; size <= n_pow2; size *= 2u) {
      for (var stride = size >> 1u; stride > 0u; stride >>= 1u) {
        if (tid < n_pow2 / 2u) {
          let i = tid + (tid & ~(stride - 1u));
          let a = sh_packed[i];
          let b = sh_packed[i + stride];
          let ascending = (i & size) == 0u;
          sh_packed[i] = select(max(a, b), min(a, b), ascending);
          sh_packed[i + stride] = select(min(a, b), max(a, b), ascending);
        }
        workgroupBarrier();
      }
    }
    if (tid < cnt) { tile_entries[off + tid] = sh_packed[tid]; }
    if (tid + 256u < cnt) { tile_entries[off + tid + 256u] = sh_packed[tid + 256u]; }
    return;
  }

  let half_n = n_pow2 >> 1u;
  let num_passes = (half_n + 255u) >> 8u;
  var k: u32 = 2u;
  while (k <= n_pow2) {
    var j: u32 = k >> 1u;
    while (j > 0u) {
      let low_mask = j - 1u;
      for (var pass_p: u32 = 0u; pass_p < num_passes; pass_p = pass_p + 1u) {
        let p_idx = tid + pass_p * 256u;
        if (p_idx < half_n) {
          let i = ((p_idx & ~low_mask) << 1u) | (p_idx & low_mask);
          let ixj = i + j;
          let pa = sh_packed[i];
          let pb = sh_packed[ixj];
          let ascending = (i & k) == 0u;
          if (tile_entry_after(pa, pb, wide) == ascending) {
            sh_packed[i] = pb;
            sh_packed[ixj] = pa;
          }
        }
      }
      workgroupBarrier();
      j = j >> 1u;
    }
    k = k << 1u;
  }

  for (var base: u32 = 0u; base < cnt; base = base + 256u) {
    let i = base + tid;
    if (i < cnt) {
      tile_entries[off + i] = sh_packed[i];
    }
  }
}

// One workgroup owns both slices throughout, so storageBarrier suffices between
// merge passes. Return the final slice to avoid a full copy on odd pass counts.
fn sort_tile(off: u32, cnt: u32, tid: u32) -> u32 {
  let wide = wide_tile_indices(obs.counts_pad.x);
  if (cnt <= RUN_SIZE) {
    sort_run(off, cnt, tid, wide);
    return off;
  }

  for (var base = 0u; base < cnt; base += RUN_SIZE) {
    sort_run(off + base, min(RUN_SIZE, cnt - base), tid, wide);
    workgroupBarrier();
  }

  var src = off;
  var dst = off + cnt;
  for (var width = RUN_SIZE; width < cnt; width *= 2u) {
    storageBarrier();
    for (var i = tid; i < cnt; i += 256u) {
      let key = tile_entries[src + i];
      let pos = merge_position(src, cnt, width, i, key, wide);
      tile_entries[dst + pos] = key;
    }
    let tmp = src;
    src = dst;
    dst = tmp;
  }
  return src;
}

@compute @workgroup_size(256)
fn sort_tiles(
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(local_invocation_index) tid: u32,
) {
  // The prefix pass lists the tiles exceeding SHORT_SORT_LIMIT after
  // the offsets, followed by their count.
  let num_tiles = u32(obs.tile_cfg.z);
  let index = wid.y * SORT_GROUPS_X + wid.x;
  if (tid == 0u) {
    sh_packed[1] = 0u;
    if (index < tile_offsets[2u * num_tiles]) {
      let t = tile_offsets[num_tiles + index];
      sh_packed[0] = tile_offsets[t];
      sh_packed[1] = tile_cursors[t];
      sh_packed[2] = t;
    }
  }
  let off = workgroupUniformLoad(&sh_packed[0]);
  let cnt = workgroupUniformLoad(&sh_packed[1]);
  let tile_id = workgroupUniformLoad(&sh_packed[2]);
  if (cnt <= 1u) {
    return;
  }
  workgroupBarrier();
  let sorted = sort_tile(off, cnt, tid);
  if (tid == 0u && sorted != off) {
    tile_offsets[tile_id] = sorted;
  }
}

// Short lists need only the key and the saturated depth per lane.
// A separate dispatch avoids allocating 16 KiB for every small sort.
var<workgroup> short_keys: array<vec2u, SHORT_SORT_LIMIT>;

@compute @workgroup_size(SHORT_SORT_LIMIT)
fn sort_short(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) tid: u32) {
  let tile = wid.y * u32(obs.tile_cfg.x) + wid.x;
  let count = tile_cursors[tile];
  let off = tile_offsets[tile];
  let live = count > 1u && count <= SHORT_SORT_LIMIT && off != DEFERRED_TILE && tid < count;
  if (live) {
    let key = tile_entries[off + tid];
    var depth = 0u;
    if (wide_tile_indices(obs.counts_pad.x)) {
      depth = min(tile_bounds[key].z & 0x1fffu, 8190u);
    }
    short_keys[tid] = vec2u(depth, key);
  }
  workgroupBarrier();
  // All storage reads must finish before any lane overwrites its slice.
  storageBarrier();
  if (live) {
    let key = short_keys[tid];
    var rank = 0u;
    for (var i = 0u; i < count; i++) {
      let other = short_keys[i];
      rank += u32(other.x < key.x || (other.x == key.x && other.y < key.y));
    }
    tile_entries[off + rank] = key.y;
  }
}
