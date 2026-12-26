// #import ./tile-sort.wgsl
// #import ../../light/sky/hash.wgsl
// #import ../../volume/shaders/packed-light.wgsl
// #import ../../volume/shaders/dust-knots.wgsl

// Only resolved sources reach the tile lists. The march supplies the sky and column.
@group(0) @binding(1) var<storage, read> proj_prims: array<TileProjectedPrim>;
// Light and tau_V. One vec2 per pixel on live frames, the light packed; two otherwise.
@group(0) @binding(5) var<storage, read_write> fg_emission: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> fg_trans: array<vec4<f32>>;
@group(0) @binding(8) var<storage, read> axis_cache: array<f32>;
var<workgroup> sh_axes: array<vec2f,64>;
const CHUNK_SIZE = 64u;
// Dust volume march (dust-volume-march.wgsl): tau-level depths, end depth,
// total tau_V and attenuated dust emission at half resolution.
@group(0) @binding(19) var t_dv_a: texture_2d<f32>;
@group(0) @binding(20) var t_dv_b: texture_2d<f32>;
@group(0) @binding(21) var t_dv_t: texture_2d<f32>;
// The star system in front (engine/body/shaders/trace.wgsl): the share that passes, and its distance in km.
@group(0) @binding(22) var layer_through: texture_2d<f32>;
@group(0) @binding(23) var layer_dist: texture_2d<f32>;

// Dust no longer reaches the tile lists in the full scene (cull). Every
// other contribution takes the volume's transmittance at its own depth.
// tau(t) is piecewise linear: segment k carries dv_amount[k] of tau_V
// between depths dv_start[k] and dv_end[k] (bilinear over four march texels).
var<private> dv_amount_lo: vec4f;
var<private> dv_amount_hi: vec4f;
var<private> dv_start_lo: vec4f;
var<private> dv_start_hi: vec4f;
var<private> dv_inv_lo: vec4f;
var<private> dv_inv_hi: vec4f;

// Returns (total tau_V, emission rgb) and fills the private segment table.
// Each march texel stores the depths of the start, the six interior
// knots (dv_knot) and the end of its column. Blend depths weighted by column.
fn dv_setup(px: u32, py: u32) -> vec4f {
  let dims = vec2<i32>(textureDimensions(t_dv_t));
  let u = march_place(vec2f(f32(px), f32(py)), dims, obs.screen_cfg.y);
  let j0 = vec2<i32>(floor(u));
  let fr = u - floor(u);
  var sum = vec4f(0.);
  var m_lo = vec4f(0.);
  var m_hi = vec4f(0.);
  var mass = 0.;
  for (var c = 0; c < 4; c++) {
    let off = vec2<i32>(c & 1, c >> 1);
    let j = clamp(j0 + off, vec2<i32>(0), dims - 1);
    let wv = select(1. - fr, fr, off == vec2<i32>(1));
    let w = wv.x * wv.y;
    let tt = textureLoad(t_dv_t, j, 0);
    sum += w * tt;
    let wt = w * tt.x;
    mass += wt;
    m_lo += wt * textureLoad(t_dv_a, j, 0);
    m_hi += wt * textureLoad(t_dv_b, j, 0);
  }
  // Depths: start, q1..q6, end. Segment k runs from depth k-1 to depth k.
  let d_lo = m_lo / max(mass, 1e-20);
  var d_hi = m_hi / max(mass, 1e-20);
  let steps = dv_knot_steps(sum.x);
  dv_amount_lo = steps[0];
  dv_amount_hi = steps[1];
  let e_lo = vec4f(d_lo.y, d_lo.z, d_lo.w, d_hi.x);
  let e_hi = vec4f(d_hi.y, d_hi.z, d_hi.w, d_hi.w + 1.);
  dv_start_lo = d_lo;
  dv_start_hi = vec4f(d_hi.x, d_hi.y, d_hi.z, d_hi.w);
  dv_inv_lo = 1. / max(e_lo - dv_start_lo, vec4f(1e-7));
  dv_inv_hi = 1. / max(e_hi - dv_start_hi, vec4f(1e-7));
  return sum;
}

fn dv_tau(t: f32) -> f32 {
  let lo = clamp((t - dv_start_lo) * dv_inv_lo, vec4f(0.), vec4f(1.));
  let hi = clamp((t - dv_start_hi) * dv_inv_hi, vec4f(0.), vec4f(1.));
  return dot(dv_amount_lo, lo) + dot(dv_amount_hi, hi);
}

// Cubic B-spline assignment is a four-box convolution. Translated
// weights sum to one and have variance 1/3 px² at every subpixel phase.
// In particular a centred star still illuminates the adjacent pixels.
fn stellar_weight(offset: f32) -> f32 {
  let x = abs(offset);
  let tail = max(0.0, 2.0 - x);
  return select(tail*tail*tail, 4.0 - x*x*(6.0 - 3.0*x), x < 1.0) / 6.0;
}

