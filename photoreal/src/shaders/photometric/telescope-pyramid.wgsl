// Portable WebGPU (WGSL) anti-aliased pyramid PSF pass:
//   - restrict2x: 5-tap binomial [1,4,6,4,1]/16 cubic B-spline restriction (15,552 B WG mem)
//   - conv64Rgb: single-pass shared-memory 64x64 R2C/C2R overlap-save FFT (16,384 B WG mem)
//                with fused cubic B-spline prolongation and chunked tile-culled bright-star gather
//
// Strictly within WebGPU default limits:
//   maxComputeWorkgroupStorageSize <= 16,384 B
//   maxComputeInvocationsPerWorkgroup <= 256
//   maxStorageBuffersPerShaderStage <= 8 (uses 7)
//   maxStorageBufferBindingSize <= 128 MiB

struct PyramidParams {
  srcSize: vec2<u32>,
  dstSize: vec2<u32>,
  srcStride: u32,
  dstStride: u32,
  padCells: i32,
  coarsePadCells: i32,
  fullRadius: u32,
  coreRadius: u32,
  flags: u32,          // bit0: hasProlong, bit1: accumulate, bit2: clampPos, bit3: copyAlpha, bit4: hasBrightGather
  hfRadius: u32,
  coarseSize: vec2<u32>,
  coarseStride: u32,
  maxBright: u32,
  interiorMass: vec4<f32>,
}

struct BrightStar {
  pos: vec2<f32>,      // exact pixel-center coordinate (cx - 0.5, cy - 0.5)
  rAct: i32,
  pad0: u32,
  flux: vec4<f32>,     // .xyz = box-mass-normalized flux per band
}

struct BrightList {
  count: u32,
  cap: u32,
  pad1: u32,
  pad2: u32,
  items: array<BrightStar>,
}

@group(0) @binding(0) var<uniform> cfg: PyramidParams;
@group(0) @binding(1) var<storage, read> srcPlane: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> dstPlane: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> otf64: array<vec2<f32>>;
@group(0) @binding(4) var<storage, read> sumsTable: array<f32>;
@group(0) @binding(5) var<storage, read> coarsePlane: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read> brightList: BrightList;
@group(0) @binding(7) var<storage, read> exactKernel: array<f32>;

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

fn prefixAt(p: vec2<u32>, ch: u32, side: u32) -> f32 {
  return sumsTable[(ch * side + p.y) * side + p.x];
}

fn edgeMass3(idx: vec2<i32>) -> vec3<f32> {
  let r = i32(cfg.fullRadius);
  let stride2 = (cfg.flags & 32u) != 0u;
  let sx = select(idx.x, idx.x >> 1, stride2);
  let sy = select(idx.y, idx.y >> 1, stride2);
  let w = select(i32(cfg.srcSize.x), (i32(cfg.srcSize.x) + 1) >> 1, stride2);
  let h = select(i32(cfg.srcSize.y), (i32(cfg.srcSize.y) + 1) >> 1, stride2);
  // Fast path: interior pixels receive the full kernel mass with zero table reads.
  if (sx >= r && sx < w - r && sy >= r && sy < h - r) {
    return cfg.interiorMass.xyz;
  }
  let side = 2u * cfg.fullRadius + 2u;
  let sp = vec2<i32>(sx, sy);
  let lo = vec2<u32>(max(vec2<i32>(0), vec2<i32>(r) - sp));
  let hi = vec2<u32>(min(vec2<i32>(2 * r + 1), vec2<i32>(w, h) + vec2<i32>(r) - sp));
  var m = vec3<f32>(0.0f);
  for (var c = 0u; c < 3u; c = c + 1u) {
    let diff = prefixAt(lo, c, side) - prefixAt(vec2<u32>(lo.x, hi.y), c, side);
    m[c] = prefixAt(hi, c, side) + (diff - prefixAt(vec2<u32>(hi.x, lo.y), c, side));
  }
  return max(m, vec3<f32>(1.0e-20f));
}

fn loadNormalizedSource(pLogical: vec2<i32>) -> vec3<f32> {
  let idx = pLogical + vec2<i32>(cfg.padCells);
  if (any(idx < vec2<i32>(0)) || any(idx >= vec2<i32>(cfg.srcSize))) {
    return vec3<f32>(0.0f);
  }
  let raw = srcPlane[u32(idx.y) * cfg.srcStride + u32(idx.x)].xyz;
  if (cfg.fullRadius == 0u) {
    return raw;
  }
  return cleanFlux3(raw) / edgeMass3(idx);
}

