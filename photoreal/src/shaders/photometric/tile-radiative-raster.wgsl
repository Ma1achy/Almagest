// #import ./tile-sort.wgsl
// #import ./sky-and-lensing/hash.wgsl

// Only resolved sources reach the tile lists. The march supplies the sky and column.
@group(0) @binding(1) var<storage, read> proj_prims: array<TileProjectedPrim>;
@group(0) @binding(5) var<storage, read_write> fg_emission: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read_write> fg_trans: array<vec4<f32>>;
const CHUNK_SIZE = 64u;
@group(0) @binding(15) var<uniform> optics: CameraOpticsUniform;
@group(0) @binding(16) var<uniform> plan: array<vec4f,2>;
@group(0) @binding(17) var continuum: texture_storage_2d<rgba32uint, write>;
// Dust volume march (dust-volume-march.wgsl): tau-level depths, end depth,
// total tau_V and attenuated dust emission at half resolution.
@group(0) @binding(19) var t_dv_a: texture_2d<f32>;
@group(0) @binding(20) var t_dv_b: texture_2d<f32>;
@group(0) @binding(21) var t_dv_t: texture_2d<f32>;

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
// sevenths and the end of its column. Blend depths weighted by column.
fn dv_setup(px: u32, py: u32) -> vec4f {
  let dims = vec2<i32>(textureDimensions(t_dv_t));
  let u = vec2f(f32(px), f32(py)) * 0.5 - 0.25;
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
  let seg = sum.x / 7.;
  dv_amount_lo = vec4f(seg, seg, seg, seg);
  dv_amount_hi = vec4f(seg, seg, seg, 0.);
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

// Evaluate the integrated star, never the brightness of a single tap.
// Use the preceding metered shutter/aperture (ISO is a display gain).
// Foreground light contributes shot noise and overlapping stars contribute
// confusion variance in one resolution element.
fn resolved_share(star: vec3f, foreground: vec3f, neighbours: vec3f) -> f32 {
  let meter = plan[0];
  let pupil = optics.exposure.x / max(meter.y, 1e-6);
  // The radiative pass precedes metering. Manual uses the requested
  // plan immediately, including on the first draw after a program edit.
  let automatic = optics.exposure.w > .5 && optics.exposure.z >= 0. &&
    (optics.exposure.w < 2.5 || optics.exposure.z > 0.) && meter.y > 0. && plan[1].x>0.;
  let dose = select(1., pupil*pupil*meter.x/optics.exposure.y, automatic);
  let reads = select(optics.sampling.w,max(plan[1].x,1.),automatic && plan[1].x>0.);
  let electrons = optics.conversion.xyz * dose * reads;
  let signal = dot(star, electrons);
  let area = max(4., optics.opt0.y*optics.opt0.y / obs.flux_cfg.x);
  let read_noise = optics.background.w;
  let sky = (dose * dot(optics.background.xyz, vec3f(1)) + 3. * read_noise * read_noise)
            * reads / optics.sampling.y;
  let confusion = dot(neighbours,electrons);
  let variance = signal + area * (sky + dot(foreground,electrons)) + confusion*confusion;
  // Smooth transition across a five-sigma catalogue limit.
  return smoothstep(3., 7., signal * inverseSqrt(max(variance,1e-20)));
}

// Cubic B-spline assignment is a four-box convolution. Translated
// weights sum to one and have variance 1/3 px² at every subpixel phase.
// In particular a centred star still illuminates the adjacent pixels.
fn stellar_weight(offset: f32) -> f32 {
  let x = abs(offset);
  let tail = max(0.0, 2.0 - x);
  return select(tail*tail*tail, 4.0 - x*x*(6.0 - 3.0*x), x < 1.0) / 6.0;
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
  let split_stars = present_mode == 1u && debug_mode == 0u;
  var unresolved_rgb = vec3f(0);
  var crowded_rgb = vec3f(0);
  var accum_rgb = vec3<f32>(0.0);
  var overdraw = 0.;
  for (var base = 0u; base < tile_cnt; base += CHUNK_SIZE) {
    let batch_len = min(CHUNK_SIZE, tile_cnt - base);
    if (tid < batch_len) {
      let entry = tile_entries[tile_off + base + tid];
      let prim_idx = select(entry & TILE_PRIM_INDEX_MASK, entry, wide_tile_indices(obs.counts_pad.x));
      let pl = proj_prims[prim_idx];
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
          // The telescope PSF follows assignment. Linear diagnostics
          // retain their independent analytic pixel integral.
          var env_s = max(1.0 - abs(dx_s), 0.0) * max(1.0 - abs(dy_s), 0.0);
          if (present_mode == 1u) {
            env_s = stellar_weight(dx_s) * stellar_weight(dy_s);
          } else if (present_mode != 1u) {
            let k_sig = mu_s.z;
            let px_frac_x = 0.5 * (erf_approx_f32((dx_s + 0.5) * k_sig) - erf_approx_f32((dx_s - 0.5) * k_sig));
            let px_frac_y = 0.5 * (erf_approx_f32((dy_s + 0.5) * k_sig) - erf_approx_f32((dy_s - 0.5) * k_sig));
            env_s = max(px_frac_x * px_frac_y, 0.0);
          }
          let star = exp(-k_ext * dv_tau(mu_s.w)) * fq_s.xyz;
          let deposit = star * env_s;
          if (split_stars && env_s > 0.) {
            let share = resolved_share(star, accum_rgb + unresolved_rgb, crowded_rgb);
            let point = deposit * share;
            accum_rgb += point;
            unresolved_rgb += deposit - point;
            crowded_rgb += deposit;
          } else {
            accum_rgb += deposit;
          }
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
    if (split_stars) {
      textureStore(continuum, vec2u(px,py), bitcast<vec4u>(vec4f(unresolved_rgb,0)));
    }
    fg_emission[pix_idx] = vec4<f32>(accum_rgb, accum_tau_v);
    fg_trans[pix_idx] = vec4<f32>(trans_rgb, overdraw);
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
  let off = wid.x * (arrayLength(&tile_entries) / groups.x);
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