// A measured source keeps its catalogue normalisation at a clipped edge.
fn catalogue_axis(pixel: f32, centre: f32, extent: f32) -> f32 {
  let w = stellar_weight(pixel - centre);
  if (min(centre, extent-centre) >= 1.5) { return w; }
  var norm = 0.;
  for (var i = max(.5, ceil(centre-2.5)+.5); i < min(extent, centre+2.); i += 1.) {
    norm += stellar_weight(i-centre);
  }
  return w / max(norm, 1e-20);
}

var<workgroup> sh_point: array<vec4f, 64>;
var<workgroup> sh_flux_qmax: array<vec4f, 64>;
var<workgroup> sh_tile_meta: vec2u;

// Four independent strips retain the parent tile's affine origin and list.
// A strip has exactly one loader per chunk entry. Spill still owns a full tile.
@compute @workgroup_size(16, 4, 1)
fn main(
  @builtin(workgroup_id) local_tile: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let wid = local_tile + vec3<u32>(0u, first_row, 0u);
  let tid = lid.y * 16u + lid.x;
  let tiles_x = u32(obs.tile_cfg.x);
  let tile_id = wid.y * tiles_x + wid.x;
  if (tid == 0u) {
    sh_tile_meta = vec2<u32>(tile_offsets[tile_id], tile_cursors[tile_id]);
  }
  let info = workgroupUniformLoad(&sh_tile_meta);
  if (info.y == 0u && composes_empty(obs)) { return; }
  if (info.x != DEFERRED_TILE) {
    raster_tile(wid.xy, lid.xy + vec2u(0, local_tile.z * 4u), tid, info.x, info.y);
  }
}

fn raster_tile(wid: vec2<u32>, lid: vec2<u32>, tid: u32, tile_off: u32, tile_cnt: u32) {
  let w_u = u32(obs.screen_cfg.x);
  let h_u = u32(obs.screen_cfg.y);
  let px = wid.x * 16u + lid.x;
  let py = wid.y * 16u + lid.y;
  let inside = (px < w_u) && (py < h_u);

  let xp = f32(px) + .5;
  let yp = f32(py) + .5;
  let k_ext = obs.k_ext_flags.xyz;
  let present_mode = obs.counts_pad.z;
  let debug_mode = select(0u, obs.counts_pad.w, present_mode == 1u);
  let is_scatter_debug = debug_mode == 6u;
  var dv_pixel = vec4f(0);
  if (inside) { dv_pixel = dv_setup(px, py); }
  // Light from behind a body is cut here, once: the march's and each star's.
  var passes = vec3f(1);
  var body_depth = 1e30;
  if (has_layer(obs) && inside) {
    let km = textureLoad(layer_dist, vec2u(px, py), 0).x;
    if (km > 0.) {
      passes = textureLoad(layer_through, vec2u(px, py), 0).rgb;
      let slope = (vec2f(xp, yp) - .5 * obs.screen_cfg.xy) / obs.reserved0.y;
      body_depth = km * obs.layer_cfg.y / sqrt(1. + dot(slope, slope)) - obs.screen_cfg.z;
      dv_pixel = vec4f(dv_pixel.x, dv_pixel.yzw * passes);
    }
  }
  var accum_rgb = vec3<f32>(0.0);
  var overdraw = 0.;
  for (var base = 0u; base < tile_cnt; base += CHUNK_SIZE) {
    let batch_len = min(CHUNK_SIZE, tile_cnt - base);
    if (tid < batch_len) {
      let entry = tile_entries[tile_off + base + tid];
      let prim_idx = select(entry & TILE_PRIM_INDEX_MASK, entry, wide_tile_indices(obs.counts_pad.x));
      let pl = proj_prims[prim_idx];
      sh_axes[tid] = pl.a_row2.xy;
      sh_point[tid] = vec4f(pl.mu_qmax.xyz, pl.a_row2.w);
      sh_flux_qmax[tid] = vec4f(pl.flux_arch.xyz, pl.mu_qmax.w);
    }
    workgroupBarrier();
    if (inside && !is_scatter_debug) {
      for (var k = 0u; k < batch_len; k++) {
        let mu_s = sh_point[k];
        let dx_s = xp - mu_s.x;
        let dy_s = yp - mu_s.y;
        let r2_px = dx_s * dx_s + dy_s * dy_s;
        let fq_s = sh_flux_qmax[k];
        if (r2_px <= fq_s.w) {
          var env_s = stellar_weight(dx_s) * stellar_weight(dy_s);
          var transmission = exp(-k_ext * dv_tau(mu_s.w));
          if (mu_s.z < 0.) {
            // Pixel-integrated Gaussian at the optical sampling scale.
            let axes = sh_axes[k];
            if (any(axes != vec2f(0))) {
              let x = axis_cache[u32(i32(axes.x)+i32(px))];
              let y = axis_cache[u32(i32(axes.y)+i32(py))];
              env_s = max(0., .25*x*y);
            } else {
              let k_sig = -.70710678 / mu_s.z;
              let x = erf_approx_f32((dx_s+.5)*k_sig) - erf_approx_f32((dx_s-.5)*k_sig);
              let y = erf_approx_f32((dy_s+.5)*k_sig) - erf_approx_f32((dy_s-.5)*k_sig);
              env_s = max(0., .25*x*y);
            }
          } else if (mu_s.z > 0.) {
            env_s = catalogue_axis(xp, mu_s.x, f32(w_u)) * catalogue_axis(yp, mu_s.y, f32(h_u));
            transmission = exp(-k_ext * dv_tau(mu_s.w) * (1. - mu_s.z));
          }
          let star = transmission * fq_s.xyz;
          if (mu_s.w > body_depth) { accum_rgb += star * env_s * passes; overdraw += 1.0; continue; }
          accum_rgb += star * env_s;
          overdraw = overdraw + 1.0;
        }
      }
    }
    workgroupBarrier();
  }
  let trans_rgb = exp(-k_ext * dv_pixel.x);
  accum_rgb += dv_pixel.yzw;
  let accum_tau_v = dv_pixel.x;
  if (inside) {
    let pix_idx = py * w_u + px;
    if (packs_light(obs)) {
      fg_emission[pix_idx] = vec2f(bitcast<f32>(pack_light(accum_rgb)),accum_tau_v);
    } else {
      fg_emission[2u*pix_idx] = accum_rgb.xy;
      fg_emission[2u*pix_idx+1u] = vec2f(accum_rgb.z,accum_tau_v);
    }
    // The scene derives transmittance from tau_V; only the overdraw view reads this.
    if (obs.counts_pad.w == 5u) { fg_trans[pix_idx] = vec4<f32>(trans_rgb, overdraw); }
  }
}

