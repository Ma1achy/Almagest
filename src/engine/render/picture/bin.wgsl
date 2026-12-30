struct BinParams {
  width: u32, height: u32, tilePx: u32, tilesX: u32,
  tilesY: u32, primCount: u32, maxTileItems: u32, maxPtSlots: u32,
  focalPx: f32, pxInfoOffset: u32, ptSlotsOffset: u32, maxWidePrims: u32,
  chunkStart: u32, chunkCount: u32, auxStart: u32, auxCount: u32,
  webFirstPrimitive: u32, webFirstRow: u32, spareA: u32, spareB: u32,
}

struct BinView {
  origin: vec3f, pixelX: f32,
  residual: vec3f, pixelY: f32,
  right: vec3f, focalPx: f32,
  down: vec3f, metres: f32,
  back: vec3f, shift: f32,
  nowS: f32, growS: f32, inGalaxy: f32, spare: f32,
}

@group(0) @binding(0) var<uniform> bin_cfg: BinParams;
@group(0) @binding(1) var<storage, read> bin_views: array<BinView>;
@group(0) @binding(2) var<storage, read> bin_index: array<u32>;
@group(0) @binding(3) var<storage, read> bin_prims: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> bin_proj: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> bin_meta: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> bin_tiles: array<u32>;
@group(0) @binding(7) var<storage, read_write> bin_pt_accum: array<atomic<u32>>;

const BIN_SURFACE_HIT: u32 = 0u;
const BIN_VOL_BOX: u32 = 1u;
const BIN_VOL_SPHERE: u32 = 2u;
const BIN_VOL_SLAB: u32 = 3u;
const BIN_POINT: u32 = 4u;
const BIN_CLOUD: u32 = 5u;
const BIN_ATMOSPHERE: u32 = 6u;
const BIN_SURFACE_SPHERE: u32 = 7u;
const BIN_SURFACE_TRIANGLE: u32 = 8u;
const BIN_FRAME_POINT: u32 = 9u;
const BIN_CUSTOM_VOL: u32 = 10u;

const BIN_PI: f32 = 3.14159265359;
const BIN_MAX_DIRECT_TILES: u32 = 64u;
const BIN_PT_SLICE_COUNT: u32 = 8u;
const BIN_PT_COALESCED_TAG: u32 = 9u;
const BIN_PT_MAY_DEDUP: u32 = 16u;
const BIN_ALLOC_STRIP: u32 = 8u;

struct ScreenRect {
  left: i32,
  top: i32,
  right: i32,
  bottom: i32,
  visible: u32,
}

fn bin_len(v: vec3f) -> f32 {
  let m = max(abs(v.x), max(abs(v.y), abs(v.z)));
  if (m == 0.0) { return 0.0; }
  return m * length(v / m);
}

fn bin_frame_rel(v: BinView, p: vec3f) -> vec3f {
  return (p - v.origin) - v.residual - v.shift * v.back;
}

fn bin_cam_from_rel(v: BinView, rel: vec3f) -> vec3f {
  return vec3f(dot(v.right, rel), dot(v.down, rel), -dot(v.back, rel));
}

fn bin_clip_rect(loX: f32, loY: f32, hiX: f32, hiY: f32) -> ScreenRect {
  let w = i32(bin_cfg.width);
  let h = i32(bin_cfg.height);
  let left = max(0, i32(floor(loX)));
  let top = max(0, i32(floor(loY)));
  let right = min(w, i32(ceil(hiX)));
  let bottom = min(h, i32(ceil(hiY)));
  if (left >= right || top >= bottom) { return ScreenRect(0, 0, 0, 0, 0u); }
  return ScreenRect(left, top, right, bottom, 1u);
}

fn bin_project_frame_box(frame: u32, leastRel: vec3f, mostRel: vec3f) -> ScreenRect {
  let v = bin_views[frame];
  let w = f32(bin_cfg.width);
  let h = f32(bin_cfg.height);
  let f = bin_cfg.focalPx;
  var loX = w;
  var loY = h;
  var hiX = 0.0;
  var hiY = 0.0;
  var front = false;
  var behind = false;
  for (var i = 0u; i < 8u; i++) {
    let corner = vec3f(
      select(leastRel.x, mostRel.x, (i & 1u) != 0u),
      select(leastRel.y, mostRel.y, (i & 2u) != 0u),
      select(leastRel.z, mostRel.z, (i & 4u) != 0u),
    );
    let cam = bin_cam_from_rel(v, corner);
    if (cam.z <= 0.0) { behind = true; continue; }
    front = true;
    let u = 0.5 * w + f * cam.x / cam.z;
    let py = 0.5 * h + f * cam.y / cam.z;
    loX = min(loX, u);
    hiX = max(hiX, u);
    loY = min(loY, py);
    hiY = max(hiY, py);
  }
  if (front && behind) { return ScreenRect(0, 0, i32(bin_cfg.width), i32(bin_cfg.height), 1u); }
  if (!front) { return ScreenRect(0, 0, 0, 0, 0u); }
  return bin_clip_rect(loX, loY, hiX, hiY);
}

