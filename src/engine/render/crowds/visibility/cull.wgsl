// #import ../thin.wgsl
struct CrowdView {
  origin: vec3f, pixelX: f32,
  residual: vec3f, pixelY: f32,
  right: vec3f, focalPx: f32,
  down: vec3f, metres: f32,
  back: vec3f, shift: f32,
  nowS: f32, growS: f32, viewFade: f32, spare: f32,
}

struct CrowdCell {
  posHi: vec3f, radiusM: f32,
  posLo: vec3f, frameIndex: u32,
  parentIndex: u32, cellFlags: u32, firstInstance: u32, instanceCount: u32,
  bornS: f32, growS: f32, coarseLowerM: f32, minPixelSize: f32,
}

struct CrowdInstance {
  posHi: vec3f, radiusM: f32,
  posLo: vec3f, scaleM: f32,
  quat: vec4f,
  parentOffset: vec3f, bornS: f32,
  archetypeIndex: u32, cellIndex: u32, emitterId: u32, instFlags: u32,
  reflectance: vec3f, emittedScale: f32,
  centre: vec3f, lot: f32,
  whole: vec3f, wholeRadiusM: f32,
}

struct CrowdParams {
  width: u32,
  height: u32,
  flags: u32,
  cellCount: u32,
  instanceCount: u32,
  sliceFirst: u32,
  sliceCount: u32,
  archetypeCount: u32,
  bucketCount: u32,
  sortBins: u32,
  hizWidth: u32,
  hizHeight: u32,
  hizLevels: u32,
  pickOffset: u32,
  countsOffset: u32,
  levelRows: u32,
  nearM: f32,
  targetErrorPx: f32,
  minSizePx: f32,
  logDepthSpan: f32,
  levelNearM: f32,
  levelErrorPx: f32,
  spare0: f32,
  spare1: f32,
}

@group(0) @binding(0) var<uniform> crowd_cfg: CrowdParams;
@group(0) @binding(1) var<storage, read> crowd_views: array<CrowdView>;
@group(0) @binding(2) var<storage, read> crowd_cells: array<CrowdCell>;
@group(0) @binding(3) var<storage, read> crowd_instances: array<CrowdInstance>;
@group(0) @binding(4) var<storage, read> crowd_lods: array<u32>;
@group(0) @binding(5) var<storage, read> hiz_pyramid: array<f32>;
@group(0) @binding(6) var<storage, read_write> cull_scratch: array<u32>;
@group(0) @binding(7) var<storage, read_write> crowd_counters: array<atomic<u32>>;

fn cr_camera_pos(frameIndex: u32, posHi: vec3f, posLo: vec3f) -> vec4f {
  let v = crowd_views[frameIndex];
  let rel = apart(posHi, posLo, v.origin, v.residual, v.spare);
  let camX = dot(v.right, rel) * v.metres;
  let camY = dot(v.down, rel) * v.metres;
  let depthM = (v.shift - dot(v.back, rel)) * v.metres;
  return vec4f(camX, camY, depthM, v.focalPx);
}

fn cr_outside_frustum(camX: f32, camY: f32, depthM: f32, radiusM: f32, focalPx: f32) -> bool {
  if (depthM + radiusM <= crowd_cfg.nearM) { return true; }
  let scaleMax = max(max(abs(camX), abs(camY)), max(abs(depthM), radiusM));
  if (scaleMax <= 0.0) { return false; }
  let inv = 1.0 / scaleMax;
  let sx = abs(camX) * inv;
  let sy = abs(camY) * inv;
  let sz = depthM * inv;
  let sr = radiusM * inv;
  let halfW = 0.5 * f32(crowd_cfg.width);
  let halfH = 0.5 * f32(crowd_cfg.height);
  let normX = length(vec2f(focalPx, halfW));
  let normY = length(vec2f(focalPx, halfH));
  if (sx * focalPx - halfW * sz > sr * normX) { return true; }
  if (sy * focalPx - halfH * sz > sr * normY) { return true; }
  return false;
}

