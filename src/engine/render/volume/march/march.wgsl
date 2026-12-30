// #import ../../debug-picture/pass.wgsl
// #import ../../shaders/srgb.wgsl
// #import ../../shaders/phase.wgsl
// #import ../../../../core/random/lattice.wgsl
// #import ./types.wgsl
// #import ./air.wgsl
// #import ./light.wgsl

struct VolumeVertex {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) tile: u32,
}

@vertex fn volumeVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) tile: u32) -> VolumeVertex {
  let rect = volumeTiles[tile].rect;
  let xy = mix(rect.xy, rect.zw, corner(i));
  return VolumeVertex(vec4f(xy * pixels() + vec2f(-1.0, 1.0), 0.0, 1.0), tile);
}

fn volumeBoxSpan(leastM: vec3f, sizeM: vec3f, ray: vec3f) -> vec2f {
  var startM = 0.0;
  var endM = length(leastM) + length(sizeM) + 1.0;
  for (var i = 0u; i < 3u; i++) {
    let lo = leastM[i];
    let hi = lo + sizeM[i];
    if (abs(ray[i]) < 1e-12) {
      if (lo > 0.0 || hi <= 0.0) { return vec2f(1.0, 0.0); }
    } else {
      let a = lo / ray[i];
      let b = hi / ray[i];
      startM = max(startM, min(a, b));
      endM = min(endM, max(a, b));
    }
  }
  return vec2f(startM, endM);
}

// source: rationalised quadratic root for sphere intersection from a point above a large sphere.
fn volumeSphereHit(eyeM: vec3f, ray: vec3f, radiusM: f32) -> f32 {
  let eyeRadiusM = length(eyeM);
  let projM = dot(eyeM, ray);
  let heightM = eyeRadiusM - radiusM;
  if (heightM <= 0.0) { return 0.0; }
  if (projM >= 0.0) { return 1e30; }
  let delta = heightM * (2.0 * radiusM + heightM);
  let disc = projM * projM - delta;
  if (disc <= 0.0) { return 1e30; }
  let root = sqrt(disc);
  return delta / (-projM + root);
}

fn volumeAtmoSpan(eyeM: vec3f, ray: vec3f, radiusM: f32, topM: f32) -> vec2f {
  let outerR = radiusM + topM;
  let eyeR = length(eyeM);
  let proj = dot(eyeM, ray);
  let hOut = eyeR - outerR;
  let cOut = hOut * (2.0 * outerR + hOut);
  let disc = proj * proj - cOut;
  if (disc <= 0.0) { return vec2f(1.0, 0.0); }
  let root = sqrt(disc);
  if (hOut <= 0.0) {
    let tExit = select(-proj + root, -cOut / max(proj + root, 1e-6), proj > 0.0);
    return vec2f(0.0, max(tExit, 0.0));
  }
  if (proj >= 0.0) { return vec2f(1.0, 0.0); }
  let tEnter = cOut / max(-proj + root, 1e-6);
  let tExit = -proj + root;
  return vec2f(max(tEnter, 0.0), max(tExit, 0.0));
}

fn volumeRayJitter(xy: vec2f, seed: u32) -> f32 {
  let q = vec2u(u32(max(xy.x, 0.0)), u32(max(xy.y, 0.0)));
  return f32(lattice_weather(q.x, q.y, 0u, seed) & 0xffffu) / 65536.0;
}