fn bin_project_cam_sphere(centreM: vec3f, radiusM: f32) -> ScreenRect {
  let w = f32(bin_cfg.width);
  let h = f32(bin_cfg.height);
  let f = bin_cfg.focalPx;
  if (bin_len(centreM) <= radiusM) { return ScreenRect(0, 0, i32(bin_cfg.width), i32(bin_cfg.height), 1u); }
  var loX = w;
  var loY = h;
  var hiX = 0.0;
  var hiY = 0.0;
  var front = false;
  var behind = false;
  for (var i = 0u; i < 8u; i++) {
    let c = centreM + vec3f(
      select(-radiusM, radiusM, (i & 1u) != 0u),
      select(-radiusM, radiusM, (i & 2u) != 0u),
      select(-radiusM, radiusM, (i & 4u) != 0u),
    );
    if (c.z <= 0.0) { behind = true; continue; }
    front = true;
    let u = 0.5 * w + f * c.x / c.z;
    let py = 0.5 * h + f * c.y / c.z;
    loX = min(loX, u);
    hiX = max(hiX, u);
    loY = min(loY, py);
    hiY = max(hiY, py);
  }
  if (front && behind) { return ScreenRect(0, 0, i32(bin_cfg.width), i32(bin_cfg.height), 1u); }
  if (!front) { return ScreenRect(0, 0, 0, 0, 0u); }
  return bin_clip_rect(loX, loY, hiX, hiY);
}

fn bin_bits_u32(n: u32) -> u32 {
  var x = max(1u, n);
  var b = 0u;
  if (x >= 65536u) { x >>= 16u; b += 16u; }
  if (x >= 256u) { x >>= 8u; b += 8u; }
  if (x >= 16u) { x >>= 4u; b += 4u; }
  if (x >= 4u) { x >>= 2u; b += 2u; }
  if (x >= 2u) { b += 1u; }
  return b + 1u;
}

fn bin_pow2(e: i32) -> f32 {
  return bitcast<f32>(u32(clamp(e, -126, 127) + 127) << 23u);
}

fn bin_scale_pow2(val: f32, e: i32) -> f32 {
  if (val == 0.0) { return 0.0; }
  let e1 = clamp(e, -126, 127);
  let e2 = clamp(e - e1, -126, 127);
  return (val * bin_pow2(e1)) * bin_pow2(e2);
}

fn bin_hash(x: u32) -> u32 {
  var h = x;
  h ^= h >> 16u;
  h *= 0x7feb352du;
  h ^= h >> 15u;
  h *= 0x846ca68bu;
  h ^= h >> 16u;
  return h;
}

fn bin_quant_round(x: f32, h: u32) -> u32 {
  let clamped = clamp(x, 0.0, 2147483520.0);
  let fl = floor(clamped);
  let frac = clamped - fl;
  let u = f32(h & 0xffffu) * (1.0 / 65536.0);
  return u32(fl) + select(0u, 1u, frac > u);
}

fn bin_slice_of(distM: f32, minD: f32, maxD: f32) -> u32 {
  let logMin = log2(max(minD, 1e-30));
  let logMax = log2(max(maxD, 1e-30));
  let span = logMax - logMin;
  if (!(span > 1e-6)) { return 0u; }
  let logD = log2(max(distM, 1e-30));
  let t = clamp((logD - logMin) / span, 0.0, 0.999999);
  return min(BIN_PT_SLICE_COUNT - 1u, u32(t * f32(BIN_PT_SLICE_COUNT)));
}

fn bin_slice_bounds(slice: u32, pxMinD: f32, pxMaxD: f32) -> vec2f {
  let logMin = log2(max(pxMinD, 1e-30));
  let logMax = log2(max(pxMaxD, 1e-30));
  let span = logMax - logMin;
  if (!(span > 1e-6)) { return vec2f(pxMinD, pxMaxD); }
  let invN = 1.0 / f32(BIN_PT_SLICE_COUNT);
  let lo = select(exp2(logMin + f32(slice) * invN * span), pxMinD, slice == 0u);
  let hi = select(exp2(logMin + f32(slice + 1u) * invN * span), pxMaxD, slice + 1u == BIN_PT_SLICE_COUNT);
  return vec2f(lo, hi);
}

fn bin_emit_general(primIdx: u32, entry: u32, rect: ScreenRect, isOpaque: u32) {
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let metaGlobals = 4u * tileCount;
  let metaWideBase = metaGlobals + 8u + 3u * bin_cfg.width * bin_cfg.height;
  let tilePx = i32(bin_cfg.tilePx);
  let tx0 = u32(rect.left / tilePx);
  let tx1 = u32((rect.right - 1) / tilePx);
  let ty0 = u32(rect.top / tilePx);
  let ty1 = u32((rect.bottom - 1) / tilePx);
  let spanTiles = (tx1 - tx0 + 1u) * (ty1 - ty0 + 1u);
  bin_proj[2u * primIdx] = vec4f(
    bitcast<f32>(tx0 | (tx1 << 16u)),
    bitcast<f32>(ty0 | (ty1 << 16u)),
    bitcast<f32>(isOpaque),
    bitcast<f32>(2u),
  );
  bin_proj[2u * primIdx + 1u] = vec4f(bitcast<f32>(entry), 0.0, 0.0, 0.0);
  if (spanTiles <= BIN_MAX_DIRECT_TILES) {
    let slotOff = select(1u, 0u, isOpaque != 0u);
    for (var ty = ty0; ty <= ty1; ty++) {
      let row = ty * bin_cfg.tilesX;
      for (var tx = tx0; tx <= tx1; tx++) {
        atomicAdd(&bin_meta[4u * (row + tx) + slotOff], 1u);
      }
    }
  } else {
    let wSlot = atomicAdd(&bin_meta[metaGlobals + 2u], 1u);
    if (wSlot < bin_cfg.maxWidePrims) {
      atomicStore(&bin_meta[metaWideBase + wSlot], primIdx);
    }
  }
}

fn bin_emit_single_pt(primIdx: u32, px: u32, py: u32, distM: f32, cov: f32, irrad: vec3f, emitterId: u32) {
  let pixelIdx = py * bin_cfg.width + px;
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let pxBase = 4u * tileCount + 8u + 3u * pixelIdx;
  let safeDist = max(0.0, distM);
  let dBits = bitcast<u32>(safeDist);
  bin_proj[2u * primIdx] = vec4f(safeDist, cov, bitcast<f32>(pixelIdx), bitcast<f32>(1u));
  bin_proj[2u * primIdx + 1u] = vec4f(irrad.x, irrad.y, irrad.z, bitcast<f32>(emitterId));
  atomicAdd(&bin_meta[pxBase], 1u);
  atomicMin(&bin_meta[pxBase + 1u], dBits);
  atomicMax(&bin_meta[pxBase + 2u], dBits);
}

