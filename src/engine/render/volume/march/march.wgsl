// #import ../../shaders/phase.wgsl
// #import ../../../../core/random/lattice.wgsl
// #import ./types.wgsl
// #import ./air.wgsl
// #import ./closure.wgsl
// #import ./light.wgsl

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

// source: Roberts (2018) R2 quasi-random low-discrepancy sequence for blue-noise ray jitter.
fn volumeRayJitter(xy: vec2f, seed: u32) -> f32 {
  return fract(0.5 + 0.754877666 * xy.x + 0.569840291 * xy.y + 0.618033989 * f32(seed & 1023u));
}

// source: cloud/planet-clouds-4 render.rs (Scene::ray_) unified onto four-band solved air.wgsl.
fn marchVolumeCoupled(boundIndex: u32, ray: vec3f, pixelRad: f32, jitter: f32, limitM: f32) -> VolumeSpectralRay {
  let bound = volumeBounds[boundIndex];
  let base = bound.airOffset * 4u;
  airOpen(base);
  let r = airHead(AIR_H_RADIUS_KM);
  let eyeKm = volumeLocal(bound, bound.eyeM - bound.up * (r * 1e3)) * 1e-3;
  let sea = (bound.flags & VOL_FLAG_SEA_SURFACE) != 0u;
  let segment = AirSegment(0.0, limitM * 1e-3, limitM >= 1e28, false,
    clamp(bound.maxSteps, 1u, 4096u), boundIndex, jitter, sea, false);
  let disc = (bound.flags & VOL_FLAG_SUN_DISC) != 0u;
  let res = airInterval(segment, base, eyeKm, volumeLocal(bound, ray), pixelRad, sea, disc);
  return VolumeSpectralRay(res.radiance, res.transmission, airDaylightRgb(base, res.radiance),
    airTransToRgb(base, res.transmission), res.firstKm * 1e3, res.steps, res.mediumReads, res.lightReads, res.shadowSteps);
}

fn marchVolumeSpectral(boundIndex: u32, ray: vec3f, pixelRad: f32, jitter: f32, limitM: f32) -> VolumeSpectralRay {
  let bound = volumeBounds[boundIndex];
  if ((bound.flags & VOL_FLAG_AIR_COUPLED) != 0u) {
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
      t += min(ray_step(t, leap, 0.0), t1 - t);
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

    t += min(ray_step(t, dt, 0.0), t1 - t);
    hz = fract(hz + 0.618034);

    let maxT = max(result.transmission.x, max(result.transmission.y, result.transmission.z));
    if ((!multi && maxT < 0.005) || (multi && gone.z < 0.008)) {
      break;
    }
  }
  return result;
}

fn marchVolume(boundIndex: u32, ray: vec3f, pixelRad: f32, jitter: f32, limitM: f32) -> VolumeRay {
  let bound = volumeBounds[boundIndex];
  if ((bound.flags & VOL_FLAG_AIR_COUPLED) != 0u) {
    let sp = marchVolumeCoupled(boundIndex, ray, pixelRad, jitter, limitM);
    return VolumeRay(sp.light, sp.transmission, sp.firstM, sp.steps, sp.mediumReads, sp.lightReads, sp.shadowSteps);
  }
  return marchVolumeUnpaired(boundIndex, ray, pixelRad, jitter, limitM);
}
