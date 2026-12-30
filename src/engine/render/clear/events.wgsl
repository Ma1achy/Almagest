// #import ./media.wgsl
// #import ./transport.wgsl

struct ClrEvent {
  distanceM: f32,
  order: u32,
  kind: u32,
  slot: u32,
}

const CLR_EV_EXIT: u32 = 0u;
const CLR_EV_CLEAR: u32 = 1u;
const CLR_EV_SURF: u32 = 2u;
const CLR_EV_PT: u32 = 3u;
const CLR_EV_ENTER: u32 = 4u;

const CLR_KIND_MED_EXIT: u32 = 0u;
const CLR_KIND_VOL_EXIT: u32 = 1u;
const CLR_KIND_CLEAR: u32 = 2u;
const CLR_KIND_SURF: u32 = 3u;
const CLR_KIND_PT: u32 = 4u;
const CLR_KIND_MED_ENTER: u32 = 5u;
const CLR_KIND_VOL_ENTER: u32 = 6u;
const CLR_KIND_BRICK: u32 = 7u;

struct ClrEvents {
  events: array<ClrEvent, 96>,
  evCount: u32,
  clearHits: array<ClrSurfaceHit, 24>,
  clearSurfIds: array<u32, 24>,
  clearHitCount: u32,
  lSurfRad: array<vec3f, 16>,
  lSurfTrans: array<vec3f, 16>,
  lSurfEId: array<u32, 16>,
  lSurfCount: u32,
  lPtRad: array<vec3f, 16>,
  lPtCov: array<f32, 16>,
  lPtEId: array<u32, 16>,
  lPtCount: u32,
  nearestBrick: ClrBrickHit,
  opaqueM: f32,
}