@compute @workgroup_size(64, 1, 1)
fn binClearMeta(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= bin_cfg.chunkCount) { return; }
  let idx = bin_cfg.chunkStart + gid.x;
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let metaGlobals = 4u * tileCount;
  let metaPxBase = metaGlobals + 8u;
  if (idx < metaGlobals) {
    atomicStore(&bin_meta[idx], 0u);
  } else if (idx == metaGlobals) {
    atomicStore(&bin_meta[idx], tileCount * 4u);
  } else if (idx < metaPxBase) {
    atomicStore(&bin_meta[idx], 0u);
  } else {
    let rem = (idx - metaPxBase) % 3u;
    atomicStore(&bin_meta[idx], select(0u, 0xffffffffu, rem == 1u));
  }
}

@compute @workgroup_size(64, 1, 1)
fn binClearSlots(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= bin_cfg.chunkCount) { return; }
  let slot = bin_cfg.chunkStart + gid.x;
  if (slot >= bin_cfg.maxPtSlots) { return; }
  let base = 8u * slot;
  atomicStore(&bin_pt_accum[base], 0u);
  atomicStore(&bin_pt_accum[base + 1u], 0u);
  atomicStore(&bin_pt_accum[base + 2u], 0u);
  atomicStore(&bin_pt_accum[base + 3u], 0u);
  atomicStore(&bin_pt_accum[base + 4u], 0u);
  atomicStore(&bin_pt_accum[base + 5u], 0u);
  atomicStore(&bin_pt_accum[base + 6u], 0u);
  atomicStore(&bin_pt_accum[base + 7u], 0u);
}

