// #import ../../points/shaders/splat-types.wgsl
// #import ../../volume/shaders/dust-depths.wgsl

// Takes unresolved stars too bright for the pyramid's kernel error out of the
// raster (after the dust march, before the tile lists) and lists them for the
// exact-kernel gather. A star is suppressed only once it holds a list slot;
// overflow stays in the raster, so no flux is lost.

struct BrightExtractParams {
  size: vec2<u32>,
  count: u32,
  maxBright: u32,
  sumsRadius: u32,
  sumsStride: u32,
  hfRadius: u32,
  rEe998: u32,
  thresh: f32,
  pad0: u32,
  pad1: u32,
  pad2: u32,
}

struct BrightStar {
  pos: vec2<f32>,
  rAct: i32,
  pad0: u32,
  flux: vec4<f32>,
}

struct BrightListRW {
  count: atomic<u32>,
  pad0: u32,
  pad1: u32,
  pad2: u32,
  items: array<BrightStar>,
}

@group(0) @binding(0) var<uniform> cfg: BrightExtractParams;
@group(0) @binding(1) var<storage, read_write> brightList: BrightListRW;
@group(0) @binding(2) var<storage, read> sumsExact: array<f32>;
@group(0) @binding(3) var<storage, read> envK: array<f32>;
@group(0) @binding(4) var<storage, read> autoExpState: array<f32>;

// Renderer star-pass bindings (extractBrightStars: 6 storage buffers total <= 8 limit)
@group(0) @binding(7) var<uniform> obs: ObsUniform;
@group(0) @binding(8) var<storage, read_write> proj_prims: array<TileProjectedPrim>;
@group(0) @binding(9) var<storage, read> tile_bounds: array<vec4<u32>>;
@group(0) @binding(10) var t_dv_a: texture_2d<f32>;
@group(0) @binding(11) var t_dv_b: texture_2d<f32>;
@group(0) @binding(12) var t_dv_t: texture_2d<f32>;
@group(0) @binding(13) var layer_through: texture_2d<f32>;
@group(0) @binding(14) var layer_dist: texture_2d<f32>;

fn isFiniteF32(v: f32) -> bool {
  return (bitcast<u32>(v) & 0x7f800000u) != 0x7f800000u;
}

fn cleanFlux3(v: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(
    select(0.0f, v.x, isFiniteF32(v.x) && v.x > 0.0f),
    select(0.0f, v.y, isFiniteF32(v.y) && v.y > 0.0f),
    select(0.0f, v.z, isFiniteF32(v.z) && v.z > 0.0f),
  );
}

fn sumsPrefixAt(p: vec2<u32>, ch: u32, side: u32) -> f32 {
  return sumsExact[(ch * side + p.y) * side + p.x];
}

// The mass tables keep whole pixels within SUMS_CORE of the kernel's centre and
// cells of 2^shift pixels beyond (telescope-pyramid.ts buildSumsTable). Node of
// the boundary below kernel offset b; in the wings, the next one toward the core.
const SUMS_CORE: i32 = 64;
fn massNode(b: i32, r: i32, shift: u32) -> i32 {
  var n = b + r;
  if (shift > 0u && b < -SUMS_CORE) { n = r - SUMS_CORE - ((-SUMS_CORE - b) >> shift); }
  if (shift > 0u && b > SUMS_CORE + 1) { n = r + SUMS_CORE + 1 + ((b - SUMS_CORE - 1) >> shift); }
  return clamp(n, 0, 2 * r + 1);
}

fn boxMassAt(px: i32, py: i32, rAct: i32) -> vec3<f32> {
  let r = i32(cfg.sumsRadius);
  let shift = firstTrailingBit(cfg.sumsStride);
  let side = 2u * cfg.sumsRadius + 2u;
  let loX = massNode(max(-rAct, -px), r, shift);
  let hiX = massNode(min(rAct + 1, i32(cfg.size.x) - px), r, shift);
  let loY = massNode(max(-rAct, -py), r, shift);
  let hiY = massNode(min(rAct + 1, i32(cfg.size.y) - py), r, shift);
  if (loX >= hiX || loY >= hiY) {
    return vec3<f32>(1.0e-20f);
  }
  let lo = vec2<u32>(u32(loX), u32(loY));
  let hi = vec2<u32>(u32(hiX), u32(hiY));
  var m = vec3<f32>(0.0f);
  for (var c = 0u; c < 3u; c = c + 1u) {
    let diff = sumsPrefixAt(lo, c, side) - sumsPrefixAt(vec2<u32>(lo.x, hi.y), c, side);
    m[c] = sumsPrefixAt(hi, c, side) + (diff - sumsPrefixAt(vec2<u32>(hi.x, lo.y), c, side));
  }
  return max(m, vec3<f32>(1.0e-20f));
}