// -----------------------------------------------------------------------------
// Pass 1: 2x Cubic B-Spline Restriction (`restrict2x`)
//   5-tap binomial filter [1, 4, 6, 4, 1] / 16 in x and y.
//   Shared memory: 3 * 1296 * 4 = 15,552 B <= 16,384 B.
// -----------------------------------------------------------------------------

var<workgroup> resR: array<f32, 1296>;
var<workgroup> resG: array<f32, 1296>;
var<workgroup> resB: array<f32, 1296>;

@compute @workgroup_size(16, 16)
fn restrict2x(
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_index) tid: u32,
) {
  let baseCoarse = vec2<i32>(wg.xy * 16u);
  let c0Logical = baseCoarse - vec2<i32>(cfg.coarsePadCells);
  let fineOrigin = 2 * c0Logical - vec2<i32>(2, 2);

  for (var idx = tid; idx < 1296u; idx = idx + 256u) {
    let fy = i32(idx / 36u);
    let fx = i32(idx % 36u);
    let s = loadNormalizedSource(fineOrigin + vec2<i32>(fx, fy));
    resR[idx] = s.x;
    resG[idx] = s.y;
    resB[idx] = s.z;
  }
  workgroupBarrier();

  let outPos = vec2<u32>(baseCoarse) + lid.xy;
  if (any(outPos >= cfg.dstSize)) {
    return;
  }
  let cx = 2u * lid.x + 2u;
  let cy = 2u * lid.y + 2u;
  let w = array<f32, 5>(0.0625f, 0.25f, 0.375f, 0.25f, 0.0625f);
  var acc = vec3<f32>(0.0f);
  for (var dy = 0u; dy < 5u; dy = dy + 1u) {
    let row = (cy + dy - 2u) * 36u + (cx - 2u);
    let r0 = vec3<f32>(resR[row], resG[row], resB[row]);
    let r1 = vec3<f32>(resR[row + 1u], resG[row + 1u], resB[row + 1u]);
    let r2 = vec3<f32>(resR[row + 2u], resG[row + 2u], resB[row + 2u]);
    let r3 = vec3<f32>(resR[row + 3u], resG[row + 3u], resB[row + 3u]);
    let r4 = vec3<f32>(resR[row + 4u], resG[row + 4u], resB[row + 4u]);
    let rowSum = 0.0625f * (r0 + r4) + 0.25f * (r1 + r3) + 0.375f * r2;
    acc = acc + w[dy] * rowSum;
  }
  dstPlane[outPos.y * cfg.dstStride + outPos.x] = vec4<f32>(acc, 0.0f);
}

// -----------------------------------------------------------------------------
// Pass 2: Shared-Memory 64x64 R2C/C2R Overlap-Save RGB Convolution (`conv64Rgb`)
//   + Coalesced 256-thread Output Handoff
//   + Fused Chunked Tile-Culled Bright-Star Exact-Kernel Gather
//   + Fused Shared-Cached 2x Cubic B-Spline Prolongation
//   Shared memory: 2048 * 8 = 16,384 B exact.
// -----------------------------------------------------------------------------

const INV_SQRT2: f32 = 0.7071067811865475244f;
const TWO_PI_OVER_64: f32 = 0.09817477042468103f;

var<workgroup> wgBuf: array<vec2<f32>, 2048>;

fn cmul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

fn mulI(z: vec2<f32>, s: f32) -> vec2<f32> {
  return vec2<f32>(-s * z.y, s * z.x);
}

alias C8 = array<vec2<f32>, 8>;
alias C4 = array<vec2<f32>, 4>;