fn marchVolumeCoupled(boundIndex: u32, ray: vec3f, pixelRad: f32, jitter: f32, limitM: f32) -> VolumeSpectralRay {
  var result = VolumeSpectralRay(vec4f(0.0), vec4f(1.0), vec3f(0.0), vec3f(1.0), 0.0, 0u, 0u, 0u, 0u);
  let bound = volumeBounds[boundIndex];
  let ah = airHeader(bound.airOffset);
  let rM = ah.rM;
  let atmo = volumeAtmoSpan(bound.eyeM, ray, rM, ah.topM);
  if (atmo.y <= atmo.x) {
    result.light4 = ah.night;
    if ((bound.flags & VOL_FLAG_SUN_DISC) != 0u) {
      result.light4 += airSunDisc(ah, bound, ray, vec4f(1.0), 1.0);
    }
    result.light = airToRgb(ah, result.light4);
    return result;
  }

  let tGround = select(1e30, volumeSphereHit(bound.eyeM, ray, rM), (bound.flags & VOL_FLAG_SPHERE_GROUND) != 0u);
  let tEnd = min(atmo.y, min(limitM, tGround));
  let hitSeaSphere = (bound.flags & VOL_FLAG_SEA_SURFACE) != 0u && tGround <= atmo.y && tGround <= limitM && tGround < 1e29;

  let hasMedium = bound.maxExtinctionPerM > 0.0 || bound.maxEmissionPerM > 0.0;
  let box = select(vec2f(1e30, 0.0), volumeBoxSpan(bound.leastM, bound.sizeM, ray), hasMedium);
  let boxValid = hasMedium && box.y > box.x;

  let stepCap = min(max(bound.maxSteps, 1u), VOL_MAX_STEPS);
  let minStep = max(bound.minStepM, 1e-4);

  var t = atmo.x;
  var hz = jitter;
  var ta4 = vec4f(1.0);
  var tauCam = 0.0;
  var gone = vec3f(1.0);
  var refine = 0i;
  var inCloud = false;
  var capStepM = 1e30;
  var found = false;

  var airSrc4 = vec4f(0.0);
  var airExt4 = vec4f(0.0);
  var nextAirT = -1.0;
  var lastAirT = -1e9;

  for (var n = 0u; n < stepCap && t < tEnd - 1e-4; n++) {
    let p = bound.eyeM + ray * t;
    let localUp = normalize(p);
    let zM = max(airAltM(p, bound.up, rM), 0.0);
    let upCos = dot(localUp, ray);
    let nodeNow = airNode(ah, zM);
    let da = min(
      0.24 * nodeNow.scaleM / max(abs(upCos), 0.025),
      0.18 * sqrt(2.0 * rM * nodeNow.scaleM),
    );

    let inBox = boxValid && t >= box.x - 1e-3 && t < box.y - 1e-3 && gone.z > 0.008;
    var dt = min(da, tEnd - t);

    if (!inBox) {
      if (boxValid && t < box.x) {
        dt = min(dt, box.x - t);
      }
      if (t >= nextAirT || t - lastAirT > da) {
        let midP = bound.eyeM + ray * (t + 0.5 * dt);
        let midUp = normalize(midP);
        let midZ = max(airAltM(midP, bound.up, rM), 0.0);
        let midNode = airNode(ah, midZ);
        var shade = 1.0;
        if (bound.lightGrid != VOL_NO_GRID && midZ < 24000.0) {
          let cell = volumeReadLight(bound.lightGrid, midP);
          result.lightReads += cell.reads;
          let ts = cell.tau01.x;
          shade = (0.25 / (1.0 + 0.10 * ts) + 0.75 * exp(-min(0.5 * ts, 40.0))) * cell.terrainLit;
        }
        airSrc4 = airScatterSource(ah, bound, midZ, midNode, midUp, ray, shade);
        airExt4 = midNode.ext;
        lastAirT = t;
        nextAirT = t + 0.7 * da;
      }
      let tcl = exp(-min(tauCam, 80.0));
      let w = airExt4 * dt;
      result.light4 += ta4 * tcl * airSrc4 * (airMeanT4(w) * dt);
      ta4 *= exp(-min(w, vec4f(80.0)));
      result.steps += 1u;
      t += dt;
      hz = fract(hz + 0.618034);
      continue;
    }

    let footM = max(t * pixelRad, minStep * 0.25);
    let grow = 1.0 + 0.36 * min(tauCam, 10.0);
    let searchStep = max(minStep * 2.2, 2.0 * footM) * grow;
    let fineStep = max(minStep * 0.50, 0.68 * footM) * grow;
    dt = min(dt, select(searchStep, fineStep, refine > 0));
    dt = min(dt, capStepM);
    dt = min(dt, min(box.y, tEnd) - t);

    let sampleT = t + dt * hz;
    let pointM = bound.eyeM + ray * sampleT;
    var medium = volumeMedium(pointM, footM, boundIndex);
    result.steps += 1u;
    result.mediumReads += 1u;

    capStepM = select(1e30, max(-medium.stepHintM, minStep * 0.30), medium.stepHintM < 0.0);
    if (medium.stepHintM < 0.0 && dt > capStepM * 1.45) {
      hz = fract(hz + 0.618034);
      continue;
    }

    let extMean = (medium.extinctionPerM.x + medium.extinctionPerM.y + medium.extinctionPerM.z) / 3.0;
    if (extMean <= 1e-8) {
      var leap = select(dt, max(dt, medium.stepHintM * 0.85), medium.stepHintM > dt);
      leap = min(leap, min(da, min(box.y, tEnd) - t));
      if (t >= nextAirT || t - lastAirT > da) {
        let midP = bound.eyeM + ray * (t + 0.5 * leap);
        let midUp = normalize(midP);
        let midZ = max(airAltM(midP, bound.up, rM), 0.0);
        let midNode = airNode(ah, midZ);
        var shade = 1.0;
        if (bound.lightGrid != VOL_NO_GRID && midZ < 24000.0) {
          let cell = volumeReadLight(bound.lightGrid, midP);
          result.lightReads += cell.reads;
          let ts = cell.tau01.x;
          shade = (0.25 / (1.0 + 0.10 * ts) + 0.75 * exp(-min(0.5 * ts, 40.0))) * cell.terrainLit;
        }
        airSrc4 = airScatterSource(ah, bound, midZ, midNode, midUp, ray, shade);
        airExt4 = midNode.ext;
        lastAirT = t;
        nextAirT = t + 0.7 * da;
      }
      let tcl = exp(-min(tauCam, 80.0));
      let w = airExt4 * leap;
      result.light4 += ta4 * tcl * airSrc4 * (airMeanT4(w) * leap);
      ta4 *= exp(-min(w, vec4f(80.0)));
      t += leap;
      inCloud = false;
      refine = max(refine - 1, 0);
      hz = fract(hz + 0.618034);
      continue;
    }

    // source: half-step bisection walk-back to the exact cloud boundary when entering from clear air.
    if (!inCloud && dt > fineStep * 1.15 && extMean * dt > 0.06) {
      var loT = t;
      var hiT = sampleT;
      for (var b = 0u; b < 4u; b++) {
        let midT = 0.5 * (loT + hiT);
        let midM = volumeMedium(bound.eyeM + ray * midT, footM, boundIndex);
        result.mediumReads += 1u;
        let midK = (midM.extinctionPerM.x + midM.extinctionPerM.y + midM.extinctionPerM.z) / 3.0;
        if (midK > 1e-6) {
          hiT = midT;
        } else {
          loT = midT;
        }
      }
      let clearDt = max(loT - t, 0.0);
      if (clearDt > 1e-4) {
        let midP = bound.eyeM + ray * (t + 0.5 * clearDt);
        let midUp = normalize(midP);
        let midZ = max(airAltM(midP, bound.up, rM), 0.0);
        let midNode = airNode(ah, midZ);
        let s4 = airScatterSource(ah, bound, midZ, midNode, midUp, ray, 1.0);
        let w = midNode.ext * clearDt;
        result.light4 += ta4 * exp(-min(tauCam, 80.0)) * s4 * (airMeanT4(w) * clearDt);
        ta4 *= exp(-min(w, vec4f(80.0)));
        t = loT;
      }
      refine = 10;
      hz = fract(hz + 0.618034);
      continue;
    }

    let maxStepTau = 0.42 + 0.50 * tauCam;
    if (extMean * dt > maxStepTau && dt > minStep * 0.30) {
      dt = max(maxStepTau / extMean, minStep * 0.30);
      let refinedPointM = bound.eyeM + ray * (t + dt * hz);
      medium = volumeMedium(refinedPointM, footM, boundIndex);
      result.mediumReads += 1u;
    }

    if (t >= nextAirT || t - lastAirT > da) {
      let midP = bound.eyeM + ray * (t + 0.5 * dt);
      let midUp = normalize(midP);
      let midZ = max(airAltM(midP, bound.up, rM), 0.0);
      let midNode = airNode(ah, midZ);
      airSrc4 = airScatterSource(ah, bound, midZ, midNode, midUp, ray, 1.0);
      airExt4 = midNode.ext;
      lastAirT = t;
      nextAirT = t + 0.7 * da;
    }

    let stepExtMean = (medium.extinctionPerM.x + medium.extinctionPerM.y + medium.extinctionPerM.z) / 3.0;
    let tcl = exp(-min(tauCam, 80.0));
    let wAir = airExt4 * dt;
    result.light4 += ta4 * tcl * airSrc4 * (airMeanT4(wAir + vec4f(stepExtMean * dt)) * dt);

    if (stepExtMean > 1e-8) {
      if (!found) {
        result.firstM = t;
        found = true;
      }
      let samplePt = bound.eyeM + ray * (t + dt * hz);
      let sUp = normalize(samplePt);
      let sZ = max(airAltM(samplePt, bound.up, rM), 0.0);
      let lit = volumeLightStep4(
        ah, bound, boundIndex, medium, samplePt, sUp, sZ, ray,
        footM, hz, dt, tauCam, gone,
      );
      result.light4 += ta4 * lit.radianceStep4;
      gone = lit.goneNext;
      result.mediumReads += lit.mediumReads;
      result.lightReads += lit.lightReads;
      result.shadowSteps += lit.shadowSteps;
      tauCam += stepExtMean * dt;
      inCloud = true;
      refine = select(max(refine - 1, 0), 10, stepExtMean * dt > 0.03);
    } else {
      inCloud = false;
      refine = max(refine - 1, 0);
    }

    ta4 *= exp(-min(wAir, vec4f(80.0)));
    t += dt;
    hz = fract(hz + 0.618034);

    if (gone.z < 0.008) {
      break;
    }
  }

  let cloudTrans = exp(-min(tauCam, 80.0));
  result.trans4 = ta4 * cloudTrans;
  if (hitSeaSphere && cloudTrans > 1e-4) {
    let hitP = bound.eyeM + ray * tGround;
    var seaShadow = 0.0;
    if (bound.lightGrid != VOL_NO_GRID) {
      let cell = volumeReadLight(bound.lightGrid, hitP + normalize(hitP) * 10.0);
      result.lightReads += cell.reads;
      seaShadow = cell.tau01.x;
    }
    result.light4 += result.trans4 * airSeaRadiance(ah, bound, hitP, ray, seaShadow);
    result.trans4 = vec4f(0.0);
  } else if (!hitSeaSphere && limitM >= 1e28) {
    result.light4 += result.trans4 * ah.night;
    if ((bound.flags & VOL_FLAG_SUN_DISC) != 0u) {
      result.light4 += airSunDisc(ah, bound, ray, ta4, cloudTrans);
    }
  }

  result.light = airToRgb(ah, result.light4);
  result.transmission = airTransToRgb(ah, result.trans4);
  return result;
}