fn clr_events(orig: vec3f, dir: vec3f, curMed: i32, isPrim: bool, px: u32, py: u32, upDir: vec3f, solidAngleSr: f32) -> ClrEvents {
  var hits: ClrEvents;
  let w = f32(clear_cfg.width);
  let h = f32(clear_cfg.height);
  let focalPx = clear_cfg.focalPx;
  let pxAng = 1.0 / focalPx;
  let pixelIdx = py * clear_cfg.width + px;
  hits.opaqueM = clr_field_reach(curMed);

  if (isPrim && clear_cfg.hitStride != 0u) {
    let sBase = clear_cfg.hitStride * pixelIdx;
    let end = sBase + clear_cfg.hitStride;
    let s0 = surface_grid[sBase];
    if (s0.x > 0.0 && s0.x < 1e37 && hits.lSurfCount < 16u && hits.evCount < 96u) {
      let s1 = surface_grid[end - 3u];
      let s2 = surface_grid[end - 2u];
      let s3 = surface_grid[end - 1u];
      if (all(s3.xyz <= vec3f(0.0))) { hits.opaqueM = min(hits.opaqueM, s0.x); }
      hits.lSurfRad[hits.lSurfCount] = s1.xyz + s2.xyz;
      hits.lSurfTrans[hits.lSurfCount] = s3.xyz;
      hits.lSurfEId[hits.lSurfCount] = bitcast<u32>(s0.w);
      hits.events[hits.evCount] = ClrEvent(s0.x, CLR_EV_SURF, CLR_KIND_SURF, hits.lSurfCount);
      hits.lSurfCount += 1u;
      hits.evCount += 1u;
    }
  }

  for (var si = 0u; si < clear_cfg.lightSurfCount; si++) {
    if (hits.lSurfCount >= 16u || hits.evCount >= 96u) { break; }
    let off = clr_lsurfs_off() + si * 7u;
    let v0 = prim_data[off];
    let v1 = prim_data[off + 1u];
    let v2 = prim_data[off + 2u];
    let v3 = prim_data[off + 3u];
    let v4 = prim_data[off + 4u];
    let v5 = prim_data[off + 5u];
    let v6 = prim_data[off + 6u];
    let sk = bitcast<u32>(v0.x);
    var tHit = -1.0;
    var refl = v5.xyz;
    if (sk == 0u) {
      if (clr_in_rect(px, py, bitcast<u32>(v0.z), bitcast<u32>(v0.w))) { tHit = v0.y; }
    } else if (sk == 1u) {
      let sp = clr_sphere_span(orig, dir, v1.xyz, v0.y);
      if (sp.y > sp.x && sp.x > CLR_EPS) {
        tHit = sp.x;
        if (v2.w > 0.0) {
          let nrm = normalize((orig + dir * tHit) - v1.xyz);
          refl *= max(0.0, dot(nrm, v2.xyz)) * v2.w;
        }
      }
    } else {
      tHit = clr_tri_hit(orig, dir, v1.xyz, v2.xyz, v3.xyz);
    }
    if (tHit > CLR_EPS && tHit <= hits.opaqueM) {
      if (all(v6.xyz <= vec3f(0.0))) { hits.opaqueM = min(hits.opaqueM, tHit); }
      hits.lSurfRad[hits.lSurfCount] = v4.xyz + refl;
      hits.lSurfTrans[hits.lSurfCount] = v6.xyz;
      hits.lSurfEId[hits.lSurfCount] = bitcast<u32>(v1.w);
      hits.events[hits.evCount] = ClrEvent(tHit, CLR_EV_SURF, CLR_KIND_SURF, hits.lSurfCount);
      hits.lSurfCount += 1u;
      hits.evCount += 1u;
    }
  }

  for (var ci = 0u; ci < clear_cfg.clearSurfCount; ci++) {
    if (hits.clearHitCount >= 24u || hits.evCount >= 96u) { break; }
    let sOff = clr_surfs_off() + ci * 8u;
    let matIdx = bitcast<u32>(prim_data[sOff + 6u].w);
    let mFlags = bitcast<u32>(mat_data[matIdx * 8u + 2u].w);
    let tagBits = bitcast<u32>(prim_data[sOff + 5u].w);
    let shapeType = tagBits & 0xfu;
    let hitA = clr_hit_clear_surface(ci, orig, dir, pxAng, hits.opaqueM, false);
    if (hitA.hit != 0u && hitA.distanceM <= hits.opaqueM) {
      if ((mFlags & 2u) == 0u && !clr_is_pure_slab(matIdx) && hitA.alpha >= 0.999) {
        hits.opaqueM = min(hits.opaqueM, hitA.distanceM);
      }
      hits.clearHits[hits.clearHitCount] = hitA;
      hits.clearSurfIds[hits.clearHitCount] = ci;
      hits.events[hits.evCount] = ClrEvent(hitA.distanceM, CLR_EV_CLEAR, CLR_KIND_CLEAR, hits.clearHitCount);
      hits.clearHitCount += 1u;
      hits.evCount += 1u;
    }
    if ((shapeType == 2u || shapeType == 4u) && ((mFlags & 3u) != 0u) && hits.clearHitCount < 24u && hits.evCount < 96u) {
      let hitB = clr_hit_clear_surface(ci, orig, dir, pxAng, hits.opaqueM, true);
      if (hitB.hit != 0u && hitB.distanceM <= hits.opaqueM && (hitA.hit == 0u || abs(hitB.distanceM - hitA.distanceM) > 2.0 * CLR_EPS)) {
        hits.clearHits[hits.clearHitCount] = hitB;
        hits.clearSurfIds[hits.clearHitCount] = ci;
        hits.events[hits.evCount] = ClrEvent(hitB.distanceM, CLR_EV_CLEAR, CLR_KIND_CLEAR, hits.clearHitCount);
        hits.clearHitCount += 1u;
        hits.evCount += 1u;
      }
    }
  }

  if (hits.evCount < 96u) {
    hits.nearestBrick = clr_nearest_brick(orig, dir, pxAng, hits.opaqueM, upDir);
    if (hits.nearestBrick.hit != 0u) {
      hits.opaqueM = hits.nearestBrick.distanceM;
      hits.events[hits.evCount] = ClrEvent(hits.opaqueM, CLR_EV_CLEAR, CLR_KIND_BRICK, 0u);
      hits.evCount += 1u;
    }
  }

  for (var mi = 0u; mi < clear_cfg.clearMedCount; mi++) {
    if (hits.evCount + 2u > 96u) { break; }
    let sp = clr_med_span(mi, orig, dir, curMed, px, py, hits.opaqueM);
    if (sp.y > sp.x) {
      hits.events[hits.evCount] = ClrEvent(sp.x, CLR_EV_ENTER, CLR_KIND_MED_ENTER, mi);
      hits.events[hits.evCount + 1u] = ClrEvent(sp.y, CLR_EV_EXIT, CLR_KIND_MED_EXIT, mi);
      hits.evCount += 2u;
    }
  }

  for (var vi = 0u; vi < clear_cfg.lightVolCount; vi++) {
    if (hits.evCount + 2u > 96u) { break; }
    let off = clr_lvols_off() + vi * 6u;
    let v0 = prim_data[off];
    let v1 = prim_data[off + 1u];
    let v2 = prim_data[off + 2u];
    let vk = bitcast<u32>(v0.x);
    var sp = vec2f(1.0, 0.0);
    if (vk == 0u) {
      if (clr_in_rect(px, py, bitcast<u32>(v1.w), bitcast<u32>(v2.w))) {
        sp = vec2f(max(0.0, v0.y), min(hits.opaqueM, v0.z));
      }
    } else if (vk == 1u) {
      let s = clr_sphere_span(orig, dir, v1.xyz, v0.y);
      if (s.y > s.x) { sp = vec2f(max(0.0, s.x), min(hits.opaqueM, s.y)); }
    } else {
      let s = clr_box_span(orig, dir, v1.xyz, v2.xyz);
      if (s.y > s.x) { sp = vec2f(max(0.0, s.x), min(hits.opaqueM, s.y)); }
    }
    if (sp.y > sp.x) {
      hits.events[hits.evCount] = ClrEvent(sp.x, CLR_EV_ENTER, CLR_KIND_VOL_ENTER, vi);
      hits.events[hits.evCount + 1u] = ClrEvent(sp.y, CLR_EV_EXIT, CLR_KIND_VOL_EXIT, vi);
      hits.evCount += 2u;
    }
  }

  for (var pi = 0u; pi < clear_cfg.lightPtCount; pi++) {
    if (hits.lPtCount >= 16u || hits.evCount >= 96u) { break; }
    let off = clr_lpts_off() + pi * 3u;
    let v0 = prim_data[off];
    let v1 = prim_data[off + 1u];
    let v2 = prim_data[off + 2u];
    let eId = bitcast<u32>(v1.w);
    var dup = false;
    if (eId != 0u) {
      for (var k = 0u; k < hits.lSurfCount; k++) { if (hits.lSurfEId[k] == eId) { dup = true; break; } }
      if (!dup) {
        for (var k = 0u; k < hits.clearHitCount; k++) {
          if (bitcast<u32>(prim_data[clr_surfs_off() + hits.clearSurfIds[k] * 8u + 7u].x) == eId) { dup = true; break; }
        }
      }
      if (!dup) {
        for (var k = 0u; k < clear_cfg.lightVolCount; k++) {
          if (bitcast<u32>(prim_data[clr_lvols_off() + k * 6u + 3u].w) == eId) { dup = true; break; }
        }
      }
    }
    if (dup) { continue; }
    let rel = v0.xyz - orig;
    let along = dot(rel, dir);
    if (along <= 0.0) { continue; }
    let distM = clr_len(rel);
    let flags = bitcast<u32>(v2.x);
    if (isPrim) {
      if (v0.z <= 0.0 || distM <= v0.w) { continue; }
      let u = 0.5 * w + focalPx * v0.x / v0.z;
      let v = 0.5 * h + focalPx * v0.y / v0.z;
      let ratio = v0.w / distM;
      let rPx = focalPx * (v0.w / v0.z) / sqrt(max(1e-30, (1.0 - ratio) * (1.0 + ratio)));
      let left = floor(u - rPx);
      let top = floor(v - rPx);
      let right = floor(u + rPx) + 1.0;
      let bottom = floor(v + rPx) + 1.0;
      if (f32(px) < left || f32(px) >= right || f32(py) < top || f32(py) >= bottom) { continue; }
      let single = (right - left == 1.0) && (bottom - top == 1.0);
      let covered = select(clr_disc_area(u - f32(px), v - f32(py), rPx), CLR_PI * rPx * rPx, single);
      if (!single && covered <= 0.0) { continue; }
      let share = select(covered / max(v2.y, 1e-30), 1.0, single);
      let deltaPx = length(vec2f(f32(px) + 0.5 - u, f32(py) + 0.5 - v));
      let frac = select(0.0, min(1.0, deltaPx / max(rPx, 1e-12)), rPx > 0.0);
      let nearM = distM - v0.w * sqrt(max(0.0, 1.0 - frac * frac));
      if (nearM > hits.opaqueM) { continue; }
      hits.lPtRad[hits.lPtCount] = v1.xyz * (share / solidAngleSr);
      hits.lPtCov[hits.lPtCount] = select(min(1.0, covered), 0.0, (flags & 1u) != 0u);
      hits.lPtEId[hits.lPtCount] = eId;
      hits.events[hits.evCount] = ClrEvent(nearM, CLR_EV_PT, CLR_KIND_PT, hits.lPtCount);
      hits.lPtCount += 1u;
      hits.evCount += 1u;
    } else {
      let side = clr_len(cross(rel, dir));
      let effR = max(v0.w, distM * sqrt(solidAngleSr / CLR_PI) * 1.15);
      if (side > effR) { continue; }
      let nearM = max(CLR_EPS, along - sqrt(max(0.0, effR * effR - side * side)));
      if (nearM > hits.opaqueM) { continue; }
      let radial = exp(-2.2 * pow(side / effR, 2.0));
      let omega = max(solidAngleSr, CLR_PI * pow(effR / distM, 2.0));
      hits.lPtRad[hits.lPtCount] = v1.xyz * (radial / omega);
      hits.lPtCov[hits.lPtCount] = select(radial * 0.9, 0.0, (flags & 1u) != 0u);
      hits.lPtEId[hits.lPtCount] = eId;
      hits.events[hits.evCount] = ClrEvent(nearM, CLR_EV_PT, CLR_KIND_PT, hits.lPtCount);
      hits.lPtCount += 1u;
      hits.evCount += 1u;
    }
  }

  if (clr_has_pass(CLR_BIT_OIT)) {
    for (var i = 1u; i < hits.evCount; i++) {
      let key = hits.events[i];
      var j = i;
      while (j > 0u) {
        let prev = hits.events[j - 1u];
        if (prev.distanceM < key.distanceM || (prev.distanceM == key.distanceM && prev.order <= key.order)) { break; }
        hits.events[j] = prev;
        j -= 1u;
      }
      hits.events[j] = key;
    }
  }
  return hits;
}