fn cr_hiz_occluded(camX: f32, camY: f32, depthM: f32, radiusM: f32, focalPx: f32) -> bool {
  if (crowd_cfg.hizLevels == 0u || crowd_cfg.hizWidth == 0u || crowd_cfg.hizHeight == 0u) { return false; }
  let nearDepthM = depthM - radiusM;
  if (nearDepthM <= crowd_cfg.nearM) { return false; }
  let farDepthM = depthM + radiusM;
  let halfW = 0.5 * f32(crowd_cfg.width);
  let halfH = 0.5 * f32(crowd_cfg.height);
  let leftDen = select(farDepthM, nearDepthM, camX - radiusM < 0.0);
  let rightDen = select(nearDepthM, farDepthM, camX + radiusM < 0.0);
  let topDen = select(farDepthM, nearDepthM, camY - radiusM < 0.0);
  let botDen = select(nearDepthM, farDepthM, camY + radiusM < 0.0);
  let uMin = halfW + focalPx * (camX - radiusM) / leftDen;
  let uMax = halfW + focalPx * (camX + radiusM) / rightDen;
  let vMin = halfH + focalPx * (camY - radiusM) / topDen;
  let vMax = halfH + focalPx * (camY + radiusM) / botDen;
  let wf = f32(crowd_cfg.width);
  let hf = f32(crowd_cfg.height);
  if (uMax < 0.0 || vMax < 0.0 || uMin >= wf || vMin >= hf) { return false; }

  let scaleX = f32(crowd_cfg.hizWidth) / wf;
  let scaleY = f32(crowd_cfg.hizHeight) / hf;
  let x0 = u32(clamp(floor(uMin * scaleX), 0.0, f32(crowd_cfg.hizWidth - 1u)));
  let x1 = u32(clamp(floor(uMax * scaleX), 0.0, f32(crowd_cfg.hizWidth - 1u)));
  let y0 = u32(clamp(floor(vMin * scaleY), 0.0, f32(crowd_cfg.hizHeight - 1u)));
  let y1 = u32(clamp(floor(vMax * scaleY), 0.0, f32(crowd_cfg.hizHeight - 1u)));

  var lvl = 0u;
  var mipW = crowd_cfg.hizWidth;
  var mipH = crowd_cfg.hizHeight;
  var mipOff = 0u;
  loop {
    let tx0 = min(mipW - 1u, x0 >> lvl);
    let tx1 = min(mipW - 1u, x1 >> lvl);
    let ty0 = min(mipH - 1u, y0 >> lvl);
    let ty1 = min(mipH - 1u, y1 >> lvl);
    if ((tx1 - tx0 <= 1u && ty1 - ty0 <= 1u) || lvl + 1u >= crowd_cfg.hizLevels) {
      var farthestOcc = 1.0;
      for (var ty = ty0; ty <= ty1; ty++) {
        let row = mipOff + ty * mipW;
        for (var tx = tx0; tx <= tx1; tx++) {
          farthestOcc = min(farthestOcc, hiz_pyramid[row + tx]);
        }
      }
      let nearZ = min(1.0, crowd_cfg.nearM / nearDepthM);
      return nearZ < farthestOcc;
    }
    mipOff += mipW * mipH;
    mipW = max(1u, mipW >> 1u);
    mipH = max(1u, mipH >> 1u);
    lvl += 1u;
  }
  return false;
}

fn cr_lod_bucket_base(bucketIdx: u32) -> u32 {
  return crowd_cfg.archetypeCount * 8u + bucketIdx * 8u;
}