fn marchVolumeSpectral(boundIndex: u32, ray: vec3f, pixelRad: f32, jitter: f32, limitM: f32) -> VolumeSpectralRay {
  let bound = volumeBounds[boundIndex];
  if (bound.airOffset != VOL_NO_AIR) {
    return marchVolumeCoupled(boundIndex, ray, pixelRad, jitter, limitM);
  }
  let res = marchVolumeUnpaired(boundIndex, ray, pixelRad, jitter, limitM);
  return VolumeSpectralRay(
    vec4f(res.light, 0.0), vec4f(res.transmission, 1.0),
    res.light, res.transmission, res.firstM, res.steps, res.mediumReads, res.lightReads, res.shadowSteps,
  );
}

fn marchVolumeUnpaired(boundIndex: u32, ray: vec3f, pixelRad: f32, jitter: f32, limitM: f32) -> VolumeRay {
  var result = VolumeRay(vec3f(0.0), vec3f(1.0), 0.0, 0u, 0u, 0u, 0u);
  let bound = volumeBounds[boundIndex];
  if (bound.maxExtinctionPerM <= 0.0 && bound.maxEmissionPerM <= 0.0) { return result; }
  let span = volumeBoxSpan(bound.leastM, bound.sizeM, ray);
  var t0 = span.x;
  var t1 = min(span.y, limitM);
  if ((bound.flags & VOL_FLAG_SPHERE_GROUND) != 0u && bound.surfaceM > 0.0) {
    t1 = min(t1, volumeSphereHit(bound.eyeM, ray, bound.surfaceM));
  }
  if (t1 <= t0) { return result; }

  let stepCap = min(max(bound.maxSteps, 1u), VOL_MAX_STEPS);
  let minStep = max(bound.minStepM, 1e-4);
  let multi = (bound.flags & VOL_FLAG_MULTI_SCATTER) != 0u;

  var t = t0;
  var hz = jitter;
  var tauCam = 0.0;
  var gone = vec3f(1.0);
  var refine = 0i;
  var inCloud = false;
  var capStepM = 1e30;
  var found = false;

  for (var n = 0u; n < stepCap && t < t1 - 1e-5; n++) {
    let footM = max(t * pixelRad, minStep * 0.25);
    let grow = 1.0 + 0.36 * min(tauCam, 10.0);
    let searchStep = max(minStep * 2.4, 2.2 * footM) * grow;
    let fineStep = max(minStep * 0.55, 0.72 * footM) * grow;
    var dt = select(searchStep, fineStep, refine > 0);
    dt = min(dt, capStepM);
    dt = min(dt, t1 - t);

    let sampleT = t + dt * hz;
    let pointM = bound.eyeM + ray * sampleT;
    var medium = volumeMedium(pointM, footM, boundIndex);
    result.steps += 1u;
    result.mediumReads += 1u;

    capStepM = select(1e30, max(-medium.stepHintM, minStep * 0.35), medium.stepHintM < 0.0);
    if (medium.stepHintM < 0.0 && dt > capStepM * 1.45) {
      hz = fract(hz + 0.618034);
      continue;
    }
    let extMean = (medium.extinctionPerM.x + medium.extinctionPerM.y + medium.extinctionPerM.z) / 3.0;
    let emSum = medium.emissionPerM.x + medium.emissionPerM.y + medium.emissionPerM.z;

    if (extMean <= 1e-8 && emSum <= 1e-12) {
      let leap = select(dt, max(dt, medium.stepHintM * 0.85), medium.stepHintM > dt);
      t += min(leap, t1 - t);
      inCloud = false;
      refine = max(refine - 1, 0);
      hz = fract(hz + 0.618034);
      continue;
    }

    if (!inCloud && dt > fineStep * 1.25 && (extMean * dt > 0.06 || emSum * dt > 0.04)) {
      var loT = t;
      var hiT = sampleT;
      for (var b = 0u; b < 4u; b++) {
        let midT = 0.5 * (loT + hiT);
        let midM = volumeMedium(bound.eyeM + ray * midT, footM, boundIndex);
        result.mediumReads += 1u;
        let midK = (midM.extinctionPerM.x + midM.extinctionPerM.y + midM.extinctionPerM.z) / 3.0;
        let midE = midM.emissionPerM.x + midM.emissionPerM.y + midM.emissionPerM.z;
        if (midK > 1e-6 || midE > 1e-10) {
          hiT = midT;
        } else {
          loT = midT;
        }
      }
      t = loT;
      refine = 10;
      hz = fract(hz + 0.618034);
      continue;
    }

    let maxStepTau = 0.48 + 0.55 * tauCam;
    if (extMean * dt > maxStepTau && dt > minStep * 0.35) {
      dt = max(maxStepTau / extMean, minStep * 0.35);
      let refinedPointM = bound.eyeM + ray * (t + dt * hz);
      medium = volumeMedium(refinedPointM, footM, boundIndex);
      result.mediumReads += 1u;
    }

    let stepExtMean = (medium.extinctionPerM.x + medium.extinctionPerM.y + medium.extinctionPerM.z) / 3.0;
    let stepEmSum = medium.emissionPerM.x + medium.emissionPerM.y + medium.emissionPerM.z;
    if (stepExtMean <= 1e-8 && medium.stepHintM > dt && stepEmSum * medium.stepHintM < 0.05) {
      dt = min(medium.stepHintM, t1 - t);
    }
    if (stepExtMean > 1e-8 || stepEmSum > 1e-12) {
      if (!found) {
        result.firstM = t;
        found = true;
      }
      let lit = volumeLightStep(
        bound, boundIndex, medium, bound.eyeM + ray * (t + dt * hz), ray,
        footM, hz, dt, tauCam, result.transmission, gone,
      );
      result.light += lit.radianceStep;
      gone = lit.goneNext;
      result.mediumReads += lit.mediumReads;
      result.lightReads += lit.lightReads;
      result.shadowSteps += lit.shadowSteps;
      result.transmission *= exp(-min(medium.extinctionPerM * dt, vec3f(80.0)));
      tauCam += stepExtMean * dt;
      inCloud = true;
      if (stepExtMean * dt > 0.04 || stepEmSum * dt > 0.025) {
        refine = 8;
      } else {
        refine = max(refine - 1, 0);
      }
    } else {
      inCloud = false;
      refine = max(refine - 1, 0);
    }

    t += dt;
    hz = fract(hz + 0.618034);

    let maxT = max(result.transmission.x, max(result.transmission.y, result.transmission.z));
    if (maxT < 0.005 || (multi && gone.z < 0.012)) {
      break;
    }
  }
  return result;
}