// The raster's star footprint (tile-radiative-raster.wgsl stellar_weight).
fn stellar_weight(offset: f32) -> f32 {
  let x = abs(offset);
  let tail = max(0.0, 2.0 - x);
  return select(tail*tail*tail, 4.0 - x*x*(6.0 - 3.0*x), x < 1.0) / 6.0;
}

// The gather spreads a star over the same sixteen pixels as the raster and
// skips those outside the frame. Return the factor that leaves, per band, the
// light the raster and the pyramid would leave in the frame. A catalogue star
// keeps its whole flux at a clipped edge.
fn footprint_gain(p: vec2<f32>, rAct: i32, catalogue: bool) -> vec3<f32> {
  let base = vec2<i32>(floor(p));
  var inside = 0.0f;
  var kept = vec3<f32>(0.0f);
  for (var j = -1; j <= 2; j++) {
    for (var i = -1; i <= 2; i++) {
      let q = base + vec2<i32>(i, j);
      if (any(q < vec2<i32>(0)) || any(q >= vec2<i32>(cfg.size))) { continue; }
      let w = stellar_weight(f32(q.x) - p.x) * stellar_weight(f32(q.y) - p.y);
      if (w == 0.0f) { continue; }
      inside += w;
      kept += w * boxMassAt(q.x, q.y, rAct);
    }
  }
  return select(inside, 1.0f, catalogue) / max(kept, vec3<f32>(1.0e-20f));
}

fn pickActiveRadius(sPeak: f32) -> u32 {
  let kThresh = 2.0e-5f / max(1.0e-12f, sPeak);
  var lo = cfg.rEe998;
  var hi = cfg.hfRadius;
  while (lo < hi) {
    let mid = (lo + hi + 1u) >> 1u;
    if (envK[mid] > kThresh) {
      lo = mid;
    } else {
      hi = mid - 1u;
    }
  }
  return lo;
}

fn white_span(fluxScale: f32) -> f32 {
  let black = autoExpState[5] * fluxScale;
  let white = autoExpState[6] * fluxScale;
  if (white > black) { return white - black; }
  return autoExpState[2] * 10.0f * fluxScale;
}

fn dvTauAt(pxf: f32, pyf: f32, depth: f32) -> f32 {
  let dims = vec2<i32>(textureDimensions(t_dv_t));
  let u = march_place(vec2<f32>(pxf, pyf), dims, f32(cfg.size.y));
  let j0 = vec2<i32>(floor(u));
  let fr = u - floor(u);
  var sumTau = 0.0f;
  var mLo = vec4<f32>(0.0f);
  var mHi = vec4<f32>(0.0f);
  var mass = 0.0f;
  for (var c = 0; c < 4; c = c + 1) {
    let off = vec2<i32>(c & 1, c >> 1);
    let j = clamp(j0 + off, vec2<i32>(0), dims - 1);
    let wv = select(1.0f - fr, fr, off == vec2<i32>(1));
    let w = wv.x * wv.y;
    let tt = textureLoad(t_dv_t, j, 0);
    sumTau += w * tt.x;
    let wt = w * tt.x;
    mass += wt;
    mLo += wt * textureLoad(t_dv_a, j, 0);
    mHi += wt * textureLoad(t_dv_b, j, 0);
  }
  let invMass = 1.0f / max(mass, 1.0e-20f);
  let dLo = mLo * invMass;
  let dHi = mHi * invMass;
  let steps = dv_knot_steps(sumTau);
  let eLo = vec4<f32>(dLo.y, dLo.z, dLo.w, dHi.x);
  let eHi = vec4<f32>(dHi.y, dHi.z, dHi.w, dHi.w + 1.0f);
  let lo = clamp((depth - dLo) / max(eLo - dLo, vec4<f32>(1.0e-7f)), vec4<f32>(0.0f), vec4<f32>(1.0f));
  let hi = clamp((depth - dHi) / max(eHi - dHi, vec4<f32>(1.0e-7f)), vec4<f32>(0.0f), vec4<f32>(1.0f));
  return dot(steps[0], lo) + dot(steps[1], hi);
}