fn dft8(v: C8, inverse: bool) -> C8 {
  let s = select(-1.0f, 1.0f, inverse);
  let p0 = v[0] + v[4];
  let p1 = v[0] - v[4];
  let q0 = v[2] + v[6];
  let q1 = mulI(v[2] - v[6], s);
  let e0 = p0 + q0;
  let e1 = p1 + q1;
  let e2 = p0 - q0;
  let e3 = p1 - q1;

  let r0 = v[1] + v[5];
  let r1 = v[1] - v[5];
  let t0 = v[3] + v[7];
  let t1 = mulI(v[3] - v[7], s);
  let o0 = r0 + t0;
  let o1 = r1 + t1;
  let o2 = r0 - t0;
  let o3 = r1 - t1;

  let tw1 = INV_SQRT2 * vec2<f32>(o1.x - s * o1.y, o1.y + s * o1.x);
  let tw2 = mulI(o2, s);
  let tw3 = INV_SQRT2 * vec2<f32>(-o3.x - s * o3.y, -o3.y + s * o3.x);

  return C8(e0 + o0, e1 + tw1, e2 + tw2, e3 + tw3, e0 - o0, e1 - tw1, e2 - tw2, e3 - tw3);
}

fn fft64x32Fwd(tid: u32, wStepFwd: vec2<f32>) {
  let lineIdx = tid >> 3u;
  let sub = tid & 7u;
  let base = lineIdx * 64u;

  var v: C8;
  for (var t = 0u; t < 8u; t = t + 1u) {
    v[t] = wgBuf[base + 8u * t + sub];
  }
  let a = dft8(v, false);
  var w = vec2<f32>(1.0f, 0.0f);
  for (var k0 = 0u; k0 < 8u; k0 = k0 + 1u) {
    wgBuf[base + 8u * k0 + sub] = cmul(a[k0], w);
    w = cmul(w, wStepFwd);
  }
  workgroupBarrier();

  var u: C8;
  for (var n0 = 0u; n0 < 8u; n0 = n0 + 1u) {
    u[n0] = wgBuf[base + 8u * sub + n0];
  }
  let b = dft8(u, false);
  workgroupBarrier();
  for (var k1 = 0u; k1 < 8u; k1 = k1 + 1u) {
    wgBuf[base + 8u * k1 + sub] = b[k1];
  }
  workgroupBarrier();
}

