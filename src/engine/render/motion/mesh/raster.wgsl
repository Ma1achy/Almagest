struct RasterParams {
  width: u32, height: u32, tilePx: u32, firstTile: u32,
  tileBatch: u32, triangleCount: u32, shadowTriCount: u32, flags: u32,
  focalPx: f32, prevFocalPx: f32, shadowBiasM: f32, shadowBvhNodeCount: u32,
  sunDir: vec3f, camOriginX: f32,
  sunFlux: vec3f, camOriginY: f32,
  skyRadiance: vec3f, camOriginZ: f32,
  groundBounce: vec3f, gridCellM: f32,
  waterAbsorb: vec3f, hasWater: f32,
  waterScatter: vec3f, horizonHazePerM: f32,
  camRight: vec3f, spare6: f32,
  camDown: vec3f, spare7: f32,
  camBack: vec3f, spare8: f32,
}

@group(0) @binding(0) var<uniform> ras_cfg: RasterParams;
@group(0) @binding(1) var<storage, read> ras_verts: array<vec4f>;
@group(0) @binding(2) var<storage, read> ras_tris: array<u32>;
@group(0) @binding(3) var<storage, read> ras_tiles: array<u32>;
@group(0) @binding(4) var<storage, read> ras_shadow_bvh: array<vec4f>;
@group(0) @binding(5) var<storage, read> ras_shadow_idx: array<u32>;
@group(0) @binding(6) var<storage, read_write> ras_surface_grid: array<vec4f>;

const RAS_FAR_M: f32 = 1e38;
const RAS_INV_PI: f32 = 0.318309886;

// source: Möller & Trumbore (1997), fast minimum storage ray-triangle intersection.
fn ras_hit_tri(orig: vec3f, dir: vec3f, a: vec3f, b: vec3f, c: vec3f) -> vec4f {
  let e1 = b - a;
  let e2 = c - a;
  let pVec = cross(dir, e2);
  let det = dot(e1, pVec);
  if (abs(det) < 1e-12) { return vec4f(-1.0, 0.0, 0.0, 0.0); }
  let inv = 1.0 / det;
  let tVec = orig - a;
  let u = dot(tVec, pVec) * inv;
  if (u < 0.0 || u > 1.0) { return vec4f(-1.0, 0.0, 0.0, 0.0); }
  let qVec = cross(tVec, e1);
  let v = dot(dir, qVec) * inv;
  if (v < 0.0 || u + v > 1.0) { return vec4f(-1.0, 0.0, 0.0, 0.0); }
  let distM = dot(e2, qVec) * inv;
  return vec4f(distM, 1.0 - u - v, u, v);
}

fn ras_sun_cam_dir() -> vec3f {
  let s = normalize(ras_cfg.sunDir);
  return normalize(vec3f(dot(s, ras_cfg.camRight), dot(s, ras_cfg.camDown), -dot(s, ras_cfg.camBack)));
}

