// #import ../../shaders/phase.wgsl
// #import ./types.wgsl
// #import ./air.wgsl

// source: planet-atmospheres/clouds.py fitted multi-order delta-Eddington constants.
const VOL_FIT_Q0: f32 = 0.262;
const VOL_FIT_Q2: f32 = 0.159;
const VOL_FIT_G2: f32 = 0.481;
const VOL_FIT_W2: f32 = 0.996;
const VOL_FIT_W0: f32 = 0.674;
const VOL_FIT_W1: f32 = 0.064;
const VOL_FIT_G1: f32 = 0.970;
const VOL_FIT_DIFF: f32 = 1.177;

fn volumePhase(cosine: f32, phaseG: f32, phaseBackG: f32, phaseBackWeight: f32) -> f32 {
  let forward = phase_hg(cosine, phaseG);
  if (phaseBackWeight <= 0.0) { return forward; }
  return mix(forward, phase_hg(cosine, phaseBackG), phaseBackWeight);
}

// source: planet-clouds render.rs, Eddington two-stream conservative slab diffusion.
fn volumeEddington(depth: f32, totalDepth: f32, cosine: f32) -> f32 {
  let m = max(cosine, 0.04);
  let e = exp(-min(totalDepth / m, 80.0));
  let b = -m * (m * (1.0 - e) + (2.0 / 3.0) * (1.0 + e)) / (totalDepth + 4.0 / 3.0);
  let a = m * m + (2.0 / 3.0) * (b + m);
  return max(a + b * depth - m * m * exp(-min(depth / m, 80.0)), 0.0);
}

// source: planet-clouds integrate.wgsl, similarity-scaled absorption factor across multiple scattering.
fn volumeSimilarityLoss(albedo: vec3f, scaledDepth: f32) -> vec3f {
  let k = sqrt(max(vec3f(0.0), 3.0 * (vec3f(1.0) - albedo) * (vec3f(1.0) - albedo * 0.8)));
  let s = sqrt(max(vec3f(0.0), (vec3f(1.0) - albedo) / max(vec3f(1.0) - 0.8 * albedo, vec3f(1e-5))));
  let atten = exp(-min(k * min(scaledDepth * 6.0, 40.0) + 2.6 * s, vec3f(80.0)));
  return select(atten, vec3f(1.0), albedo >= vec3f(0.99995));
}