fn convolve64Band(tid: u32, band: u32, wStepFwd: vec2<f32>) -> C4 {
  let m = tid >> 3u;
  let sub = tid & 7u;
  let rowBase = m * 64u;
  let otfBase = band * 2112u;
  let wStepInv = vec2<f32>(wStepFwd.x, -wStepFwd.y);

  // 1. Horizontal FFT on 32 complex rows (each packs 2 real rows: even + i*odd)
  fft64x32Fwd(tid, wStepFwd);

  // 2. Separate even/odd row spectra and transpose into 32 columns (kx = 0..31; kx=0 packs DC + Nyquist kx=32)
  var cEven: array<vec2<f32>, 4>;
  var cOdd: array<vec2<f32>, 4>;
  for (var q = 0u; q < 4u; q = q + 1u) {
    let kx = 4u * sub + q;
    if (kx == 0u) {
      let z0 = wgBuf[rowBase];
      let z32 = wgBuf[rowBase + 32u];
      cEven[q] = vec2<f32>(z0.x, z32.x);
      cOdd[q] = vec2<f32>(z0.y, z32.y);
    } else {
      let z = wgBuf[rowBase + kx];
      let zn = wgBuf[rowBase + (64u - kx)];
      cEven[q] = 0.5f * vec2<f32>(z.x + zn.x, z.y - zn.y);
      cOdd[q] = 0.5f * vec2<f32>(z.y + zn.y, zn.x - z.x);
    }
  }
  workgroupBarrier();
  for (var q = 0u; q < 4u; q = q + 1u) {
    let kx = 4u * sub + q;
    wgBuf[kx * 64u + 2u * m] = cEven[q];
    wgBuf[kx * 64u + 2u * m + 1u] = cOdd[q];
  }
  workgroupBarrier();

  // 3+4+5 Fused: Vertical FFT -> 2D OTF multiply -> Vertical IFFT (in registers for m > 0)
  var vc: C8;
  for (var t = 0u; t < 8u; t = t + 1u) {
    vc[t] = wgBuf[rowBase + 8u * t + sub];
  }
  let ac = dft8(vc, false);
  var wc = vec2<f32>(1.0f, 0.0f);
  for (var k0 = 0u; k0 < 8u; k0 = k0 + 1u) {
    wgBuf[rowBase + 8u * k0 + sub] = cmul(ac[k0], wc);
    wc = cmul(wc, wStepFwd);
  }
  workgroupBarrier();

  var uc: C8;
  for (var n0 = 0u; n0 < 8u; n0 = n0 + 1u) {
    uc[n0] = wgBuf[rowBase + 8u * sub + n0];
  }
  let bc = dft8(uc, false);
  workgroupBarrier();
  if (m == 0u) {
    for (var k1 = 0u; k1 < 8u; k1 = k1 + 1u) {
      wgBuf[8u * k1 + sub] = bc[k1];
    }
  }
  workgroupBarrier();

  var vInv: C8;
  if (m > 0u) {
    let hBase = otfBase + m * 64u;
    for (var t = 0u; t < 8u; t = t + 1u) {
      let ky = 8u * t + sub;
      vInv[t] = cmul(bc[t], otf64[hBase + ky]);
    }
  } else {
    let h0Base = otfBase;
    let h32Base = otfBase + 32u * 64u;
    for (var t = 0u; t < 8u; t = t + 1u) {
      let ky = 8u * t + sub;
      let a0 = bc[t];
      let b0 = wgBuf[(64u - ky) & 63u];
      let s0 = 0.5f * vec2<f32>(a0.x + b0.x, a0.y - b0.y);
      let s32 = 0.5f * vec2<f32>(a0.y + b0.y, b0.x - a0.x);
      let p0 = cmul(s0, otf64[h0Base + ky]);
      let p32 = cmul(s32, otf64[h32Base + ky]);
      vInv[t] = vec2<f32>(p0.x - p32.y, p0.y + p32.x);
    }
  }
  let aInv = dft8(vInv, true);
  workgroupBarrier();
  var wi = vec2<f32>(1.0f, 0.0f);
  for (var k0 = 0u; k0 < 8u; k0 = k0 + 1u) {
    wgBuf[rowBase + 8u * k0 + sub] = cmul(aInv[k0], wi);
    wi = cmul(wi, wStepInv);
  }
  workgroupBarrier();

  var uInv: C8;
  for (var n0 = 0u; n0 < 8u; n0 = n0 + 1u) {
    uInv[n0] = wgBuf[rowBase + 8u * sub + n0];
  }
  let bInv = dft8(uInv, true);
  workgroupBarrier();
  for (var k1 = 0u; k1 < 8u; k1 = k1 + 1u) {
    wgBuf[rowBase + 8u * k1 + sub] = bInv[k1];
  }
  workgroupBarrier();

  // 6. Repack Hermitian spectra into 32 complex rows and transpose back
  var zOut: array<vec2<f32>, 8>;
  for (var q = 0u; q < 4u; q = q + 1u) {
    let kx = 4u * sub + q;
    let rEven = wgBuf[kx * 64u + 2u * m];
    let rOdd = wgBuf[kx * 64u + 2u * m + 1u];
    if (kx == 0u) {
      zOut[2u * q] = vec2<f32>(rEven.x, rOdd.x);
      zOut[2u * q + 1u] = vec2<f32>(rEven.y, rOdd.y);
    } else {
      zOut[2u * q] = vec2<f32>(rEven.x - rOdd.y, rEven.y + rOdd.x);
      zOut[2u * q + 1u] = vec2<f32>(rEven.x + rOdd.y, rOdd.x - rEven.y);
    }
  }
  workgroupBarrier();
  for (var q = 0u; q < 4u; q = q + 1u) {
    let kx = 4u * sub + q;
    if (kx == 0u) {
      wgBuf[rowBase] = zOut[0u];
      wgBuf[rowBase + 32u] = zOut[1u];
    } else {
      wgBuf[rowBase + kx] = zOut[2u * q];
      wgBuf[rowBase + (64u - kx)] = zOut[2u * q + 1u];
    }
  }
  workgroupBarrier();

  // 7. Horizontal IFFT on 32 complex rows, returning valid center slice k1=2..5 directly in registers
  var vh: C8;
  for (var t = 0u; t < 8u; t = t + 1u) {
    vh[t] = wgBuf[rowBase + 8u * t + sub];
  }
  let ah = dft8(vh, true);
  var wh = vec2<f32>(1.0f, 0.0f);
  for (var k0 = 0u; k0 < 8u; k0 = k0 + 1u) {
    wgBuf[rowBase + 8u * k0 + sub] = cmul(ah[k0], wh);
    wh = cmul(wh, wStepInv);
  }
  workgroupBarrier();

  var uh: C8;
  for (var n0 = 0u; n0 < 8u; n0 = n0 + 1u) {
    uh[n0] = wgBuf[rowBase + 8u * sub + n0];
  }
  let bh = dft8(uh, true);
  workgroupBarrier();
  return C4(bh[2], bh[3], bh[4], bh[5]);
}