fn ras_hash2(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn ras_noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = ras_hash2(i);
  let b = ras_hash2(i + vec2f(1.0, 0.0));
  let c = ras_hash2(i + vec2f(0.0, 1.0));
  let d = ras_hash2(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn ras_fbm2(p: vec2f) -> f32 {
  return 0.55 * ras_noise2(p) + 0.30 * ras_noise2(p * 2.17 + vec2f(13.1, 7.7)) + 0.15 * ras_noise2(p * 4.63 + vec2f(5.3, 19.4));
}

fn ras_pattern_albedo(baseAlb: vec3f, worldHit: vec3f, distM: f32, patternCode: u32) -> vec3f {
  if (patternCode == 0u) { return baseAlb; }
  if (patternCode == 1u) {
    let cell = max(0.1, ras_cfg.gridCellM);
    let major = cell * 5.0;
    let gx = abs(fract(worldHit.x / cell + 0.5) - 0.5) * cell;
    let gy = abs(fract(worldHit.y / cell + 0.5) - 0.5) * cell;
    let mx = abs(fract(worldHit.x / major + 0.5) - 0.5) * major;
    let my = abs(fract(worldHit.y / major + 0.5) - 0.5) * major;
    let pixW = max(0.004, (distM / max(ras_cfg.focalPx, 1.0)) * 1.45);
    let minorW = max(0.015 * cell, 0.7 * pixW);
    let majorW = max(0.016 * major, 0.9 * pixW);
    let minorRaw = 1.0 - smoothstep(minorW * 0.4, minorW + pixW, min(gx, gy));
    let majorRaw = 1.0 - smoothstep(majorW * 0.4, majorW + pixW, min(mx, my));
    let minorFade = clamp(cell / (pixW * 4.5) - 0.4, 0.0, 1.0);
    let majorFade = clamp(major / (pixW * 4.5) - 0.4, 0.0, 1.0);
    let k = 1.0 - 0.44 * minorRaw * minorFade - 0.34 * majorRaw * majorFade * (1.0 - minorRaw * minorFade);
    return vec3f(0.90, 0.91, 0.92) * clamp(k, 0.25, 1.0);
  }
  if (patternCode == 2u) {
    let p = worldHit.xy;
    let broad = ras_fbm2(p * 0.16);
    let mid = ras_fbm2(p * 1.05 + vec2f(4.2, -3.1));
    let fine = ras_noise2(p * 7.8 + vec2f(broad * 2.0, mid * 2.0));
    let fade = 1.0 / (1.0 + 0.04 * distM);
    let dry = 0.56 * broad + 0.44 * mid;
    let blade = (fine - 0.5) * 0.09 * fade;
    // source: Bowker et al. 1985 (NASA RP-1139), visible diffuse reflectance of meadow grass ~ 0.08-0.26.
    return clamp(vec3f(0.18 + 0.14 * dry + blade * 0.7, 0.24 + 0.14 * dry + blade, 0.08 + 0.06 * dry + blade * 0.3), vec3f(0.03), vec3f(0.62));
  }
  if (patternCode == 3u) {
    let p = worldHit.xy;
    let warp = vec2f(ras_noise2(p * 0.55), ras_noise2(p * 0.55 + vec2f(9.2, 4.7)));
    let ripple = ras_fbm2(p * 0.85 + warp * 1.1);
    let ridgeA = abs(ras_noise2(p * 1.6 + warp * 1.4) - 0.5) * 2.0;
    let ridgeB = abs(ras_noise2(p * 2.4 - warp * 1.2 + vec2f(3.7, 8.1)) - 0.5) * 2.0;
    let caustic = pow(clamp(1.0 - min(ridgeA, ridgeB), 0.0, 1.0), 3.2);
    let fade = 1.0 / (1.0 + 0.025 * distM);
    return clamp(vec3f(0.38 + 0.14 * ripple + 0.22 * caustic * fade, 0.42 + 0.13 * ripple + 0.22 * caustic * fade, 0.34 + 0.11 * ripple + 0.18 * caustic * fade), vec3f(0.08), vec3f(0.84));
  }
  let p = worldHit.xy;
  let strata = ras_fbm2(vec2f(worldHit.z * 1.45 + 0.22 * p.x, p.y * 0.32));
  let crevice = ras_fbm2(p * 0.75 + vec2f(worldHit.z * 0.9, -4.1));
  let grit = ras_fbm2(p * 3.4 + vec2f(worldHit.z * 1.8, 2.3));
  let fade = 1.0 / (1.0 + 0.02 * distM);
  let tone = 0.09 + 0.14 * strata + 0.08 * crevice + 0.09 * (grit - 0.5) * fade;
  return clamp(vec3f(tone * 1.14, tone * 0.98, tone * 0.82), vec3f(0.04), vec3f(0.6));
}

// source: Kay & Kajiya (1986), slab ray-AABB intersection for BVH shadow traversal.
fn ras_hit_aabb(orig: vec3f, invDir: vec3f, bMin: vec3f, bMax: vec3f) -> bool {
  let t0 = (bMin - orig) * invDir;
  let t1 = (bMax - orig) * invDir;
  let tMinV = min(t0, t1);
  let tMaxV = max(t0, t1);
  let tEnter = max(max(tMinV.x, tMinV.y), max(tMinV.z, 0.0));
  let tExit = min(min(tMaxV.x, tMaxV.y), tMaxV.z);
  return tExit >= tEnter;
}

fn ras_in_shadow(shadowOrig: vec3f, sunCam: vec3f, skipTri: u32) -> bool {
  if (ras_cfg.shadowBvhNodeCount == 0u) { return false; }
  let invDir = vec3f(
    select(1e12, 1.0 / sunCam.x, abs(sunCam.x) > 1e-8),
    select(1e12, 1.0 / sunCam.y, abs(sunCam.y) > 1e-8),
    select(1e12, 1.0 / sunCam.z, abs(sunCam.z) > 1e-8),
  );
  var stack: array<u32, 32>;
  var sp = 1u;
  stack[0] = 0u;
  while (sp > 0u) {
    sp -= 1u;
    let nodeIdx = stack[sp];
    let n0 = ras_shadow_bvh[2u * nodeIdx];
    let n1 = ras_shadow_bvh[2u * nodeIdx + 1u];
    if (!ras_hit_aabb(shadowOrig, invDir, n0.xyz, n1.xyz)) { continue; }
    let w0 = bitcast<u32>(n0.w);
    let w1 = bitcast<u32>(n1.w);
    if ((w1 & 0x80000000u) != 0u) {
      let count = w1 & 0x7fffffffu;
      for (var k = 0u; k < count; k++) {
        let s = ras_shadow_idx[w0 + k];
        if (s == skipTri) { continue; }
        let sb = 4u * s;
        let sa = ras_verts[4u * ras_tris[sb]].xyz;
        let sbv = ras_verts[4u * ras_tris[sb + 1u]].xyz;
        let sc = ras_verts[4u * ras_tris[sb + 2u]].xyz;
        if (ras_hit_tri(shadowOrig, sunCam, sa, sbv, sc).x > 0.0) { return true; }
      }
    } else if (sp + 2u <= 32u) {
      stack[sp] = w0;
      stack[sp + 1u] = w1;
      sp += 2u;
    }
  }
  return false;
}

@compute @workgroup_size(8, 8, 1)
fn rasterMotionHits(@builtin(global_invocation_id) gid: vec3u) {
  let tilePx = ras_cfg.tilePx;
  let tileArea = tilePx * tilePx;
  if (gid.y >= tilePx || (gid.y > 0u && gid.x >= ras_cfg.tileBatch * tilePx)) { return; }
  let linear = gid.x + gid.y * (ras_cfg.tileBatch * tilePx);
  let tileOff = linear / tileArea;
  if (tileOff >= ras_cfg.tileBatch) { return; }
  let local = linear - tileOff * tileArea;
  let tileSlot = ras_cfg.firstTile + tileOff;
  let hdr = tileSlot * 4u;
  let origin = ras_tiles[hdr];
  let px = (origin & 0xffffu) + (local % tilePx);
  let py = (origin >> 16u) + (local / tilePx);
  if (px >= ras_cfg.width || py >= ras_cfg.height) { return; }

  let w = f32(ras_cfg.width);
  let h = f32(ras_cfg.height);
  let sx = f32(px) + 0.5 - 0.5 * w;
  let sy = f32(py) + 0.5 - 0.5 * h;
  let camRay = normalize(vec3f(sx, sy, ras_cfg.focalPx));
  let itemStart = ras_tiles[hdr + 1u];
  let itemCount = ras_tiles[hdr + 2u];
  let pixelIdx = py * ras_cfg.width + px;
  let outBase = 4u * pixelIdx;

  var bestDist = RAS_FAR_M;
  var bestTri = 0xffffffffu;
  var bestBary = vec3f(0.0);

  for (var k = 0u; k < itemCount; k++) {
    let triIdx = ras_tiles[itemStart + k];
    let tBase = 4u * triIdx;
    let i0 = ras_tris[tBase];
    let i1 = ras_tris[tBase + 1u];
    let i2 = ras_tris[tBase + 2u];
    let aNow = ras_verts[4u * i0].xyz;
    let bNow = ras_verts[4u * i1].xyz;
    let cNow = ras_verts[4u * i2].xyz;
    let hit = ras_hit_tri(vec3f(0.0), camRay, aNow, bNow, cNow);
    if (hit.x > 1e-4 && hit.x < bestDist) {
      bestDist = hit.x;
      bestTri = triIdx;
      bestBary = hit.yzw;
    }
  }

  if (bestTri == 0xffffffffu) {
    ras_surface_grid[outBase] = vec4f(0.0);
    ras_surface_grid[outBase + 1u] = vec4f(0.0);
    ras_surface_grid[outBase + 2u] = vec4f(0.0);
    ras_surface_grid[outBase + 3u] = vec4f(0.0);
    return;
  }

  let tBase = 4u * bestTri;
  let i0 = ras_tris[tBase];
  let i1 = ras_tris[tBase + 1u];
  let i2 = ras_tris[tBase + 2u];
  let v0 = 4u * i0;
  let v1 = 4u * i1;
  let v2 = 4u * i2;

  let pNow = bestBary.x * ras_verts[v0].xyz + bestBary.y * ras_verts[v1].xyz + bestBary.z * ras_verts[v2].xyz;
  let pPrev = bestBary.x * ras_verts[v0 + 1u].xyz + bestBary.y * ras_verts[v1 + 1u].xyz + bestBary.z * ras_verts[v2 + 1u].xyz;
  let nWorldRaw = bestBary.x * ras_verts[v0 + 2u].xyz + bestBary.y * ras_verts[v1 + 2u].xyz + bestBary.z * ras_verts[v2 + 2u].xyz;
  let nWorld = normalize(nWorldRaw);
  let albBase = bestBary.x * ras_verts[v0 + 3u].xyz + bestBary.y * ras_verts[v1 + 3u].xyz + bestBary.z * ras_verts[v2 + 3u].xyz;
  let emitScale = bestBary.x * ras_verts[v0 + 1u].w + bestBary.y * ras_verts[v1 + 1u].w + bestBary.z * ras_verts[v2 + 1u].w;
  let transScalar = bestBary.x * ras_verts[v0 + 3u].w + bestBary.y * ras_verts[v1 + 3u].w + bestBary.z * ras_verts[v2 + 3u].w;
  let emitterId = bitcast<u32>(ras_verts[v0].w);
  let vertFlags = bitcast<u32>(ras_verts[v0 + 2u].w);
  let patternCode = (vertFlags >> 3u) & 7u;
  let camOrigin = vec3f(ras_cfg.camOriginX, ras_cfg.camOriginY, ras_cfg.camOriginZ);
  let worldHit = camOrigin + pNow.x * ras_cfg.camRight + pNow.y * ras_cfg.camDown - pNow.z * ras_cfg.camBack;
  let alb = ras_pattern_albedo(albBase, worldHit, bestDist, patternCode);

  let uNow = 0.5 * w + ras_cfg.focalPx * pNow.x / max(pNow.z, 1e-4);
  let vNow = 0.5 * h + ras_cfg.focalPx * pNow.y / max(pNow.z, 1e-4);
  let uPrev = 0.5 * w + ras_cfg.prevFocalPx * pPrev.x / max(pPrev.z, 1e-4);
  let vPrev = 0.5 * h + ras_cfg.prevFocalPx * pPrev.y / max(pPrev.z, 1e-4);
  let motionPx = vec2f(uNow - uPrev, vNow - vPrev);

  var nUse = nWorld;
  let viewWorld = normalize(-(camRay.x * ras_cfg.camRight + camRay.y * ras_cfg.camDown - camRay.z * ras_cfg.camBack));
  let isTranslucent = (vertFlags & 64u) != 0u;
  if (((vertFlags & 2u) != 0u || isTranslucent) && dot(nUse, viewWorld) < 0.0) {
    nUse = -nUse;
  }

  let sunDirW = normalize(ras_cfg.sunDir);
  var sunVis = 1.0;
  if ((ras_cfg.flags & 1u) != 0u && ras_cfg.shadowBvhNodeCount > 0u && dot(nUse, sunDirW) > 0.0) {
    let sunCam = ras_sun_cam_dir();
    let shadowOrig = pNow + sunCam * ras_cfg.shadowBiasM;
    if (ras_in_shadow(shadowOrig, sunCam, bestTri)) {
      sunVis = select(0.0, 0.68, isTranslucent);
    }
  }

  // source: Lambertian diffuse + Blinn-Phong Fresnel highlight for dielectrics (Schlick 1994, f0 = 0.04).
  let nDotL = select(max(0.0, dot(nUse, sunDirW)), 0.55 + 0.45 * abs(dot(nUse, sunDirW)), isTranslucent);
  let halfV = normalize(sunDirW + viewWorld);
  let isWater = (vertFlags & 4u) != 0u;
  let glossCode = (vertFlags >> 7u) & 15u;
  var shininess = select(28.0, 128.0, isWater);
  var f0 = select(0.04, 0.02, isWater);
  var specScale = select(0.35, 1.4, isWater);
  if (!isWater && glossCode > 0u) {
    let gloss = f32(glossCode - 1u) / 14.0;
    let g2 = gloss * gloss;
    shininess = mix(8.0, 140.0, g2);
    f0 = mix(0.02, 0.24, g2);
    specScale = mix(0.06, 1.35, gloss);
  }
  let cosV = max(0.0, dot(nUse, viewWorld));
  let mirrored = select(f0 + (1.0 - f0) * pow(1.0 - cosV, 5.0), fresnel(cosV, 1.333), isWater);
  let spec = pow(max(0.0, dot(nUse, halfV)), shininess) * mirrored * specScale;
  let skyShare = 0.5 + 0.5 * nUse.z;
  let ambient = mix(ras_cfg.groundBounce, ras_cfg.skyRadiance, skyShare);
  var reflected = alb * (ras_cfg.sunFlux * (nDotL * sunVis * RAS_INV_PI) + ambient) + ras_cfg.sunFlux * (spec * sunVis * RAS_INV_PI);
  if (isTranslucent) {
    let rim = pow(1.0 - cosV, 2.2);
    let backLit = max(0.0, dot(-nUse, sunDirW)) * 0.25;
    let glow = 0.22 + 0.42 * rim + backLit;
    reflected += alb * glow * (ras_cfg.skyRadiance + vec3f(0.35, 0.30, 0.32));
  }
  if (isWater) {
    reflected = mix(reflected, ras_cfg.skyRadiance * 1.45, clamp(mirrored * 0.88, 0.0, 0.92));
  }
  let emitted = alb * emitScale;

  if (ras_cfg.hasWater > 0.5) {
    let atten = exp(-ras_cfg.waterAbsorb * bestDist);
    reflected = reflected * atten + ras_cfg.waterScatter * (vec3f(1.0) - atten);
  } else if (ras_cfg.horizonHazePerM > 0.0) {
    let haze = clamp((1.0 - exp(-ras_cfg.horizonHazePerM * bestDist)) * 0.88, 0.0, 0.92);
    let horizonCol = ras_cfg.skyRadiance * 1.12 + vec3f(0.28, 0.29, 0.30);
    reflected = mix(reflected, horizonCol, haze);
  }

  ras_surface_grid[outBase] = vec4f(bestDist, motionPx.x, motionPx.y, bitcast<f32>(emitterId));
  ras_surface_grid[outBase + 1u] = vec4f(emitted, bitcast<f32>(1u));
  ras_surface_grid[outBase + 2u] = vec4f(reflected, 0.0);
  ras_surface_grid[outBase + 3u] = vec4f(vec3f(transScalar), 0.0);
}