@compute @workgroup_size(64, 1, 1)
fn binProject(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= bin_cfg.chunkCount) { return; }
  let primIdx = bin_cfg.chunkStart + gid.x;
  if (primIdx >= bin_cfg.primCount) { return; }
  bin_proj[2u * primIdx] = vec4f(0.0, 0.0, 0.0, 0.0);
  bin_proj[2u * primIdx + 1u] = vec4f(0.0, 0.0, 0.0, 0.0);

  var entry: u32;
  if (primIdx < bin_cfg.webFirstPrimitive) {
    entry = bin_index[primIdx];
  } else {
    entry = (BIN_FRAME_POINT << 28u) | (bin_cfg.webFirstRow + 3u * (primIdx - bin_cfg.webFirstPrimitive));
  }
  let kind = (entry >> 28u) & 0xfu;
  let off = entry & 0x0fffffffu;
  let w = f32(bin_cfg.width);
  let h = f32(bin_cfg.height);
  let f = bin_cfg.focalPx;

  if (kind == BIN_SURFACE_HIT) {
    let v2 = bin_prims[off + 2u];
    let v3 = bin_prims[off + 3u];
    let loBits = bitcast<u32>(v2.w);
    let hiBits = bitcast<u32>(v3.w);
    let rect = bin_clip_rect(f32(loBits & 0xffffu), f32((loBits >> 16u) & 0xffffu), f32(hiBits & 0xffffu), f32((hiBits >> 16u) & 0xffffu));
    if (rect.visible != 0u) {
      bin_emit_general(primIdx, entry, rect, select(0u, 1u, all(v3.xyz <= vec3f(0.0))));
    }
    return;
  }
  if (kind == BIN_VOL_SLAB) {
    let v1 = bin_prims[off + 1u];
    let loBits = bitcast<u32>(v1.z);
    let hiBits = bitcast<u32>(v1.w);
    let rect = bin_clip_rect(f32(loBits & 0xffffu), f32((loBits >> 16u) & 0xffffu), f32(hiBits & 0xffffu), f32((hiBits >> 16u) & 0xffffu));
    if (rect.visible != 0u) { bin_emit_general(primIdx, entry, rect, 0u); }
    return;
  }
  if (kind == BIN_VOL_BOX) {
    let v0 = bin_prims[off];
    let v1 = bin_prims[off + 1u];
    let frameBits = bitcast<u32>(bin_prims[off + 5u].w);
    let frame = frameBits & 0x3fffffffu;
    let isFrameLocal = (frameBits & 0x40000000u) != 0u;
    let v = bin_views[frame];
    let leastRel = select(v0.xyz, bin_frame_rel(v, v0.xyz), isFrameLocal);
    let mostRel = select(v1.xyz, bin_frame_rel(v, v1.xyz), isFrameLocal);
    let rect = bin_project_frame_box(frame, leastRel, mostRel);
    if (rect.visible != 0u) { bin_emit_general(primIdx, entry, rect, 0u); }
    return;
  }
  if (kind == BIN_CUSTOM_VOL) {
    let v0 = bin_prims[off];
    let frame = bitcast<u32>(bin_prims[off + 1u].y) & 0x3fffffffu;
    let v = bin_views[frame];
    let leastRel = bin_frame_rel(v, v0.xyz);
    let mostRel = bin_frame_rel(v, v0.xyz + vec3f(v0.w));
    let rect = bin_project_frame_box(frame, leastRel, mostRel);
    if (rect.visible != 0u) { bin_emit_general(primIdx, entry, rect, 0u); }
    return;
  }
  if (kind == BIN_VOL_SPHERE) {
    let v0 = bin_prims[off];
    let rect = bin_project_cam_sphere(v0.xyz, v0.w);
    if (rect.visible != 0u) { bin_emit_general(primIdx, entry, rect, 0u); }
    return;
  }
  if (kind == BIN_SURFACE_SPHERE) {
    let v0 = bin_prims[off];
    let v3 = bin_prims[off + 3u];
    let rect = bin_project_cam_sphere(v0.xyz, v0.w);
    if (rect.visible != 0u) {
      bin_emit_general(primIdx, entry, rect, select(0u, 1u, all(v3.xyz <= vec3f(0.0))));
    }
    return;
  }
  if (kind == BIN_ATMOSPHERE) {
    let v0 = bin_prims[off];
    let topM = bin_prims[off + 1u].y;
    let rect = bin_project_cam_sphere(v0.xyz, topM);
    if (rect.visible != 0u) { bin_emit_general(primIdx, entry, rect, 0u); }
    return;
  }
  if (kind == BIN_CLOUD) {
    let v0 = bin_prims[off];
    let frameBits = bitcast<u32>(bin_prims[off + 4u].w);
    let frame = frameBits & 0x3fffffffu;
    let isFrameLocal = (frameBits & 0x40000000u) != 0u;
    let v = bin_views[frame];
    let leastRel = select(v0.xyz, bin_frame_rel(v, v0.xyz), isFrameLocal);
    let rect = bin_project_frame_box(frame, leastRel, leastRel + vec3f(v0.w));
    if (rect.visible != 0u) { bin_emit_general(primIdx, entry, rect, 0u); }
    return;
  }
  if (kind == BIN_SURFACE_TRIANGLE) {
    let a = bin_prims[off].xyz;
    let b = a + bin_prims[off + 1u].xyz;
    let c = a + bin_prims[off + 2u].xyz;
    let v5 = bin_prims[off + 5u];
    var loX = w;
    var loY = h;
    var hiX = 0.0;
    var hiY = 0.0;
    var front = false;
    var behind = false;
    for (var i = 0u; i < 3u; i++) {
      let p = select(select(c, b, i == 1u), a, i == 0u);
      if (p.z <= 0.0) { behind = true; continue; }
      front = true;
      let u = 0.5 * w + f * p.x / p.z;
      let py = 0.5 * h + f * p.y / p.z;
      loX = min(loX, u);
      hiX = max(hiX, u);
      loY = min(loY, py);
      hiY = max(hiY, py);
    }
    var rect = ScreenRect(0, 0, 0, 0, 0u);
    if (front && behind) { rect = ScreenRect(0, 0, i32(bin_cfg.width), i32(bin_cfg.height), 1u); }
    else if (front) { rect = bin_clip_rect(loX, loY, hiX, hiY); }
    if (rect.visible != 0u) {
      bin_emit_general(primIdx, entry, rect, select(0u, 1u, all(v5.xyz <= vec3f(0.0))));
    }
    return;
  }
  if (kind == BIN_POINT) {
    let v0 = bin_prims[off];
    let v1 = bin_prims[off + 1u];
    let v2 = bin_prims[off + 2u];
    let flags = bitcast<u32>(v2.y);
    let distM = bin_len(v0.xyz);
    if (v0.z <= 0.0 || distM <= v0.w) { return; }
    let u = 0.5 * w + f * v0.x / v0.z;
    let py = 0.5 * h + f * v0.y / v0.z;
    let ratio = v0.w / distM;
    let radPx = f * (v0.w / v0.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
    let left = floor(u - radPx);
    let top = floor(py - radPx);
    let right = floor(u + radPx) + 1.0;
    let bottom = floor(py + radPx) + 1.0;
    let subPixel = (radPx < 0.5) || ((right - left) == 1.0 && (bottom - top) == 1.0);
    let keepGeneral = (flags & (8u | BIN_PT_MAY_DEDUP)) != 0u;
    if (subPixel && !keepGeneral) {
      if (u < 0.0 || u >= w || py < 0.0 || py >= h) { return; }
      let px = min(bin_cfg.width - 1u, u32(floor(u)));
      let iy = min(bin_cfg.height - 1u, u32(floor(py)));
      let cov = select(min(1.0, BIN_PI * radPx * radPx), 0.0, (flags & 1u) != 0u);
      bin_emit_single_pt(primIdx, px, iy, distM - v0.w, cov, v1.xyz, bitcast<u32>(v1.w));
      return;
    }
    let rect = bin_clip_rect(left, top, right, bottom);
    if (rect.visible != 0u) {
      let isOpaque = select(0u, 1u, (flags & 1u) == 0u && radPx >= 0.5);
      bin_emit_general(primIdx, entry, rect, isOpaque);
    }
    return;
  }
  if (kind == BIN_FRAME_POINT) {
    let v0 = bin_prims[off];
    let v1 = bin_prims[off + 1u];
    let v2 = bin_prims[off + 2u];
    let unitM = v2.x;
    let frame = bitcast<u32>(v2.y) & 0x3fffffffu;
    let flags = bitcast<u32>(v2.z);
    let v = bin_views[frame];
    let centreM = bin_cam_from_rel(v, bin_frame_rel(v, v0.xyz)) * unitM;
    let distM = bin_len(centreM);
    let radM = v0.w;
    let web = (flags & WEB_POINT_FLAG) != 0u;
    if (web && web_outside(distM, v2.w)) { return; }
    let resolvedVol = (flags & 2u) != 0u && (radM * f >= 0.5 * distM || radM >= distM);
    if (resolvedVol) {
      let rect = bin_project_cam_sphere(centreM, radM);
      if (rect.visible != 0u) { bin_emit_general(primIdx, entry, rect, 0u); }
      return;
    }
    if (centreM.z <= 0.0 || distM <= radM) { return; }
    let u = 0.5 * w + f * centreM.x / centreM.z;
    let py = 0.5 * h + f * centreM.y / centreM.z;
    let ratio = radM / distM;
    let radPx = f * (radM / centreM.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
    let left = floor(u - radPx);
    let top = floor(py - radPx);
    let right = floor(u + radPx) + 1.0;
    let bottom = floor(py + radPx) + 1.0;
    let subPixel = (radPx < 0.5) || ((right - left) == 1.0 && (bottom - top) == 1.0);
    let keepGeneral = (flags & (4u | BIN_PT_MAY_DEDUP)) != 0u;
    if (subPixel && !keepGeneral) {
      if (u < 0.0 || u >= w || py < 0.0 || py >= h) { return; }
      let px = min(bin_cfg.width - 1u, u32(floor(u)));
      let iy = min(bin_cfg.height - 1u, u32(floor(py)));
      var irrad = (v1.xyz / (4.0 * BIN_PI * distM)) / distM;
      if (web) { irrad = web_irradiance(v1, off, distM, v2.w); }
      let cov = select(min(1.0, BIN_PI * radPx * radPx), 0.0, (flags & 1u) != 0u);
      bin_emit_single_pt(primIdx, px, iy, distM - radM, cov, irrad, bitcast<u32>(v1.w));
      return;
    }
    let rect = bin_clip_rect(left, top, right, bottom);
    if (rect.visible != 0u) {
      let isOpaque = select(0u, 1u, (flags & 1u) == 0u && radPx >= 0.5);
      bin_emit_general(primIdx, entry, rect, isOpaque);
    }
  }
}

@compute @workgroup_size(64, 1, 1)
fn binCountWide(
  @builtin(workgroup_id) wgId: vec3u,
  @builtin(local_invocation_index) lid: u32,
) {
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let tileIdx = bin_cfg.auxStart + wgId.x;
  if (wgId.x >= bin_cfg.auxCount || tileIdx >= tileCount) { return; }
  let tx = tileIdx % bin_cfg.tilesX;
  let ty = tileIdx / bin_cfg.tilesX;
  let metaGlobals = 4u * tileCount;
  let metaWideBase = metaGlobals + 8u + 3u * bin_cfg.width * bin_cfg.height;
  let wideTotal = min(atomicLoad(&bin_meta[metaGlobals + 2u]), bin_cfg.maxWidePrims);
  let endWide = min(wideTotal, bin_cfg.chunkStart + bin_cfg.chunkCount);

  var localOpq = 0u;
  var localNon = 0u;
  for (var idx = bin_cfg.chunkStart + lid; idx < endWide; idx += 64u) {
    let primIdx = atomicLoad(&bin_meta[metaWideBase + idx]);
    let p0 = bin_proj[2u * primIdx];
    let xBits = bitcast<u32>(p0.x);
    let yBits = bitcast<u32>(p0.y);
    let tx0 = xBits & 0xffffu;
    let tx1 = (xBits >> 16u) & 0xffffu;
    let ty0 = yBits & 0xffffu;
    let ty1 = (yBits >> 16u) & 0xffffu;
    if (tx >= tx0 && tx <= tx1 && ty >= ty0 && ty <= ty1) {
      if (bitcast<u32>(p0.z) != 0u) { localOpq += 1u; }
      else { localNon += 1u; }
    }
  }
  if (localOpq > 0u) { atomicAdd(&bin_meta[4u * tileIdx], localOpq); }
  if (localNon > 0u) { atomicAdd(&bin_meta[4u * tileIdx + 1u], localNon); }
}

@compute @workgroup_size(64, 1, 1)
fn binAllocTiles(@builtin(global_invocation_id) gid: vec3u) {
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let chunkEnd = min(tileCount, bin_cfg.chunkStart + bin_cfg.chunkCount);
  let baseTile = bin_cfg.chunkStart + gid.x * BIN_ALLOC_STRIP;
  if (baseTile >= chunkEnd) { return; }
  let stripLen = min(BIN_ALLOC_STRIP, chunkEnd - baseTile);

  var wantOpq: array<u32, 8>;
  var wantNon: array<u32, 8>;
  var totalNeed = 0u;
  for (var k = 0u; k < stripLen; k++) {
    let tileIdx = baseTile + k;
    let o = atomicLoad(&bin_meta[4u * tileIdx]);
    let n = atomicLoad(&bin_meta[4u * tileIdx + 1u]);
    wantOpq[k] = o;
    wantNon[k] = n;
    totalNeed += o + n;
  }

  let stripBase = select(0u, atomicAdd(&bin_meta[4u * tileCount], totalNeed), totalNeed > 0u);
  let limit = tileCount * 4u + bin_cfg.maxTileItems;
  var cursor = stripBase;
  for (var k = 0u; k < stripLen; k++) {
    let tileIdx = baseTile + k;
    let o = wantOpq[k];
    let n = wantNon[k];
    let need = o + n;
    let start = cursor;
    cursor += need;
    let avail = select(0u, limit - start, start < limit);
    let opqCount = min(o, avail);
    let nonCount = min(n, avail - opqCount);
    if (opqCount + nonCount < need) {
      atomicAdd(&bin_meta[4u * tileCount + 3u], need - opqCount - nonCount);
    }
    let tx = tileIdx % bin_cfg.tilesX;
    let ty = tileIdx / bin_cfg.tilesX;
    bin_tiles[4u * tileIdx] = ((ty * bin_cfg.tilePx) << 16u) | (tx * bin_cfg.tilePx);
    bin_tiles[4u * tileIdx + 1u] = start;
    bin_tiles[4u * tileIdx + 2u] = opqCount;
    bin_tiles[4u * tileIdx + 3u] = nonCount;
    atomicStore(&bin_meta[4u * tileIdx + 2u], start);
    atomicStore(&bin_meta[4u * tileIdx + 3u], start + opqCount);
  }
}

@compute @workgroup_size(64, 1, 1)
fn binAllocPixels(@builtin(global_invocation_id) gid: vec3u) {
  let pixelCount = bin_cfg.width * bin_cfg.height;
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let metaGlobals = 4u * tileCount;
  let metaPxBase = metaGlobals + 8u;
  let chunkEnd = min(pixelCount, bin_cfg.chunkStart + bin_cfg.chunkCount);
  let basePx = bin_cfg.chunkStart + gid.x * BIN_ALLOC_STRIP;
  if (basePx >= chunkEnd) { return; }
  let stripLen = min(BIN_ALLOC_STRIP, chunkEnd - basePx);

  var counts: array<u32, 8>;
  var needs: array<u32, 8>;
  var totalNeed = 0u;
  for (var k = 0u; k < stripLen; k++) {
    let p = basePx + k;
    let c = atomicLoad(&bin_meta[metaPxBase + 3u * p]);
    let n = min(c, BIN_PT_SLICE_COUNT);
    counts[k] = c;
    needs[k] = n;
    totalNeed += n;
  }

  let stripBase = select(0u, atomicAdd(&bin_meta[metaGlobals + 1u], totalNeed), totalNeed > 0u);
  var cursor = stripBase;
  for (var k = 0u; k < stripLen; k++) {
    let p = basePx + k;
    let pxBase = metaPxBase + 3u * p;
    let cnt = counts[k];
    if (cnt == 0u) {
      bin_tiles[bin_cfg.pxInfoOffset + p] = 0u;
      atomicStore(&bin_meta[pxBase], 0u);
      continue;
    }
    let myNeed = needs[k];
    let slotStart = cursor;
    cursor += myNeed;
    if (slotStart + myNeed > bin_cfg.maxPtSlots) {
      atomicAdd(&bin_meta[metaGlobals + 4u], myNeed);
      bin_tiles[bin_cfg.pxInfoOffset + p] = 0u;
      atomicStore(&bin_meta[pxBase], 0u);
      continue;
    }
    let pxTag = select(cnt, BIN_PT_COALESCED_TAG, cnt > BIN_PT_SLICE_COUNT);
    let info = (slotStart << 4u) | pxTag;
    atomicStore(&bin_meta[pxBase], info);
    if (cnt <= BIN_PT_SLICE_COUNT) {
      atomicStore(&bin_meta[pxBase + 1u], slotStart);
    }
  }
}

@compute @workgroup_size(64, 1, 1)
fn binScatterDirect(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= bin_cfg.chunkCount) { return; }
  let primIdx = bin_cfg.chunkStart + gid.x;
  if (primIdx >= bin_cfg.primCount) { return; }
  let p0 = bin_proj[2u * primIdx];
  let kindTag = bitcast<u32>(p0.w);
  if (kindTag == 0u) { return; }

  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let metaPxBase = 4u * tileCount + 8u;

  if (kindTag == 1u) {
    let p1 = bin_proj[2u * primIdx + 1u];
    let pixelIdx = bitcast<u32>(p0.z);
    let pxBase = metaPxBase + 3u * pixelIdx;
    let info = atomicLoad(&bin_meta[pxBase]);
    let pxTag = info & 0xfu;
    if (pxTag == 0u) { return; }
    let slotStart = info >> 4u;
    if (pxTag <= BIN_PT_SLICE_COUNT) {
      let slot = atomicAdd(&bin_meta[pxBase + 1u], 1u);
      if (slot < slotStart + pxTag) {
        let base = bin_cfg.ptSlotsOffset + 8u * slot;
        bin_tiles[base] = bitcast<u32>(p1.x);
        bin_tiles[base + 1u] = bitcast<u32>(p1.y);
        bin_tiles[base + 2u] = bitcast<u32>(p1.z);
        bin_tiles[base + 3u] = bitcast<u32>(p0.x);
        bin_tiles[base + 4u] = bitcast<u32>(p0.y);
        bin_tiles[base + 5u] = bitcast<u32>(p1.w);
        bin_tiles[base + 6u] = 0u;
        bin_tiles[base + 7u] = 0u;
      }
      return;
    }
    let minD = bitcast<f32>(atomicLoad(&bin_meta[pxBase + 1u]));
    let maxD = bitcast<f32>(atomicLoad(&bin_meta[pxBase + 2u]));
    let slice = bin_slice_of(p0.x, minD, maxD);
    let base = 8u * (slotStart + slice);
    let eMax = max(p1.x, max(p1.y, p1.z));
    let expBits = select(0u, max(1u, (bitcast<u32>(eMax) >> 23u) & 0xffu), eMax > 0.0);
    atomicAdd(&bin_pt_accum[base + 5u], 1u);
    atomicMax(&bin_pt_accum[base + 6u], expBits);
    return;
  }

  let xBits = bitcast<u32>(p0.x);
  let yBits = bitcast<u32>(p0.y);
  let tx0 = xBits & 0xffffu;
  let tx1 = (xBits >> 16u) & 0xffffu;
  let ty0 = yBits & 0xffffu;
  let ty1 = (yBits >> 16u) & 0xffffu;
  if ((tx1 - tx0 + 1u) * (ty1 - ty0 + 1u) > BIN_MAX_DIRECT_TILES) { return; }
  let isOpaque = bitcast<u32>(p0.z) != 0u;
  let entry = bitcast<u32>(bin_proj[2u * primIdx + 1u].x);
  for (var ty = ty0; ty <= ty1; ty++) {
    let row = ty * bin_cfg.tilesX;
    for (var tx = tx0; tx <= tx1; tx++) {
      let t = row + tx;
      let start = bin_tiles[4u * t + 1u];
      let opqCount = bin_tiles[4u * t + 2u];
      let nonCount = bin_tiles[4u * t + 3u];
      if (isOpaque) {
        let slot = atomicAdd(&bin_meta[4u * t + 2u], 1u);
        if (slot < start + opqCount) { bin_tiles[slot] = entry; }
      } else {
        let slot = atomicAdd(&bin_meta[4u * t + 3u], 1u);
        if (slot < start + opqCount + nonCount) { bin_tiles[slot] = entry; }
      }
    }
  }
}