fn loadCoarseCached(lx: i32, ly: i32, coarseW: u32) -> vec3<f32> {
  let idx = u32(ly) * coarseW + u32(lx);
  let rg = wgBuf[2u * idx];
  let b = wgBuf[2u * idx + 1u].x;
  return vec3<f32>(rg.x, rg.y, b);
}

fn prolongCachedH(cx: i32, oddX: bool, cy: i32, cw: u32) -> vec3<f32> {
  if (oddX) {
    return 0.5f * (loadCoarseCached(cx, cy, cw) + loadCoarseCached(cx + 1, cy, cw));
  }
  return 0.125f * loadCoarseCached(cx - 1, cy, cw)
       + 0.750f * loadCoarseCached(cx, cy, cw)
       + 0.125f * loadCoarseCached(cx + 1, cy, cw);
}

fn prolongCachedAt(pLogical: vec2<i32>, cOrigin: vec2<i32>, cw: u32) -> vec3<f32> {
  let mx = (pLogical.x >> 1) - cOrigin.x;
  let my = (pLogical.y >> 1) - cOrigin.y;
  let oddX = (pLogical.x & 1) != 0;
  let oddY = (pLogical.y & 1) != 0;
  if (oddY) {
    return 0.5f * (prolongCachedH(mx, oddX, my, cw) + prolongCachedH(mx, oddX, my + 1, cw));
  }
  return 0.125f * prolongCachedH(mx, oddX, my - 1, cw)
       + 0.750f * prolongCachedH(mx, oddX, my, cw)
       + 0.125f * prolongCachedH(mx, oddX, my + 1, cw);
}