@compute @workgroup_size(64)
fn extractBrightStars(@builtin(global_invocation_id) id: vec3<u32>) {
  let idx = id.x;
  if (idx >= cfg.count || cfg.maxBright == 0u) { return; }
  // Only run on standard physical display/optics mode (not scatter/overdraw debug views).
  if (obs.counts_pad.z != 1u || obs.counts_pad.w != 0u) { return; }
  let b = tile_bounds[idx];
  if ((b.w & 3u) != 2u) { return; }

  var pl = proj_prims[idx];
  if (pl.mu_qmax.w < 0.0f) {
    pl.mu_qmax.w = -pl.mu_qmax.w;
    proj_prims[idx].mu_qmax.w = pl.mu_qmax.w;
  }
  // mu_qmax.w <= 0 means already culled; mu_qmax.z < 0 means resolved Gaussian (not point star).
  if (pl.mu_qmax.w <= 0.0f || pl.mu_qmax.z < 0.0f) { return; }

  let cx = pl.mu_qmax.x;
  let cy = pl.mu_qmax.y;
  let p = vec2<f32>(cx, cy) - 0.5f;
  // A star leaves the frame with its footprint, not with its centre.
  let near = clamp(round(p), vec2<f32>(0.0f), vec2<f32>(cfg.size) - 1.0f);
  if (any(abs(p - near) >= vec2<f32>(2.0f))) { return; }

  let tau = dvTauAt(p.x, p.y, pl.a_row2.w);
  let attScale = select(1.0f, 1.0f - pl.mu_qmax.z, pl.mu_qmax.z > 0.0f);
  let transmission = exp(-obs.k_ext_flags.xyz * tau * attScale);
  var flux = cleanFlux3(transmission * pl.flux_arch.xyz);
  // Stars at the edge of a body stay in the raster, which cuts them pixel by pixel.
  if (has_layer(obs)) {
    let at = vec2<i32>(near);
    let km = textureLoad(layer_dist, at, 0).x;
    let slope = (vec2<f32>(cx, cy) - 0.5f * obs.screen_cfg.xy) / obs.reserved0.y;
    if (km > 0.0f && pl.a_row2.w > km * obs.layer_cfg.y / sqrt(1.0f + dot(slope, slope)) - obs.screen_cfg.z) {
      let passes = textureLoad(layer_through, at, 0).rgb;
      if (all(passes == vec3<f32>(0.0f))) { proj_prims[idx].mu_qmax.w = -pl.mu_qmax.w; }
      return;
    }
  }
  if (all(flux == vec3<f32>(0.0f))) { return; }

  // An unmetered frame has no white level yet: leave every star in the raster.
  let white = white_span(obs.flux_cfg.x);
  if (!(white > 0.0f)) { return; }
  let sPeak = max(flux.x, max(flux.y, flux.z)) / white;
  if (sPeak <= cfg.thresh) { return; }

  let slot = atomicAdd(&brightList.count, 1u);
  if (slot >= cfg.maxBright) {
    // Overflow: leave proj_prims[idx] intact so tile-radiative-raster rasterizes it into pyramid!
    return;
  }

  let rAct = i32(pickActiveRadius(sPeak));
  let gain = footprint_gain(p, rAct, pl.mu_qmax.z > 0.0f);
  brightList.items[slot] = BrightStar(p, rAct, 0u, vec4<f32>(flux * gain, 0.0f));
  // Suppress rasterization in tile-radiative-raster.wgsl (r2_px <= -1.0 is always false).
  proj_prims[idx].mu_qmax.w = -pl.mu_qmax.w;
}
