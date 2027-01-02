// #import ../../shaders/phase.wgsl
// #import ../../../../core/physics/light/falloff.wgsl
// #import ./types.wgsl
// #import ./air.wgsl
// #import ./closure.wgsl

fn volumePhase(cosine: f32, phaseG: f32, phaseBackG: f32, phaseBackWeight: f32) -> f32 {
  let forward = phase_hg(cosine, phaseG);
  if (phaseBackWeight <= 0.0) { return forward; }
  return mix(forward, phase_hg(cosine, phaseBackG), phaseBackWeight);
}

struct LightCellSample {
  tau01: vec4f,
  tau23: vec4f,
  sh0: vec3f,
  skyAbove: f32,
  shX: vec3f,
  groundBelow: f32,
  shY: vec3f,
  terrainLit: f32,
  shZ: vec3f,
  reads: u32,
}

fn volumeGridRel(grid: VolumeLightGrid, pointM: vec3f) -> vec3f {
  if (grid.surfaceM > 0.0) {
    let r = max(length(pointM), 1e-3);
    let d = pointM / r;
    let u = dot(d, grid.axisX) * grid.surfaceM;
    let v = dot(d, grid.axisY) * grid.surfaceM;
    let h = r - grid.surfaceM;
    return vec3f(
      (u - grid.originM.x) / max(grid.sizeM.x, 1e-6) + 0.5,
      (v - grid.originM.y) / max(grid.sizeM.y, 1e-6) + 0.5,
      (h - grid.baseM) / max(grid.sizeM.z, 1e-6),
    );
  }
  let delta = pointM - grid.originM;
  return vec3f(
    dot(delta, grid.axisX) / max(grid.sizeM.x, 1e-6),
    dot(delta, grid.axisY) / max(grid.sizeM.y, 1e-6),
    dot(delta, grid.axisZ) / max(grid.sizeM.z, 1e-6),
  );
}

fn volumeLightCell(grid: VolumeLightGrid, ix: u32, iy: u32, iz: u32, slot: u32) -> vec4f {
  let index = grid.cellFirst + ((iz * grid.ny + iy) * grid.nx + ix) * VOL_LIGHT_STRIDE + slot;
  return volumeLightCells[index];
}

fn volumeReadSlot(grid: VolumeLightGrid, i0: vec3u, i1: vec3u, f: vec3f, slot: u32) -> vec4f {
  let c000 = volumeLightCell(grid, i0.x, i0.y, i0.z, slot);
  let c100 = volumeLightCell(grid, i1.x, i0.y, i0.z, slot);
  let c010 = volumeLightCell(grid, i0.x, i1.y, i0.z, slot);
  let c110 = volumeLightCell(grid, i1.x, i1.y, i0.z, slot);
  let c001 = volumeLightCell(grid, i0.x, i0.y, i1.z, slot);
  let c101 = volumeLightCell(grid, i1.x, i0.y, i1.z, slot);
  let c011 = volumeLightCell(grid, i0.x, i1.y, i1.z, slot);
  let c111 = volumeLightCell(grid, i1.x, i1.y, i1.z, slot);
  let a = mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y);
  let b = mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y);
  return mix(a, b, f.z);
}

fn volumeReadLight(gridIndex: u32, pointM: vec3f) -> LightCellSample {
  var result: LightCellSample;
  result.tau01 = vec4f(0.0);
  result.tau23 = vec4f(0.0);
  result.sh0 = vec3f(0.0);
  result.skyAbove = 1.0;
  result.shX = vec3f(0.0);
  result.groundBelow = 1.0;
  result.shY = vec3f(0.0);
  result.terrainLit = 1.0;
  result.shZ = vec3f(0.0);
  result.reads = 0u;
  if (gridIndex == VOL_NO_GRID) { return result; }
  let grid = volumeLightGrids[gridIndex];
  if (grid.nx == 0u || grid.ny == 0u || grid.nz == 0u) {
    result.sh0 = grid.skyNmgy / (2.0 * VOL_PI);
    return result;
  }
  let rel = volumeGridRel(grid, pointM);
  if (any(rel < vec3f(-0.02)) || any(rel > vec3f(1.02))) {
    result.sh0 = (grid.skyNmgy + grid.groundNmgy) / (2.0 * VOL_PI);
    return result;
  }
  let dims = vec3f(f32(grid.nx), f32(grid.ny), f32(grid.nz));
  let uvw = clamp(rel * dims - vec3f(0.5), vec3f(0.0), dims - vec3f(1.0001));
  let i0 = vec3u(u32(uvw.x), u32(uvw.y), u32(uvw.z));
  let i1 = min(i0 + vec3u(1u), vec3u(grid.nx - 1u, grid.ny - 1u, grid.nz - 1u));
  let f = uvw - vec3f(i0);
  result.tau01 = volumeReadSlot(grid, i0, i1, f, 0u);
  result.tau23 = volumeReadSlot(grid, i0, i1, f, 1u);
  let s2 = volumeReadSlot(grid, i0, i1, f, 2u);
  let s3 = volumeReadSlot(grid, i0, i1, f, 3u);
  let s4 = volumeReadSlot(grid, i0, i1, f, 4u);
  let s5 = volumeReadSlot(grid, i0, i1, f, 5u);
  result.sh0 = s2.xyz;
  result.skyAbove = s2.w;
  result.shX = s3.xyz;
  result.groundBelow = s3.w;
  result.shY = s4.xyz;
  result.terrainLit = s4.w;
  result.shZ = s5.xyz;
  result.reads = 8u;
  return result;
}

