// #import ./splat-types.wgsl
// #import ./scene-buffers.wgsl

// Source-driven bright-star routing for the anti-aliased pyramid PSF pass (Stage C):
//   - depositPyramid: routes bright PointSource records directly to brightList (exact kernel),
//                     falling back to Q64.32 pixel deposits for faint stars AND on list overflow
//                     so 100% of stellar flux is conserved.
//   - extractBrightStars: extracts bright unresolved point stars directly from proj_prims
//                         (after dustVolumePass, before rasterTilesPass), evaluating exact
//                         dust-column transmittance and suppressing rasterization only when a
//                         brightList slot is secured; overflow stars remain in proj_prims and
//                         are rasterized into the pyramid with zero flux loss.

struct BrightExtractParams {
  size: vec2<u32>,
  count: u32,
  maxBright: u32,
  sumsRadius: u32,
  sumsStride: u32,
  hfRadius: u32,
  rEe998: u32,
  thresh: f32,
  fallbackWhite: f32,
  fluxCfgX: f32,
  flags: u32,          // bit0: useAutoExpState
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

// PointSourceBuffer bindings (depositPyramid: 6 storage buffers total <= 8 limit)
@group(0) @binding(5) var<storage, read> points: array<PointSource>;
@group(0) @binding(6) var<storage, read_write> deposits: array<atomic<u32>>;

// Renderer star-pass bindings (extractBrightStars: 6 storage buffers total <= 8 limit)
@group(0) @binding(7) var<uniform> obs: ObsUniform;
@group(0) @binding(8) var<storage, read_write> proj_prims: array<TileProjectedPrim>;
@group(0) @binding(9) var<storage, read> tile_bounds: array<vec4<u32>>;
@group(0) @binding(10) var t_dv_a: texture_2d<f32>;
@group(0) @binding(11) var t_dv_b: texture_2d<f32>;
@group(0) @binding(12) var t_dv_t: texture_2d<f32>;

const UNIT_Q32 = 4294967296.0f;
const DEPOSIT_WORDS = 9u;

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

fn addFluxDeposit(pixel: u32, band: u32, amount: f32) {
  if (!isFiniteF32(amount) || !(amount > 0.0f)) { return; }
  var top = floor(amount / UNIT_Q32);
  var rest = amount - top * UNIT_Q32;
  if (rest >= UNIT_Q32) { top += 1.0f; rest -= UNIT_Q32; }
  let whole = floor(rest);
  let hi = u32(whole);
  let lo = u32(min(round((rest - whole) * UNIT_Q32), 4294967040.0f));
  let i = pixel + 3u * band;
  let old = atomicAdd(&deposits[i], lo);
  let carry = select(0u, 1u, old > 0xffffffffu - lo);
  let increment = hi + carry;
  var carry2 = 0u;
  if (increment != 0u) {
    let prior = atomicAdd(&deposits[i + 1u], increment);
    carry2 = select(0u, 1u, prior > 0xffffffffu - increment);
  }
  let upper = u32(top) + carry2;
  if (upper != 0u) { atomicAdd(&deposits[i + 2u], upper); }
}

fn sumsPrefixAt(p: vec2<u32>, ch: u32, side: u32) -> f32 {
  return sumsExact[(ch * side + p.y) * side + p.x];
}

fn boxMassAt(px: i32, py: i32, rAct: i32) -> vec3<f32> {
  let stride2 = cfg.sumsStride > 1u;
  let rs = select(rAct, (rAct + 1) >> 1, stride2);
  let sx = select(px, px >> 1, stride2);
  let sy = select(py, py >> 1, stride2);
  let w = select(i32(cfg.size.x), (i32(cfg.size.x) + 1) >> 1, stride2);
  let h = select(i32(cfg.size.y), (i32(cfg.size.y) + 1) >> 1, stride2);
  let r = i32(cfg.sumsRadius);
  let side = 2u * cfg.sumsRadius + 2u;
  let loX = max(0, max(r - rs, r - sx));
  let hiX = min(2 * r + 1, min(r + rs + 1, w + r - sx));
  let loY = max(0, max(r - rs, r - sy));
  let hiY = min(2 * r + 1, min(r + rs + 1, h + r - sy));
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

fn subpixelBoxMass(p: vec2<f32>, rAct: i32) -> vec3<f32> {
  let base = vec2<i32>(floor(p));
  let fr = p - vec2<f32>(base);
  if (fr.x == 0.0f && fr.y == 0.0f) {
    return boxMassAt(base.x, base.y, rAct);
  }
  let w00 = (1.0f - fr.x) * (1.0f - fr.y);
  let w10 = fr.x * (1.0f - fr.y);
  let w01 = (1.0f - fr.x) * fr.y;
  let w11 = fr.x * fr.y;
  var m = w00 * boxMassAt(base.x, base.y, rAct);
  if (w10 > 0.0f) { m = m + w10 * boxMassAt(base.x + 1, base.y, rAct); }
  if (w01 > 0.0f) { m = m + w01 * boxMassAt(base.x, base.y + 1, rAct); }
  if (w11 > 0.0f) { m = m + w11 * boxMassAt(base.x + 1, base.y + 1, rAct); }
  return max(m, vec3<f32>(1.0e-20f));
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

fn resolveWhiteSpan(fluxScale: f32) -> f32 {
  if ((cfg.flags & 1u) != 0u) {
    let black = autoExpState[5] * fluxScale;
    let white = autoExpState[6] * fluxScale;
    if (white > black) {
      return white - black;
    }
    if (autoExpState[2] > 0.0f && fluxScale > 0.0f) {
      return autoExpState[2] * 10.0f * fluxScale;
    }
  }
  return max(cfg.fallbackWhite, 1.0e-20f);
}

@compute @workgroup_size(64)
fn depositPyramid(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= cfg.count) { return; }
  let star = points[id.x];
  if (any(star.positionPx < vec2<f32>(0.0f)) || any(star.positionPx >= vec2<f32>(cfg.size))) {
    return;
  }
  let f = cleanFlux3(star.fluxNmgy);
  if (all(f == vec3<f32>(0.0f))) { return; }

  let p = clamp(star.positionPx - 0.5f, vec2<f32>(0.0f), vec2<f32>(cfg.size - 1u));
  let whiteSpan = resolveWhiteSpan(cfg.fluxCfgX);
  let sPeak = max(f.x, max(f.y, f.z)) / max(whiteSpan, 1.0e-20f);

  if (cfg.maxBright > 0u && sPeak > cfg.thresh) {
    let slot = atomicAdd(&brightList.count, 1u);
    if (slot < cfg.maxBright) {
      let rAct = i32(pickActiveRadius(sPeak));
      let m = subpixelBoxMass(p, rAct);
      brightList.items[slot] = BrightStar(p, rAct, 0u, vec4<f32>(f / m, 0.0f));
      return;
    }
  }

  // Faint star OR brightList overflow: CIC deposit into pyramid input so 100% of flux is conserved.
  let fr = fract(p);
  for (var y = 0u; y < 2u; y = y + 1u) {
    for (var x = 0u; x < 2u; x = x + 1u) {
      let w = select(1.0f - fr.x, fr.x, x == 1u) * select(1.0f - fr.y, fr.y, y == 1u);
      if (w == 0.0f) { continue; }
      let pos = vec2<u32>(p) + vec2<u32>(x, y);
      let pixel = DEPOSIT_WORDS * (pos.y * cfg.size.x + pos.x);
      for (var b = 0u; b < 3u; b = b + 1u) {
        addFluxDeposit(pixel, b, w * f[b]);
      }
    }
  }
}

fn dvTauAt(pxf: f32, pyf: f32, depth: f32) -> f32 {
  let dims = vec2<i32>(textureDimensions(t_dv_t));
  let u = vec2<f32>(pxf, pyf) * 0.5f - 0.25f;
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
  let seg = sumTau / 7.0f;
  let eLo = vec4<f32>(dLo.y, dLo.z, dLo.w, dHi.x);
  let eHi = vec4<f32>(dHi.y, dHi.z, dHi.w, dHi.w + 1.0f);
  let lo = clamp((depth - dLo) / max(eLo - dLo, vec4<f32>(1.0e-7f)), vec4<f32>(0.0f), vec4<f32>(1.0f));
  let hi = clamp((depth - dHi) / max(eHi - dHi, vec4<f32>(1.0e-7f)), vec4<f32>(0.0f), vec4<f32>(1.0f));
  return dot(vec4<f32>(seg, seg, seg, seg), lo) + dot(vec4<f32>(seg, seg, seg, 0.0f), hi);
}

@compute @workgroup_size(64)
fn extractBrightStars(@builtin(global_invocation_id) id: vec3<u32>) {
  let idx = id.x;
  if (idx >= cfg.count || cfg.maxBright == 0u) { return; }
  // Only run on standard physical display/optics mode (not scatter/overdraw debug views).
  if (obs.counts_pad.z != 1u || obs.counts_pad.w != 0u) { return; }
  let b = tile_bounds[idx];
  if ((b.w & 3u) != 2u) { return; }

  let pl = proj_prims[idx];
  // mu_qmax.w <= 0 means already culled; mu_qmax.z < 0 means resolved Gaussian (not point star).
  if (pl.mu_qmax.w <= 0.0f || pl.mu_qmax.z < 0.0f) { return; }

  let cx = pl.mu_qmax.x;
  let cy = pl.mu_qmax.y;
  if (cx < 0.0f || cy < 0.0f || cx >= f32(cfg.size.x) || cy >= f32(cfg.size.y)) {
    return;
  }

  let p = clamp(vec2<f32>(cx, cy) - 0.5f, vec2<f32>(0.0f), vec2<f32>(cfg.size - 1u));
  let tau = dvTauAt(p.x, p.y, pl.a_row2.w);
  let attScale = select(1.0f, 1.0f - pl.mu_qmax.z, pl.mu_qmax.z > 0.0f);
  let transmission = exp(-obs.k_ext_flags.xyz * tau * attScale);
  let flux = cleanFlux3(transmission * pl.flux_arch.xyz);
  if (all(flux == vec3<f32>(0.0f))) { return; }

  let whiteSpan = resolveWhiteSpan(obs.flux_cfg.x);
  let sPeak = max(flux.x, max(flux.y, flux.z)) / max(whiteSpan, 1.0e-20f);
  if (sPeak <= cfg.thresh) { return; }

  let slot = atomicAdd(&brightList.count, 1u);
  if (slot >= cfg.maxBright) {
    // Overflow: leave proj_prims[idx] intact so tile-radiative-raster rasterizes it into pyramid!
    return;
  }

  let rAct = i32(pickActiveRadius(sPeak));
  let m = subpixelBoxMass(p, rAct);
  brightList.items[slot] = BrightStar(p, rAct, 0u, vec4<f32>(flux / m, 0.0f));
  // Suppress rasterization in tile-radiative-raster.wgsl (r2_px <= -1.0 is always false).
  proj_prims[idx].mu_qmax.w = -1.0f;
}