@compute @workgroup_size(256)
fn conv64Rgb(
  @builtin(local_invocation_index) tid: u32,
  @builtin(workgroup_id) wg: vec3<u32>,
) {
  // Requires coreRadius >= 16 (so valid step = 64 - 2*coreRadius <= 32).
  let r = cfg.coreRadius;
  let step = 64u - 2u * r;
  let tileOutOrigin = vec2<i32>(i32(wg.x * step), i32(wg.y * step));
  if (tileOutOrigin.x >= i32(cfg.dstSize.x) || tileOutOrigin.y >= i32(cfg.dstSize.y)) {
    return;
  }
  let patchOrigin = tileOutOrigin - vec2<i32>(cfg.padCells) - vec2<i32>(i32(r));

  let m = tid >> 3u;
  let sub = tid & 7u;
  let yEven = i32(2u * m);
  let yOdd = yEven + 1;
  let ang = f32(sub) * TWO_PI_OVER_64;
  let wStepFwd = vec2<f32>(cos(ang), -sin(ang));
  let invN2 = 1.0f / 4096.0f;

  var gEven: array<f32, 8>;
  var gOdd: array<f32, 8>;
  var bEven: array<f32, 8>;
  var bOdd: array<f32, 8>;

  for (var t = 0u; t < 8u; t = t + 1u) {
    let x = i32(8u * t + sub);
    let s0 = loadNormalizedSource(patchOrigin + vec2<i32>(x, yEven));
    let s1 = loadNormalizedSource(patchOrigin + vec2<i32>(x, yOdd));
    wgBuf[m * 64u + u32(x)] = vec2<f32>(s0.x, s1.x);
    gEven[t] = s0.y;
    gOdd[t] = s1.y;
    bEven[t] = s0.z;
    bOdd[t] = s1.z;
  }
  workgroupBarrier();
  let outR = convolve64Band(tid, 0u, wStepFwd);

  for (var t = 0u; t < 8u; t = t + 1u) {
    wgBuf[m * 64u + 8u * t + sub] = vec2<f32>(gEven[t], gOdd[t]);
  }
  workgroupBarrier();
  let outG = convolve64Band(tid, 1u, wStepFwd);

  for (var t = 0u; t < 8u; t = t + 1u) {
    wgBuf[m * 64u + 8u * t + sub] = vec2<f32>(bEven[t], bOdd[t]);
  }
  workgroupBarrier();
  let outB = convolve64Band(tid, 2u, wStepFwd);

  // Coalesced handoff: scatter valid step x step (<= 32 x 32) pixels into wgBuf[0..2047]
  for (var rowOff = 0u; rowOff < 2u; rowOff = rowOff + 1u) {
    let py = 2u * m + rowOff;
    if (py >= r && py < r + step) {
      let ly = py - r;
      for (var k = 0u; k < 4u; k = k + 1u) {
        let px = 8u * (k + 2u) + sub;
        if (px >= r && px < r + step) {
          let lx = px - r;
          let p = ly * 32u + lx;
          let rVal = select(outR[k].x, outR[k].y, rowOff == 1u) * invN2;
          let gVal = select(outG[k].x, outG[k].y, rowOff == 1u) * invN2;
          let bVal = select(outB[k].x, outB[k].y, rowOff == 1u) * invN2;
          wgBuf[2u * p] = vec2<f32>(rVal, gVal);
          wgBuf[2u * p + 1u] = vec2<f32>(bVal, 0.0f);
        }
      }
    }
  }
  workgroupBarrier();

  // Remap all 256 threads to 32-wide coalesced output layout: 4 pixels per thread!
  let lx = tid & 31u;
  let lyBase = (tid >> 5u) * 4u;
  var pxRgb: array<vec3<f32>, 4>;
  for (var k = 0u; k < 4u; k = k + 1u) {
    let ly = lyBase + k;
    if (lx < step && ly < step) {
      let p = ly * 32u + lx;
      let rg = wgBuf[2u * p];
      let b = wgBuf[2u * p + 1u].x;
      pxRgb[k] = vec3<f32>(rg.x, rg.y, b);
    } else {
      pxRgb[k] = vec3<f32>(0.0f);
    }
  }
  workgroupBarrier();

  let dstX = tileOutOrigin.x + i32(lx);
  let xValid = lx < step && dstX < i32(cfg.dstSize.x);

  // Optional fused cubic B-spline prolongation from coarsePlane (cached in wgBuf!)
  let hasProlong = (cfg.flags & 1u) != 0u;
  if (hasProlong) {
    let pLogOrigin = tileOutOrigin - vec2<i32>(cfg.padCells);
    let cOrigin = vec2<i32>((pLogOrigin.x >> 1) - 1, (pLogOrigin.y >> 1) - 1);
    let cw = 19u; // covers step<=32 -> 16 coarse cells + 1 left + 2 right
    let totalC = cw * cw; // 361 <= 1024
    for (var ci = tid; ci < totalC; ci = ci + 256u) {
      let cy = i32(ci / cw);
      let cx = i32(ci % cw);
      let cc = cOrigin + vec2<i32>(cx, cy) + vec2<i32>(cfg.coarsePadCells);
      var cVal = vec3<f32>(0.0f);
      if (all(cc >= vec2<i32>(0)) && all(cc < vec2<i32>(cfg.coarseSize))) {
        cVal = coarsePlane[u32(cc.y) * cfg.coarseStride + u32(cc.x)].xyz;
      }
      wgBuf[2u * ci] = cVal.xy;
      wgBuf[2u * ci + 1u] = vec2<f32>(cVal.z, 0.0f);
    }
    workgroupBarrier();

    if (xValid) {
      for (var k = 0u; k < 4u; k = k + 1u) {
        let ly = lyBase + k;
        let dstY = tileOutOrigin.y + i32(ly);
        if (ly < step && dstY < i32(cfg.dstSize.y)) {
          let pLogical = vec2<i32>(dstX, dstY) - vec2<i32>(cfg.padCells);
          pxRgb[k] = pxRgb[k] + prolongCachedAt(pLogical, cOrigin, cw);
        }
      }
    }
  }

  let accumulate = (cfg.flags & 2u) != 0u;
  let clampPos = (cfg.flags & 4u) != 0u;
  let copyAlpha = (cfg.flags & 8u) != 0u;

  if (xValid) {
    for (var k = 0u; k < 4u; k = k + 1u) {
      let ly = lyBase + k;
      let dstY = tileOutOrigin.y + i32(ly);
      if (ly < step && dstY < i32(cfg.dstSize.y)) {
        let dstIdx = u32(dstY) * cfg.dstStride + u32(dstX);
        var rgb = pxRgb[k];
        if (accumulate) {
          rgb = rgb + dstPlane[dstIdx].xyz;
        }
        if (clampPos) {
          rgb = max(rgb, vec3<f32>(0.0f));
        }
        var alpha = 0.0f;
        if (copyAlpha) {
          alpha = srcPlane[u32(dstY) * cfg.srcStride + u32(dstX)].w;
        } else if (accumulate) {
          alpha = dstPlane[dstIdx].w;
        }
        dstPlane[dstIdx] = vec4<f32>(rgb, alpha);
      }
    }
  }
}