fn volumeLampPair(cellSample: LightCellSample, lampIndex: u32) -> vec2f {
  if (lampIndex == 0u) { return cellSample.tau01.xy; }
  if (lampIndex == 1u) { return cellSample.tau01.zw; }
  if (lampIndex == 2u) { return cellSample.tau23.xy; }
  return cellSample.tau23.zw;
}

struct LightStepResult {
  radianceStep: vec3f,
  goneNext: vec3f,
  mediumReads: u32,
  lightReads: u32,
  shadowSteps: u32,
}

fn volumeStepWeight(sigma: vec3f, dt: f32) -> vec3f {
  let tau = sigma * dt;
  let small = dt * (vec3f(1.0) - 0.5 * tau + (1.0 / 6.0) * tau * tau);
  let large = (vec3f(1.0) - exp(-min(tau, vec3f(80.0)))) / max(sigma, vec3f(1e-20));
  return select(large, small, tau < vec3f(1e-3));
}

struct LampDepth { depths: vec2f, steps: u32, lightReads: u32 }

fn volumeLampDepth(
  bound: VolumeBound,
  boundIndex: u32,
  pointM: vec3f,
  lampDir: vec3f,
  lampIndex: u32,
  footM: f32,
  jitter: f32,
  tauCam: f32,
  roughness: f32,
  baseCell: LightCellSample,
) -> LampDepth {
  let selfShadow = (bound.flags & VOL_FLAG_SELF_SHADOW) != 0u;
  if (!selfShadow || ((roughness < 0.25 || tauCam > 4.5) && bound.lightGrid != VOL_NO_GRID)) {
    return LampDepth(volumeLampPair(baseCell, lampIndex), 0u, 0u);
  }
  var reachM = max(bound.minStepM * 8.0, footM * 8.0);
  var coarseRest = 0.0;
  var behind = 0.0;
  var steps = 0u;
  var lightReads = 0u;
  if (bound.lightGrid != VOL_NO_GRID) {
    let grid = volumeLightGrids[bound.lightGrid];
    if (grid.localReachM > 0.0) { reachM = grid.localReachM; }
    if (grid.nx > 0u && grid.ny > 0u && grid.nz > 0u) {
      let farSample = volumeReadLight(bound.lightGrid, pointM + lampDir * reachM);
      lightReads += farSample.reads;
      let farPair = volumeLampPair(farSample, lampIndex);
      coarseRest = farPair.x;
      behind = volumeLampPair(baseCell, lampIndex).y;
      if (coarseRest > 42.0) {
        return LampDepth(vec2f(coarseRest, behind), steps, lightReads);
      }
    }
  }
  let ns = select(5u, 2u, tauCam > 1.2);
  var localTau = 0.0;
  var walked = 0.0;
  // source: planet-clouds render.rs geometric near steps before the coarse shadow grid read.
  for (var s = 0u; s < ns; s++) {
    var frac = 0.5;
    if (ns == 5u) {
      if (s == 0u) { frac = 0.04; }
      else if (s == 1u) { frac = 0.09; }
      else if (s == 2u) { frac = 0.17; }
      else if (s == 3u) { frac = 0.28; }
      else { frac = 0.42; }
    } else {
      frac = select(0.68, 0.32, s == 0u);
    }
    let segM = reachM * frac;
    let offsetM = walked + segM * (0.25 + 0.50 * fract(jitter + f32(s) * 0.618034));
    let sampleM = pointM + lampDir * offsetM;
    let m = volumeMedium(sampleM, max(footM, segM * 0.65), boundIndex);
    steps += 1u;
    let k = (m.extinctionPerM.x + m.extinctionPerM.y + m.extinctionPerM.z) / 3.0;
    localTau += k * segM;
    walked += segM;
    if (localTau + coarseRest > 50.0) { break; }
  }
  return LampDepth(vec2f(localTau + coarseRest, behind), steps, lightReads);
}