@compute @workgroup_size(64, 1, 1)
fn binScatterWide(
  @builtin(workgroup_id) wgId: vec3u,
  @builtin(local_invocation_index) lid: u32,
) {
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let tileIdx = bin_cfg.auxStart + wgId.x;
  if (wgId.x >= bin_cfg.auxCount || tileIdx >= tileCount) { return; }
  let tx = tileIdx % bin_cfg.tilesX;
  let ty = tileIdx / bin_cfg.tilesX;
  let metaGlobals = 4u * tileCount;
  let metaWideBase = metaGlobals + 8u + 3u * bin_cfg.width * bin_cfg.height;
  let wideTotal = min(atomicLoad(&bin_meta[metaGlobals + 2u]), bin_cfg.maxWidePrims);
  let endWide = min(wideTotal, bin_cfg.chunkStart + bin_cfg.chunkCount);
  let start = bin_tiles[4u * tileIdx + 1u];
  let opqCount = bin_tiles[4u * tileIdx + 2u];
  let nonCount = bin_tiles[4u * tileIdx + 3u];

  for (var idx = bin_cfg.chunkStart + lid; idx < endWide; idx += 64u) {
    let primIdx = atomicLoad(&bin_meta[metaWideBase + idx]);
    let p0 = bin_proj[2u * primIdx];
    let xBits = bitcast<u32>(p0.x);
    let yBits = bitcast<u32>(p0.y);
    let tx0 = xBits & 0xffffu;
    let tx1 = (xBits >> 16u) & 0xffffu;
    let ty0 = yBits & 0xffffu;
    let ty1 = (yBits >> 16u) & 0xffffu;
    if (tx >= tx0 && tx <= tx1 && ty >= ty0 && ty <= ty1) {
      let entry = bitcast<u32>(bin_proj[2u * primIdx + 1u].x);
      if (bitcast<u32>(p0.z) != 0u) {
        let slot = atomicAdd(&bin_meta[4u * tileIdx + 2u], 1u);
        if (slot < start + opqCount) { bin_tiles[slot] = entry; }
      } else {
        let slot = atomicAdd(&bin_meta[4u * tileIdx + 3u], 1u);
        if (slot < start + opqCount + nonCount) { bin_tiles[slot] = entry; }
      }
    }
  }
}