var<workgroup> sh_gathered: atomic<u32>;

// Revisit the same conservative bounds as scatter. Gathering costs a scan of
// the primitive array, but only for tiles beyond the first pool allocation.
fn covers_tile(b: vec4<u32>, xy: vec2<u32>, tiles_x: u32) -> bool {
  if ((b.w & 3u) == 0u) {
    return false;
  }
  let y0 = unpack_tile_i16(b.x >> 16u);
  let y1 = unpack_tile_i16(b.y >> 16u);
  let y = i32(xy.y);
  if (y < y0 || y > y1) {
    return false;
  }
  let span = conic_row_tile_span_i32(
    unpack_tile_i16(b.x), unpack_tile_i16(b.y), y0, y1, y, i32(tiles_x), b.w,
  );
  return span.x <= i32(xy.x) && i32(xy.x) <= span.y;
}

// Each worker owns a disjoint slice large enough for the busiest tile and
// scratch. It can start its next whole tile as soon as its pixels are finished,
// without a device-wide barrier or a synchronous readback in the display loop.
@compute @workgroup_size(16, 16, 1)
fn spill_tiles(
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(num_workgroups) groups: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let tid = lid.y * 16u + lid.x;
  let tiles_x = u32(obs.tile_cfg.x);
  let start = tile_offsets[2u * u32(obs.tile_cfg.z) + 1u];
  let off = start + wid.x * ((arrayLength(&tile_entries) - start) / groups.x);
  for (var t = wid.x; t < u32(obs.tile_cfg.z); t += groups.x) {
    if (tid == 0u) {
      sh_tile_meta.x = tile_offsets[t];
      atomicStore(&sh_gathered, 0u);
    }
    if (workgroupUniformLoad(&sh_tile_meta).x != DEFERRED_TILE) {
      continue;
    }
    let xy = vec2<u32>(t % tiles_x, t / tiles_x);
    for (var i = tid; i < obs.counts_pad.x; i += 256u) {
      let b = tile_bounds[i];
      if (covers_tile(b, xy, tiles_x)) {
        let slot = atomicAdd(&sh_gathered, 1u);
        tile_entries[off + slot] = tile_entry(b.z, i, obs.counts_pad.x);
      }
    }
    workgroupBarrier();
    storageBarrier();
    if (tid == 0u) {
      let count = atomicLoad(&sh_gathered);
      sh_tile_meta.y = count;
      tile_cursors[t] = count;
    }
    let cnt = workgroupUniformLoad(&sh_tile_meta).y;
    let sorted = sort_tile(off, cnt, tid);
    storageBarrier();
    raster_tile(xy, lid.xy, tid, sorted, cnt);
    storageBarrier();
    workgroupBarrier();
  }
}