fn cr_pick_bucket(archetypeIndex: u32, scaleM: f32, effDepthM: f32, focalPx: f32) -> vec2u {
  let archOff = archetypeIndex * 8u;
  let firstBucket = crowd_lods[archOff];
  let lodCount = crowd_lods[archOff + 1u];
  if (lodCount == 0u) { return vec2u(0xffffffffu, 0u); }
  var desired = 0u;
  if ((crowd_cfg.flags & 16u) != 0u) {
    var lvl = lodCount - 1u;
    loop {
      let bOff = cr_lod_bucket_base(firstBucket + lvl);
      let errM = bitcast<f32>(crowd_lods[bOff + 4u]);
      let errPx = (errM * scaleM / effDepthM) * focalPx;
      if (errPx <= crowd_cfg.levelErrorPx) {
        desired = lvl;
        break;
      }
      if (lvl == 0u) {
        desired = 0u;
        break;
      }
      lvl -= 1u;
    }
  }
  let wantOff = cr_lod_bucket_base(firstBucket + desired);
  if (crowd_lods[wantOff + 3u] != 0u) {
    return vec2u(firstBucket + desired, 0u);
  }
  for (var up = desired + 1u; up < lodCount; up++) {
    let bOff = cr_lod_bucket_base(firstBucket + up);
    if (crowd_lods[bOff + 3u] != 0u) {
      return vec2u(firstBucket + up, 1u);
    }
  }
  var down = desired;
  loop {
    if (down == 0u) { break; }
    down -= 1u;
    let bOff = cr_lod_bucket_base(firstBucket + down);
    if (crowd_lods[bOff + 3u] != 0u) {
      return vec2u(firstBucket + down, 0u);
    }
  }
  return vec2u(0xffffffffu, 0u);
}

@compute @workgroup_size(64, 1, 1)
fn cullClear(@builtin(global_invocation_id) gid: vec3u) {
  let total = crowd_cfg.countsOffset + crowd_cfg.bucketCount * crowd_cfg.sortBins + crowd_cfg.bucketCount;
  if (gid.x < total) {
    atomicStore(&crowd_counters[gid.x], 0u);
  }
}

@compute @workgroup_size(64, 1, 1)
fn cullCells(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= crowd_cfg.cellCount) { return; }
  let cell = crowd_cells[gid.x];
  if ((cell.cellFlags & 1u) == 0u) {
    cull_scratch[gid.x] = 2u;
    return;
  }
  if ((cell.cellFlags & 2u) != 0u) {
    cull_scratch[gid.x] = 3u;
    return;
  }
  if ((crowd_cfg.flags & 1u) == 0u) {
    cull_scratch[gid.x] = 1u;
    return;
  }
  let cam = cr_camera_pos(cell.frameIndex, cell.posHi, cell.posLo);
  if ((crowd_cfg.flags & 2u) != 0u && cr_outside_frustum(cam.x, cam.y, cam.z, cell.radiusM, cam.w)) {
    cull_scratch[gid.x] = 0u;
    return;
  }
  let effDepth = max(crowd_cfg.nearM, cam.z - cell.radiusM);
  let diamPx = 2.0 * (cell.radiusM / effDepth) * cam.w;
  let cellMin = max(crowd_cfg.minSizePx, cell.minPixelSize);
  if ((crowd_cfg.flags & 4u) != 0u && (cell.cellFlags & 4u) == 0u && diamPx < cellMin) {
    cull_scratch[gid.x] = 0u;
    return;
  }
  if ((crowd_cfg.flags & 8u) != 0u && cr_hiz_occluded(cam.x, cam.y, cam.z, cell.radiusM, cam.w)) {
    cull_scratch[gid.x] = 0u;
    return;
  }
  cull_scratch[gid.x] = 1u;
}