@compute @workgroup_size(64, 1, 1)
fn binAccumSlices(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= bin_cfg.chunkCount) { return; }
  let primIdx = bin_cfg.chunkStart + gid.x;
  if (primIdx >= bin_cfg.primCount) { return; }
  let p0 = bin_proj[2u * primIdx];
  if (bitcast<u32>(p0.w) != 1u) { return; }

  let pixelIdx = bitcast<u32>(p0.z);
  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let pxBase = 4u * tileCount + 8u + 3u * pixelIdx;
  let info = atomicLoad(&bin_meta[pxBase]);
  if ((info & 0xfu) != BIN_PT_COALESCED_TAG) { return; }

  let minD = bitcast<f32>(atomicLoad(&bin_meta[pxBase + 1u]));
  let maxD = bitcast<f32>(atomicLoad(&bin_meta[pxBase + 2u]));
  let slice = bin_slice_of(p0.x, minD, maxD);
  let base = 8u * ((info >> 4u) + slice);
  let cnt = atomicLoad(&bin_pt_accum[base + 5u]);
  if (cnt == 0u) { return; }

  let mantBits = i32(31u - min(24u, bin_bits_u32(cnt)));
  let maxExp = atomicLoad(&bin_pt_accum[base + 6u]);
  let h = bin_hash(primIdx + 1u);
  if (maxExp > 0u) {
    let p1 = bin_proj[2u * primIdx + 1u];
    let scaleExp = mantBits - (i32(maxExp) - 126);
    let qR = bin_quant_round(bin_scale_pow2(p1.x, scaleExp), h);
    let qG = bin_quant_round(bin_scale_pow2(p1.y, scaleExp), h ^ 0x9e3779b9u);
    let qB = bin_quant_round(bin_scale_pow2(p1.z, scaleExp), h ^ 0x85ebca6bu);
    let qW = max(qR, max(qG, qB));
    if (qR > 0u) { atomicAdd(&bin_pt_accum[base], qR); }
    if (qG > 0u) { atomicAdd(&bin_pt_accum[base + 1u], qG); }
    if (qB > 0u) { atomicAdd(&bin_pt_accum[base + 2u], qB); }
    if (qW > 0u) {
      let sBounds = bin_slice_bounds(slice, minD, maxD);
      let sSpan = sBounds.y - sBounds.x;
      let frac = select(0.5, clamp((p0.x - sBounds.x) / sSpan, 0.0, 1.0), sSpan > 0.0);
      let qPos = bin_quant_round(f32(qW) * frac, h ^ 0x27d4eb2du);
      atomicAdd(&bin_pt_accum[base + 3u], qW);
      if (qPos > 0u) { atomicAdd(&bin_pt_accum[base + 4u], qPos); }
    }
  }
  if (p0.y > 0.0) {
    let tau = -log(max(1e-7, 1.0 - min(0.9999999, p0.y)));
    let qTau = bin_quant_round(bin_scale_pow2(tau, mantBits - 5), h ^ 0xc2b2ae35u);
    if (qTau > 0u) { atomicAdd(&bin_pt_accum[base + 7u], qTau); }
  }
}