fn volumeLightStep(
  bound: VolumeBound,
  boundIndex: u32,
  medium: VolumeMedium,
  pointM: vec3f,
  rayDir: vec3f,
  footM: f32,
  jitter: f32,
  dt: f32,
  tauCam: f32,
  transmission: vec3f,
  gone: vec3f,
) -> LightStepResult {
  var res: LightStepResult;
  res.radianceStep = vec3f(0.0);
  res.goneNext = gone;
  res.mediumReads = 0u;
  res.lightReads = 0u;
  res.shadowSteps = 0u;

  let ext = medium.extinctionPerM;
  let sca = medium.scatteringPerM;
  let em = medium.emissionPerM;
  let weight = volumeStepWeight(ext, dt);
  res.radianceStep += transmission * em * weight;

  let scaSum = sca.x + sca.y + sca.z;
  if (scaSum <= 1e-12) { return res; }

  let extMean = (ext.x + ext.y + ext.z) / 3.0;
  let dd = extMean * dt;
  let albedo = clamp(sca / max(ext, vec3f(1e-12)), vec3f(0.0), vec3f(1.0));
  let multi = (bound.flags & VOL_FLAG_MULTI_SCATTER) != 0u;
  let cell = volumeReadLight(bound.lightGrid, pointM);
  res.lightReads += cell.reads;

  let upDir = bound.up * 1.0;
  let surfNorm = medium.surfaceNormal * 1.0;
  let hasNormal = dot(surfNorm, surfNorm) > 0.01;
  let rawNorm = select(upDir, normalize(surfNorm), hasNormal);
  let shadeDir = normalize(mix(upDir, rawNorm, select(0.0, 0.35, dot(rawNorm, upDir) > 0.5)));
  let shBounced = max(
    vec3f(0.0),
    cell.sh0 + 0.55 * (cell.shX * shadeDir.x + cell.shY * shadeDir.y + cell.shZ * shadeDir.z),
  );

  if (!multi) {
    var inscatter = shBounced;
    let lamps = min(bound.lampCount, 4u);
    for (var li = 0u; li < lamps; li++) {
      let lamp = volumeLamps[bound.lampFirst + li];
      var lampDir = lamp.direction;
      var flux = lamp.fluxNmgy;
      if (lamp.kind == 1u) {
        let delta = lamp.direction - pointM;
        let dist2 = dot(delta, delta);
        let dist = sqrt(max(dist2, 1e-6));
        lampDir = delta / dist;
        flux = point_irradiance(flux, sqrt(dist2 + max(lamp.angularRadiusRad * lamp.angularRadiusRad, 1.0)));
      }
      let toLamp = volumeLampDepth(
        bound, boundIndex, pointM, lampDir, li, footM, jitter, tauCam, medium.roughness, cell,
      );
      let depths = toLamp.depths;
      res.mediumReads += toLamp.steps; res.shadowSteps += toLamp.steps; res.lightReads += toLamp.lightReads;
      let atten = exp(-min(depths.x, 80.0)) * cell.terrainLit * medium.sunVisible;
      let ph = volumePhase(dot(rayDir, lampDir), medium.phaseG, medium.phaseBackG, medium.phaseBackWeight);
      inscatter += flux * (atten * ph);
    }
    res.radianceStep += transmission * sca * inscatter * weight;
    return res;
  }

  let q0 = CLOUD_FIT_Q0;
  let q2 = CLOUD_FIT_Q2;
  let q1 = sqrt(q0 * q2);
  let qv = vec3f(q0, q1, q2);
  let past = exp(-min(qv * dd, vec3f(80.0)));
  let w = gone * (vec3f(1.0) - past) / qv;
  res.goneNext = gone * past;

  let tcl = exp(-min(tauCam, 80.0));
  let fStep = tcl * (1.0 - exp(-min(dd, 80.0)));
  let groundNmgy = select(vec3f(0.0), volumeLightGrids[bound.lightGrid].groundNmgy, bound.lightGrid != VOL_NO_GRID);
  var minSunDepth = 1e6;
  var maxSunCos = 0.0;
  var behindMin = 0.0;
  var accum = vec3f(0.0);
  var groundAlbedoEst = vec3f(0.0);

  let lamps = min(bound.lampCount, 4u);
  for (var li = 0u; li < lamps; li++) {
    let lamp = volumeLamps[bound.lampFirst + li];
    if (lamp.kind == 1u) {
      let delta = lamp.direction - pointM;
      let dist2 = dot(delta, delta);
      let dist = sqrt(max(dist2, 1e-6));
      let lampDir = delta / dist;
      let toLamp = volumeLampDepth(
        bound, boundIndex, pointM, lampDir, li, footM, jitter, tauCam, medium.roughness, cell,
      );
      let depths = toLamp.depths;
      res.mediumReads += toLamp.steps; res.shadowSteps += toLamp.steps; res.lightReads += toLamp.lightReads;
      let g = point_irradiance(vec3f(fStep), sqrt(dist2 + max(lamp.angularRadiusRad * lamp.angularRadiusRad, 1.0))).x
        * (0.30 * exp(-0.16 * depths.x) + 0.95 / (1.0 + 0.11 * depths.x));
      accum += lamp.fluxNmgy * albedo * g;
      continue;
    }
    let lampDir = lamp.direction;
    let ms = dot(bound.up, lampDir);
    if (ms <= -0.13) { continue; }
    let cs = dot(rayDir, lampDir);
    let toLamp = volumeLampDepth(
      bound, boundIndex, pointM, lampDir, li, footM, jitter, tauCam, medium.roughness, cell,
    );
    let depths = toLamp.depths;
    res.mediumReads += toLamp.steps; res.shadowSteps += toLamp.steps; res.lightReads += toLamp.lightReads;
    let ts = depths.x;
    let tb = depths.y;
    if (ts < minSunDepth) {
      minSunDepth = ts;
      behindMin = tb;
      maxSunCos = max(ms, 0.0);
    }
    let flat = max(dot(shadeDir, lampDir), 0.06 + 0.25 * max(ms, 0.0));
    let heap = medium.roughness;
    let m0 = mix(flat, max(flat, 0.30 + 0.65 * exp(-min(ts * q2, 40.0))), heap);

    let ph0 = CLOUD_FIT_W0 * volumePhase(cs, medium.phaseG, medium.phaseBackG, medium.phaseBackWeight);
    let ph1 = CLOUD_FIT_W1 * phase_hg(cs, CLOUD_FIT_G1);
    let ph2 = CLOUD_FIT_W2 * phase_hg(cs, CLOUD_FIT_G2);
    let sharp = w.x * ph0 * exp(-min(q0 * ts, 80.0))
      + w.y * ph1 * exp(-min(q1 * ts, 80.0))
      + w.z * q2 * ph2 * exp(-min(q2 * ts, 80.0));
    let td = ts * m0 * q2;
    let tt = (ts + tb) * m0 * q2;
    let soft = w.z * q2 * CLOUD_FIT_DIFF / (1.0 + 0.15 * heap * ts * q2)
      * (3.0 / (4.0 * VOL_PI)) * cloudEddington(td, tt, m0);
    let lampAlbedo = clamp(groundNmgy / max(lamp.fluxNmgy * max(ms, 0.1), vec3f(1e-6)), vec3f(0.0), vec3f(0.95));
    groundAlbedoEst = max(groundAlbedoEst, lampAlbedo);
    let loss = cloudSimilarityLoss(albedo, td);
    let viewCos = dot(bound.up, rayDir);
    let bounce = fStep * cloudGroundBounce3(td, tt, max(ms, 0.0), lampAlbedo, viewCos) * loss;
    accum += lamp.fluxNmgy * (cell.terrainLit * medium.sunVisible) * (albedo * albedo * sharp + loss * soft + bounce);
  }

  let mSky = max(maxSunCos, 0.15);
  let viewCos = dot(bound.up, rayDir);
  let ambFactor = select(
    vec3f(cell.skyAbove),
    cloudSkyDiffuse3(minSunDepth * mSky * q2, (minSunDepth + behindMin) * mSky * q2, groundAlbedoEst, viewCos)
      * (2.0 / (vec3f(1.0) + groundAlbedoEst)),
    minSunDepth < 1e5,
  );
  let ambLoss = cloudSimilarityLoss(albedo, select(0.0, minSunDepth * mSky * q2, minSunDepth < 1e5));
  let skyContrib = shBounced * ambLoss * (fStep * ambFactor);
  res.radianceStep += accum + skyContrib;
  return res;
}