@compute @workgroup_size(64, 1, 1)
fn cullInstances(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= crowd_cfg.sliceCount) { return; }
  let instIdx = crowd_cfg.sliceFirst + gid.x;
  if (instIdx >= crowd_cfg.instanceCount) { return; }
  let pickBase = crowd_cfg.pickOffset + instIdx * 3u;
  cull_scratch[pickBase] = 0xffffffffu;
  cull_scratch[pickBase + 1u] = 0u;
  cull_scratch[pickBase + 2u] = 0u;

  let inst = crowd_instances[instIdx];
  if ((inst.instFlags & 1u) == 0u) { return; }
  atomicAdd(&crowd_counters[0u], 1u);

  let cellVis = cull_scratch[inst.cellIndex];
  if (cellVis == 2u) {
    atomicAdd(&crowd_counters[6u], 1u);
    return;
  }
  if (cellVis == 3u) {
    atomicAdd(&crowd_counters[7u], 1u);
    return;
  }
  if (cellVis == 0u) {
    atomicAdd(&crowd_counters[5u], 1u);
    return;
  }

  let cell = crowd_cells[inst.cellIndex];
  let viewRow = crowd_views[cell.frameIndex];
  let born = max(cell.bornS, inst.bornS);
  let dur = max(1e-4, select(viewRow.growS, cell.growS, cell.growS > 0.0));
  var grow = 1.0;
  if ((crowd_cfg.flags & 64u) != 0u && born > 0.0) {
    grow = smoothstep(0.0, 1.0, (viewRow.nowS - born) / dur);
  }
  let grownLo = inst.posLo + (1.0 - grow) * inst.parentOffset;
  let cam = cr_camera_pos(cell.frameIndex, inst.posHi, grownLo + inst.centre);

  if ((crowd_cfg.flags & 2u) != 0u && cr_outside_frustum(cam.x, cam.y, cam.z, inst.radiusM, cam.w)) {
    atomicAdd(&crowd_counters[2u], 1u);
    return;
  }
  let effDepth = max(crowd_cfg.nearM, cam.z - inst.radiusM);
  let diamPx = 2.0 * (inst.radiusM / effDepth) * cam.w;
  let keepPt = (inst.instFlags & 2u) != 0u || (cell.cellFlags & 4u) != 0u;
  let thin = (inst.instFlags & 8u) != 0u;
  if ((crowd_cfg.flags & 4u) != 0u && diamPx < crowd_cfg.minSizePx &&
      select(!keepPt, thinned(diamPx, crowd_cfg.minSizePx, inst.lot) <= 0.0, thin)) {
    atomicAdd(&crowd_counters[3u], 1u);
    return;
  }
  if ((crowd_cfg.flags & 8u) != 0u && cr_hiz_occluded(cam.x, cam.y, cam.z, inst.radiusM, cam.w)) {
    atomicAdd(&crowd_counters[4u], 1u);
    return;
  }

  let whole = cr_camera_pos(crowd_cfg.levelRows + cell.frameIndex, inst.posHi, grownLo + inst.whole);
  let picked = cr_pick_bucket(inst.archetypeIndex, select(1.0, inst.scaleM, (inst.instFlags & 16u) != 0u), max(crowd_cfg.levelNearM, length(whole.xyz) - inst.wholeRadiusM), whole.w);
  let bucketIdx = picked.x;
  if (bucketIdx == 0xffffffffu) {
    atomicAdd(&crowd_counters[6u], 1u);
    return;
  }
  if (picked.y != 0u) {
    atomicAdd(&crowd_counters[14u], 1u);
  }

  let bOff = cr_lod_bucket_base(bucketIdx);
  let idxCount = crowd_lods[bOff];
  let lodIdx = min(3u, crowd_lods[bOff + 7u]);
  let clampedDepth = select(0.0, cam.z, cam.z > 0.0);
  let depthKey = bitcast<u32>(clampedDepth);
  var bin = 0u;
  if ((crowd_cfg.flags & 32u) != 0u && crowd_cfg.sortBins > 1u) {
    let ratio = log2(max(clampedDepth, crowd_cfg.nearM) / crowd_cfg.nearM);
    let norm = clamp(ratio / max(1.0, crowd_cfg.logDepthSpan), 0.0, 0.999999);
    bin = min(crowd_cfg.sortBins - 1u, u32(floor(norm * f32(crowd_cfg.sortBins))));
  }
  let subBucket = bucketIdx * crowd_cfg.sortBins + bin;
  cull_scratch[pickBase] = subBucket;
  cull_scratch[pickBase + 1u] = depthKey;
  cull_scratch[pickBase + 2u] = bitcast<u32>(grow);

  atomicAdd(&crowd_counters[1u], 1u);
  atomicAdd(&crowd_counters[8u + lodIdx], 1u);
  let tris = idxCount / 3u;
  let prevLo = atomicAdd(&crowd_counters[12u], tris);
  if (prevLo + tris < prevLo) {
    atomicAdd(&crowd_counters[13u], 1u);
  }
  atomicAdd(&crowd_counters[crowd_cfg.countsOffset + subBucket], 1u);
}