@compute @workgroup_size(64, 1, 1)
fn binFinalizePixels(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= bin_cfg.chunkCount) { return; }
  let p = bin_cfg.chunkStart + gid.x;
  let pixelCount = bin_cfg.width * bin_cfg.height;
  if (p >= pixelCount) { return; }

  let tileCount = bin_cfg.tilesX * bin_cfg.tilesY;
  let pxBase = 4u * tileCount + 8u + 3u * p;
  let info = atomicLoad(&bin_meta[pxBase]);
  let pxTag = info & 0xfu;
  if (pxTag == 0u) { return; }
  let slotStart = info >> 4u;

  if (pxTag <= BIN_PT_SLICE_COUNT) {
    if (pxTag > 1u) {
      var fIrrR: array<u32, 8>;
      var fIrrG: array<u32, 8>;
      var fIrrB: array<u32, 8>;
      var fDist: array<f32, 8>;
      var fCov: array<u32, 8>;
      var fEid: array<u32, 8>;
      for (var i = 0u; i < pxTag; i++) {
        let base = bin_cfg.ptSlotsOffset + 8u * (slotStart + i);
        fIrrR[i] = bin_tiles[base];
        fIrrG[i] = bin_tiles[base + 1u];
        fIrrB[i] = bin_tiles[base + 2u];
        fDist[i] = bitcast<f32>(bin_tiles[base + 3u]);
        fCov[i] = bin_tiles[base + 4u];
        fEid[i] = bin_tiles[base + 5u];
      }
      for (var i = 1u; i < pxTag; i++) {
        let kR = fIrrR[i];
        let kG = fIrrG[i];
        let kB = fIrrB[i];
        let kD = fDist[i];
        let kC = fCov[i];
        let kE = fEid[i];
        var j = i;
        while (j > 0u) {
          let pD = fDist[j - 1u];
          let pE = fEid[j - 1u];
          if (pD < kD || (pD == kD && pE <= kE)) { break; }
          fIrrR[j] = fIrrR[j - 1u];
          fIrrG[j] = fIrrG[j - 1u];
          fIrrB[j] = fIrrB[j - 1u];
          fDist[j] = pD;
          fCov[j] = fCov[j - 1u];
          fEid[j] = pE;
          j -= 1u;
        }
        fIrrR[j] = kR;
        fIrrG[j] = kG;
        fIrrB[j] = kB;
        fDist[j] = kD;
        fCov[j] = kC;
        fEid[j] = kE;
      }
      for (var i = 0u; i < pxTag; i++) {
        let base = bin_cfg.ptSlotsOffset + 8u * (slotStart + i);
        bin_tiles[base] = fIrrR[i];
        bin_tiles[base + 1u] = fIrrG[i];
        bin_tiles[base + 2u] = fIrrB[i];
        bin_tiles[base + 3u] = bitcast<u32>(fDist[i]);
        bin_tiles[base + 4u] = fCov[i];
        bin_tiles[base + 5u] = fEid[i];
      }
    }
    bin_tiles[bin_cfg.pxInfoOffset + p] = info;
    return;
  }

  let pxMinD = bitcast<f32>(atomicLoad(&bin_meta[pxBase + 1u]));
  let pxMaxD = bitcast<f32>(atomicLoad(&bin_meta[pxBase + 2u]));
  var kept = 0u;
  for (var s = 0u; s < BIN_PT_SLICE_COUNT; s++) {
    let aBase = 8u * (slotStart + s);
    let cnt = atomicLoad(&bin_pt_accum[aBase + 5u]);
    if (cnt == 0u) { continue; }
    let mantBits = i32(31u - min(24u, bin_bits_u32(cnt)));
    let maxExp = atomicLoad(&bin_pt_accum[aBase + 6u]);
    var irrad = vec3f(0.0);
    if (maxExp > 0u) {
      let invScaleExp = (i32(maxExp) - 126) - mantBits;
      irrad = vec3f(
        bin_scale_pow2(f32(atomicLoad(&bin_pt_accum[aBase])), invScaleExp),
        bin_scale_pow2(f32(atomicLoad(&bin_pt_accum[aBase + 1u])), invScaleExp),
        bin_scale_pow2(f32(atomicLoad(&bin_pt_accum[aBase + 2u])), invScaleExp),
      );
    }
    let sBounds = bin_slice_bounds(s, pxMinD, pxMaxD);
    let sumW = atomicLoad(&bin_pt_accum[aBase + 3u]);
    let sumPos = atomicLoad(&bin_pt_accum[aBase + 4u]);
    let meanFrac = select(0.5, clamp(f32(sumPos) / f32(sumW), 0.0, 1.0), sumW > 0u);
    let repDist = mix(sBounds.x, sBounds.y, meanFrac);
    let sumTau = atomicLoad(&bin_pt_accum[aBase + 7u]);
    let cov = select(0.0, 1.0 - exp(-bin_scale_pow2(f32(sumTau), 5 - mantBits)), sumTau > 0u);
    let dst = bin_cfg.ptSlotsOffset + 8u * (slotStart + kept);
    bin_tiles[dst] = bitcast<u32>(irrad.x);
    bin_tiles[dst + 1u] = bitcast<u32>(irrad.y);
    bin_tiles[dst + 2u] = bitcast<u32>(irrad.z);
    bin_tiles[dst + 3u] = bitcast<u32>(repDist);
    bin_tiles[dst + 4u] = bitcast<u32>(cov);
    bin_tiles[dst + 5u] = 0u;
    bin_tiles[dst + 6u] = 0u;
    bin_tiles[dst + 7u] = 0u;
    kept += 1u;
  }
  bin_tiles[bin_cfg.pxInfoOffset + p] = select(0u, (slotStart << 4u) | kept, kept > 0u);
}