fn volumeSimilarityLoss4(albedo: vec4f, scaledDepth: f32) -> vec4f {
  let k = sqrt(max(vec4f(0.0), 3.0 * (vec4f(1.0) - albedo) * (vec4f(1.0) - albedo * 0.8)));
  let s = sqrt(max(vec4f(0.0), (vec4f(1.0) - albedo) / max(vec4f(1.0) - 0.8 * albedo, vec4f(1e-5))));
  let atten = exp(-min(k * min(scaledDepth * 6.0, 40.0) + 2.6 * s, vec4f(80.0)));
  return select(atten, vec4f(1.0), albedo >= vec4f(0.99995));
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

struct LightStepResult4 {
  radianceStep4: vec4f,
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

/// Optical depth to a lamp and behind the point, with the shadow steps and light reads it took.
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
  if (!selfShadow || (roughness < 0.15 && bound.lightGrid != VOL_NO_GRID)) {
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
  let ns = select(4u, 2u, tauCam > 1.2);
  var localTau = 0.0;
  var walked = 0.0;
  // source: planet-clouds render.rs four geometric near steps before the coarse shadow grid read.
  for (var s = 0u; s < ns; s++) {
    var frac = 0.5;
    if (ns == 4u) {
      if (s == 0u) { frac = 0.06; }
      else if (s == 1u) { frac = 0.15; }
      else if (s == 2u) { frac = 0.31; }
      else { frac = 0.48; }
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

fn volumeLightStep4(
  ah: AirHeader,
  bound: VolumeBound,
  boundIndex: u32,
  medium: VolumeMedium,
  pointM: vec3f,
  localUp: vec3f,
  zM: f32,
  rayDir: vec3f,
  footM: f32,
  jitter: f32,
  dt: f32,
  tauCam: f32,
  gone: vec3f,
) -> LightStepResult4 {
  var res: LightStepResult4;
  res.radianceStep4 = vec4f(0.0);
  res.goneNext = gone;
  res.mediumReads = 0u;
  res.lightReads = 0u;
  res.shadowSteps = 0u;

  let ext = medium.extinctionPerM;
  let sca = medium.scatteringPerM;
  let extMean = (ext.x + ext.y + ext.z) / 3.0;
  let scaMean = (sca.x + sca.y + sca.z) / 3.0;
  if (extMean <= 1e-12 || scaMean <= 1e-12) { return res; }

  let dd = extMean * dt;
  let wi = clamp(medium.iceShare, 0.0, 1.0);
  let wr = clamp(medium.rainShare, 0.0, 1.0 - wi);
  let wd = max(1.0 - wi - wr, 0.0);

  let omDrop = airPhaseOmega(ah, 0u);
  let omIce = airPhaseOmega(ah, 1u);
  let omRain = airPhaseOmega(ah, 2u);
  let medRatio = clamp(scaMean / max(extMean, 1e-12), 0.0, 1.0);
  let albedo4 = clamp((wd * omDrop + wi * omIce + wr * omRain) * medRatio, vec4f(0.0), vec4f(1.0));

  let q0 = VOL_FIT_Q0;
  let q2 = VOL_FIT_Q2;
  let q1 = sqrt(q0 * q2);
  let qv = vec3f(q0, q1, q2);
  let past = exp(-min(qv * dd, vec3f(80.0)));
  let w = gone * (vec3f(1.0) - past) / qv;
  res.goneNext = gone * past;

  let tcl = exp(-min(tauCam, 80.0));
  let fStep = tcl * (1.0 - exp(-min(dd, 80.0)));
  let cell = volumeReadLight(bound.lightGrid, pointM);
  res.lightReads += cell.reads;

  let hasNorm = dot(medium.surfaceNormal, medium.surfaceNormal) > 0.01;
  let rawNorm = select(localUp, normalize(medium.surfaceNormal), hasNorm);
  let topSlope = normalize(mix(localUp, rawNorm, select(0.0, 0.35, dot(rawNorm, localUp) > 0.5)));

  var minSunDepth = 1e6;
  var maxSunCos = 0.0;
  var behindMin = 0.0;
  var accum4 = vec4f(0.0);
  var skyJ4 = ah.night;
  let q2i = q2 * mix(1.0, 1.35, wi);

  let lamps = min(bound.lampCount, min(ah.lampCount, 4u));
  for (var li = 0u; li < lamps; li++) {
    let lamp = volumeLamps[bound.lampFirst + li];
    if (lamp.kind == 1u) { continue; }
    let lampDir = lamp.direction;
    let sunE = airLampFlux4(ah, li);
    let ms = dot(localUp, lampDir);
    if (ms > -0.42) {
      skyJ4 += airSkyJ(ah, zM, ms) * sunE;
    }
    if (ms <= -0.13) { continue; }
    let sun4 = airLit(ah, zM, ms) * sunE;
    if (max(max(sun4.x, sun4.y), max(sun4.z, sun4.w)) <= 0.0) { continue; }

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

    let flat = max(dot(topSlope, lampDir), 0.06 + 0.25 * max(ms, 0.0));
    let heap = medium.roughness;
    let m0 = mix(flat, max(flat, 0.30 + 0.65 * exp(-min(ts * q2, 40.0))), heap);

    var phReal4 = wd * airPhase(ah, 2u, cs);
    if (wi > 1e-4) {
      let iceP = airPhase(ah, 3u, cs) + select(vec4f(0.0), airPlates(rayDir, lampDir, localUp) * exp(-min(ts, 40.0)), ts < 12.0);
      phReal4 += wi * iceP;
    }
    if (wr > 1e-4) {
      phReal4 += wr * airPhase(ah, 4u, cs);
    }
    let s0 = phReal4 * (VOL_FIT_W0 * INV_FOUR_PI);
    let s1 = VOL_FIT_W1 * phase_hg(cs, VOL_FIT_G1);
    let s2 = VOL_FIT_W2 * phase_hg(cs, VOL_FIT_G2);
    let sharp4 = s0 * (w.x * exp(-min(q0 * ts, 80.0)))
      + vec4f(w.y * s1 * exp(-min(q1 * ts, 80.0)) + w.z * q2 * s2 * exp(-min(q2 * ts, 80.0)));
    let soft = w.z * q2 * VOL_FIT_DIFF / (1.0 + 0.15 * heap * ts * q2)
      * (3.0 / (4.0 * VOL_PI)) * volumeEddington(ts * m0 * q2i, (ts + tb) * m0 * q2i, m0);
    let bounce = fStep * 0.05 * max(ms, 0.0) / (2.0 * VOL_PI) / (1.0 + 0.10 * tb * max(ms, 0.0));
    let loss4 = volumeSimilarityLoss4(albedo4, ts * m0 * q2);
    let groundVis = cell.terrainLit * medium.sunVisible;
    accum4 += sun4 * groundVis * (sharp4 * albedo4 * albedo4 + loss4 * soft + vec4f(bounce));
  }

  let amb = select(
    cell.skyAbove,
    0.58 / (1.0 + 0.13 * minSunDepth * max(maxSunCos, 0.15)) + 0.07 + 0.35 * exp(-min((minSunDepth + behindMin) * q2 * 1.5, 40.0)),
    minSunDepth < 1e5,
  );
  let skyVis = mix(0.55, 1.0, cell.skyAbove);
  let ambLoss4 = volumeSimilarityLoss4(albedo4, select(0.0, minSunDepth * max(maxSunCos, 0.15) * q2, minSunDepth < 1e5));
  res.radianceStep4 = accum4 + skyJ4 * ambLoss4 * (fStep * amb * skyVis);
  return res;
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

  let hasNormal = dot(medium.surfaceNormal, medium.surfaceNormal) > 0.01;
  let rawNorm = select(bound.up, normalize(medium.surfaceNormal), hasNormal);
  let shadeDir = normalize(mix(bound.up, rawNorm, select(0.0, 0.35, dot(rawNorm, bound.up) > 0.5)));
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
        flux = flux / (4.0 * VOL_PI * (dist2 + max(lamp.angularRadiusRad * lamp.angularRadiusRad, 1.0)));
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

  let q0 = VOL_FIT_Q0;
  let q2 = VOL_FIT_Q2;
  let q1 = sqrt(q0 * q2);
  let qv = vec3f(q0, q1, q2);
  let past = exp(-min(qv * dd, vec3f(80.0)));
  let w = gone * (vec3f(1.0) - past) / qv;
  res.goneNext = gone * past;

  let tcl = exp(-min(tauCam, 80.0));
  let fStep = tcl * (1.0 - exp(-min(dd, 80.0)));
  var minSunDepth = 1e6;
  var maxSunCos = 0.0;
  var behindMin = 0.0;
  var accum = vec3f(0.0);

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
      let g = fStep / (4.0 * VOL_PI * (dist2 + max(lamp.angularRadiusRad * lamp.angularRadiusRad, 1.0)))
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

    let ph0 = VOL_FIT_W0 * volumePhase(cs, medium.phaseG, medium.phaseBackG, medium.phaseBackWeight);
    let ph1 = VOL_FIT_W1 * phase_hg(cs, VOL_FIT_G1);
    let ph2 = VOL_FIT_W2 * phase_hg(cs, VOL_FIT_G2);
    let sharp = w.x * ph0 * exp(-min(q0 * ts, 80.0))
      + w.y * ph1 * exp(-min(q1 * ts, 80.0))
      + w.z * q2 * ph2 * exp(-min(q2 * ts, 80.0));
    let soft = w.z * q2 * VOL_FIT_DIFF / (1.0 + 0.15 * heap * ts * q2)
      * (3.0 / (4.0 * VOL_PI)) * volumeEddington(ts * m0 * q2, (ts + tb) * m0 * q2, m0);
    let bounce = fStep * 0.05 * max(ms, 0.0) / (2.0 * VOL_PI) / (1.0 + 0.10 * tb * max(ms, 0.0));
    let loss = volumeSimilarityLoss(albedo, ts * m0 * q2);
    accum += lamp.fluxNmgy * (cell.terrainLit * medium.sunVisible) * (albedo * albedo * sharp + loss * soft + vec3f(bounce));
  }

  let ambFactor = select(
    cell.skyAbove,
    0.58 / (1.0 + 0.13 * minSunDepth * max(maxSunCos, 0.15)) + 0.07 + 0.35 * exp(-min((minSunDepth + behindMin) * q2 * 1.5, 40.0)),
    minSunDepth < 1e5,
  );
  let ambLoss = volumeSimilarityLoss(albedo, select(0.0, minSunDepth * max(maxSunCos, 0.15) * q2, minSunDepth < 1e5));
  let skyContrib = shBounced * ambLoss * (fStep * ambFactor);
  res.radianceStep += accum + skyContrib;
  return res;
}