// -----------------------------------------------------------------------------
// Pass 3: High-Occupancy Chunked Tile-Culled Bright-Star Exact-Kernel Gather
//   Dedicated pass uses only 5,120 B WG mem & minimal registers for max M3 occupancy.
//   Processes 32x32 tiles with 100% SIMD-coalesced 12 B/texel exactKernel reads.
// -----------------------------------------------------------------------------

var<workgroup> bgScan: array<vec2<u32>, 256>;
var<workgroup> bgPos: array<vec2<f32>, 128>;
var<workgroup> bgMeta: array<vec4<f32>, 128>; // (rAct, flux.r, flux.g, flux.b)
var<workgroup> bgCount: u32;

@compute @workgroup_size(256)
fn brightGather(
  @builtin(local_invocation_index) tid: u32,
  @builtin(workgroup_id) wg: vec3<u32>,
) {
  if (tid == 0u) {
    let cap = select(cfg.maxBright, min(cfg.maxBright, brightList.cap), brightList.cap > 0u);
    bgCount = min(brightList.count, cap);
  }
  let totalBright = workgroupUniformLoad(&bgCount);
  if (totalBright == 0u) {
    return;
  }

  let tileOutOrigin = vec2<i32>(i32(wg.x * 32u), i32(wg.y * 32u));
  if (tileOutOrigin.x >= i32(cfg.dstSize.x) || tileOutOrigin.y >= i32(cfg.dstSize.y)) {
    return;
  }
  let tileMin = tileOutOrigin;
  let tileMax = min(tileOutOrigin + vec2<i32>(31, 31), vec2<i32>(cfg.dstSize) - vec2<i32>(1));

  let lx = tid & 31u;
  let lyBase = (tid >> 5u) * 4u;
  let dstX = tileOutOrigin.x + i32(lx);
  let xValid = dstX < i32(cfg.dstSize.x);
  let rHf = i32(cfg.hfRadius);
  let kSide = 2 * rHf + 1;

  var addRgb = array<vec3<f32>, 4>(vec3<f32>(0.0f), vec3<f32>(0.0f), vec3<f32>(0.0f), vec3<f32>(0.0f));
  var anyTileHit = false;

  for (var baseB = 0u; baseB < totalBright; baseB = baseB + 128u) {
    var keep = 0u;
    var star: BrightStar;
    if (tid < 128u) {
      let bIdx = baseB + tid;
      if (bIdx < totalBright) {
        star = brightList.items[bIdx];
        let baseP = vec2<i32>(floor(star.pos));
        let bMin = baseP - vec2<i32>(star.rAct);
        let bMax = baseP + vec2<i32>(star.rAct + 1);
        if (all(bMax >= tileMin) && all(bMin <= tileMax)) {
          keep = 1u;
        }
      }
    }
    var v = keep;
    bgScan[tid] = vec2<u32>(v, 0u);
    workgroupBarrier();
    if (tid >= 1u && tid < 128u) { v = v + bgScan[tid - 1u].x; } bgScan[tid].y = v; workgroupBarrier();
    if (tid >= 2u && tid < 128u) { v = v + bgScan[tid - 2u].y; } bgScan[tid].x = v; workgroupBarrier();
    if (tid >= 4u && tid < 128u) { v = v + bgScan[tid - 4u].x; } bgScan[tid].y = v; workgroupBarrier();
    if (tid >= 8u && tid < 128u) { v = v + bgScan[tid - 8u].y; } bgScan[tid].x = v; workgroupBarrier();
    if (tid >= 16u && tid < 128u) { v = v + bgScan[tid - 16u].x; } bgScan[tid].y = v; workgroupBarrier();
    if (tid >= 32u && tid < 128u) { v = v + bgScan[tid - 32u].y; } bgScan[tid].x = v; workgroupBarrier();
    if (tid >= 64u && tid < 128u) { v = v + bgScan[tid - 64u].x; } bgScan[tid].y = v;

    let chunkHits = workgroupUniformLoad(&bgScan[127u]).y;
    if (chunkHits > 0u) {
      anyTileHit = true;
      if (keep == 1u) {
        let slot = v - 1u;
        bgPos[slot] = star.pos;
        bgMeta[slot] = vec4<f32>(f32(star.rAct), star.flux.x, star.flux.y, star.flux.z);
      }
      workgroupBarrier();

      if (xValid) {
        for (var h = 0u; h < chunkHits; h = h + 1u) {
          let sp = bgPos[h];
          let sMeta = bgMeta[h];
          let rAct = i32(sMeta.x);
          let baseP = vec2<i32>(floor(sp));
          let fr = sp - vec2<f32>(baseP);
          let dx = dstX - baseP.x;
          if (dx >= -rAct && dx <= rAct + 1) {
            let flux = sMeta.yzw;
            if (fr.x == 0.0f && fr.y == 0.0f) {
              if (dx <= rAct) {
                let kx = dx + rHf;
                for (var k = 0u; k < 4u; k = k + 1u) {
                  let dstY = tileOutOrigin.y + i32(lyBase + k);
                  if (dstY < i32(cfg.dstSize.y)) {
                    let dy = dstY - baseP.y;
                    if (abs(dy) <= rAct) {
                      let kOff = 3u * u32((dy + rHf) * kSide + kx);
                      let kv = vec3<f32>(exactKernel[kOff], exactKernel[kOff + 1u], exactKernel[kOff + 2u]);
                      addRgb[k] = addRgb[k] + flux * kv;
                    }
                  }
                }
              }
            } else {
              let wx0 = 1.0f - fr.x;
              let wx1 = fr.x;
              let wy0 = 1.0f - fr.y;
              let wy1 = fr.y;
              let inX0 = abs(dx) <= rAct;
              let inX1 = abs(dx - 1) <= rAct;
              let kx0 = dx + rHf;
              let kx1 = dx - 1 + rHf;
              for (var k = 0u; k < 4u; k = k + 1u) {
                let dstY = tileOutOrigin.y + i32(lyBase + k);
                if (dstY < i32(cfg.dstSize.y)) {
                  let dy = dstY - baseP.y;
                  if (dy >= -rAct && dy <= rAct + 1) {
                    var kv = vec3<f32>(0.0f);
                    if (abs(dy) <= rAct) {
                      let row0 = (dy + rHf) * kSide;
                      if (inX0) {
                        let o = 3u * u32(row0 + kx0);
                        kv = kv + (wx0 * wy0) * vec3<f32>(exactKernel[o], exactKernel[o + 1u], exactKernel[o + 2u]);
                      }
                      if (inX1) {
                        let o = 3u * u32(row0 + kx1);
                        kv = kv + (wx1 * wy0) * vec3<f32>(exactKernel[o], exactKernel[o + 1u], exactKernel[o + 2u]);
                      }
                    }
                    if (abs(dy - 1) <= rAct) {
                      let row1 = (dy - 1 + rHf) * kSide;
                      if (inX0) {
                        let o = 3u * u32(row1 + kx0);
                        kv = kv + (wx0 * wy1) * vec3<f32>(exactKernel[o], exactKernel[o + 1u], exactKernel[o + 2u]);
                      }
                      if (inX1) {
                        let o = 3u * u32(row1 + kx1);
                        kv = kv + (wx1 * wy1) * vec3<f32>(exactKernel[o], exactKernel[o + 1u], exactKernel[o + 2u]);
                      }
                    }
                    addRgb[k] = addRgb[k] + flux * kv;
                  }
                }
              }
            }
          }
        }
      }
    }
    workgroupBarrier();
  }

  if (anyTileHit && xValid) {
    for (var k = 0u; k < 4u; k = k + 1u) {
      let dstY = tileOutOrigin.y + i32(lyBase + k);
      if (dstY < i32(cfg.dstSize.y)) {
        let dstIdx = u32(dstY) * cfg.dstStride + u32(dstX);
        let prev = dstPlane[dstIdx];
        dstPlane[dstIdx] = vec4<f32>(max(prev.xyz + addRgb[k], vec3<f32>(0.0f)), prev.w);
      }
    }
  }
}