fn marchVolume(boundIndex: u32, ray: vec3f, pixelRad: f32, jitter: f32, limitM: f32) -> VolumeRay {
  let bound = volumeBounds[boundIndex];
  if (bound.airOffset != VOL_NO_AIR) {
    let sp = marchVolumeCoupled(boundIndex, ray, pixelRad, jitter, limitM);
    return VolumeRay(sp.light, sp.transmission, sp.firstM, sp.steps, sp.mediumReads, sp.lightReads, sp.shadowSteps);
  }
  return marchVolumeUnpaired(boundIndex, ray, pixelRad, jitter, limitM);
}

struct VolumePixel {
  @location(0) colour: vec4f,
  @builtin(frag_depth) depth: f32,
}

@fragment fn volumePixel(vertex: VolumeVertex) -> VolumePixel {
  let tile = volumeTiles[vertex.tile];
  let view = views[tile.frame];
  let xy = vertex.position.xy - vec2f(1.0 / view.pixelX, -1.0 / view.pixelY);
  let ray = normalize(view.right * xy.x + view.down * xy.y - view.back * view.focalPx);
  let jitter = volumeRayJitter(vertex.position.xy, tile.bound);
  let result = marchVolume(tile.bound, ray, tile.pixelRad, jitter, 1e30);
  let meanT = (result.transmission.x + result.transmission.y + result.transmission.z) / 3.0;
  let alpha = clamp(1.0 - meanT, 0.0, 1.0);
  if (alpha <= 1e-5 && dot(result.light, result.light) <= 1e-12) { discard; }
  let premul = linear_to_srgb(result.light * tile.exposure / max(alpha, 1e-4)) * alpha;
  let firstDepthM = select(length(volumeBounds[tile.bound].leastM + volumeBounds[tile.bound].sizeM * 0.5), result.firstM, result.firstM > 0.0);
  return VolumePixel(vec4f(premul, alpha), nearM / max(nearM, -dot(ray, view.back) * firstDepthM));
}
