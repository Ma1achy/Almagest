// #import ./types.wgsl
// #import ./noise.wgsl

const REMNANT_RECORD_STRIDE: u32 = 6u;
const REMNANT_INV_SQRT_2PI: f32 = 0.39894228;

@group(0) @binding(9) var<storage, read> remnantRecords: array<vec4f>;

// source: kinds/cosmos/remnant/march.wgsl rm_knot, rm_light and rm_piece; two-zone radiative shock shell.
fn volumeMedium(pointM: vec3f, footM: f32, boundIndex: u32) -> VolumeMedium {
  let bound = volumeBounds[boundIndex];
  let base = bound.recordFirst;
  let r0 = remnantRecords[base];
  let r1 = remnantRecords[base + 1u];
  let r2 = remnantRecords[base + 2u];
  let r3 = remnantRecords[base + 3u];
  let r4 = remnantRecords[base + 4u];
  let r5 = remnantRecords[base + 5u];

  let center = r0.xyz;
  let radius = max(r0.w, 1e-4);
  let fieldAxis = r1.xyz;
  let along = r1.w;
  let slope = r2.x;
  let behind = r2.y;
  let strandAmp = r2.z;
  let dustPerUnit = r2.w;
  let o3Col = r3.xyz;
  let smoothGlow = r3.w;
  let haCol = r4.xyz;
  let seed = u32(r4.w);
  let s2Col = r5.xyz;
  let shellThick = max(r5.w, 0.004 * radius);

  var result: VolumeMedium;
  result.extinctionPerM = vec3f(0.0);
  result.scatteringPerM = vec3f(0.0);
  result.emissionPerM = vec3f(0.0);
  result.phaseG = 0.45;
  result.phaseBackG = 0.0;
  result.phaseBackWeight = 0.0;
  result.stepHintM = 0.0;
  result.roughness = 0.0;
  result.surfaceNormal = vec3f(0.0);
  result.iceShare = 0.0;
  result.rainShare = 0.0;
  result.sunVisible = 1.0;

  let rel = pointM - center;
  let r = max(length(rel), 1e-6);
  let d = rel / r;
  let lag = behind * radius;
  let maxWarp = radius * (0.28 + 2.4 * slope);
  let outerLimit = radius + maxWarp + 3.0 * max(shellThick, footM);
  let innerLimit = max(0.0, radius - maxWarp - lag - 3.0 * max(shellThick, footM));

  if (r > outerLimit) {
    result.stepHintM = (r - outerLimit) * 0.96;
    return result;
  }

  let qField = d + fieldAxis * (dot(d, fieldAxis) * (along - 1.0));
  let coarseWarp = volFbm(qField * 2.4 + vec3f(0.3, 1.1, -0.7), 4u, 0.56, seed + 11u);
  let asym = 0.12 * dot(d, fieldAxis) + 0.08 * (dot(d, fieldAxis) * dot(d, fieldAxis) - 0.33);
  let logR = slope * (1.8 * coarseWarp) + asym;
  var R = radius * exp(clamp(logR, -0.45, 0.45));

  let fineScale = 0.055 * radius;
  let fineVis = 1.0 - smoothstep(0.15, 0.55, footM / max(fineScale, 1e-6));
  var fineRipple = 0.0;
  if (fineVis > 0.0) {
    fineRipple = fineVis * 1.1 * slope * fineScale * volFbm(qField * 14.0 + vec3f(2.7, -1.4, 0.5), 3u, 0.55, seed + 47u);
  }
  R += fineRipple;

  let f = r - R;
  let wFront = sqrt(0.16 * footM * footM + shellThick * shellThick);
  let wLag = sqrt(0.25 * footM * footM + (1.6 * shellThick) * (1.6 * shellThick));
  let envGap = min(abs(f), abs(f + lag)) - 3.5 * max(wFront, wLag);

  var interiorEm = vec3f(0.0);
  if (smoothGlow > 0.0 && r < R) {
    let xInt = r / max(R, 1e-6);
    let fill = smoothGlow * exp(-1.8 * xInt * xInt) / max(radius, 1e-4);
    interiorEm = mix(o3Col, haCol, 0.35) * fill;
  }

  if (envGap > 0.0) {
    if (dot(interiorEm, interiorEm) > 1e-14) {
      result.emissionPerM = interiorEm;
      result.stepHintM = min(max(envGap * 0.78, 0.14 * radius), 0.36 * radius);
    } else {
      result.stepHintM = max(envGap * 0.85, 0.0);
    }
    return result;
  }

  let gO3 = REMNANT_INV_SQRT_2PI / wFront * exp(-0.5 * min((f / wFront) * (f / wFront), 80.0));
  let gHa = REMNANT_INV_SQRT_2PI / wLag * exp(-0.5 * min(((f + lag) / wLag) * ((f + lag) / wLag), 80.0));

  let nBright = 0.65 + 0.55 * volFbm(qField * 4.8 + vec3f(-1.2, 0.8, 2.1), 4u, 0.58, seed + 83u);
  let strandN = volNoise(qField * 22.0 + vec3f(f / max(shellThick * 6.0, 1e-4), 0.5, 1.3), seed + 131u);
  let strandRidges = exp(-min(strandN * strandN * 26.0, 40.0));
  let strandVis = 1.0 - smoothstep(0.008, 0.04, footM / radius);
  let filament = max(0.08, nBright) * (1.0 + strandAmp * strandVis * 2.2 * strandRidges);

  let s2Wave = smoothstep(-0.3, 0.6, volNoise(qField * 7.5 + vec3f(3.1, -0.4, 1.7), seed + 173u));
  let shellEm = (o3Col * gO3 * (0.9 + 0.5 * strandRidges * strandVis)
    + haCol * gHa
    + s2Col * gHa * s2Wave * 0.55) * filament;

  result.emissionPerM = shellEm + interiorEm;

  if (dustPerUnit > 0.0) {
    let knot = smoothstep(0.15, 0.85, volFbm(qField * 6.5 + vec3f(0.4, -2.2, 1.1), 3u, 0.55, seed + 211u));
    let dustShell = exp(-0.5 * min(((f + 0.4 * lag) / max(wLag * 1.4, 1e-4)) * ((f + 0.4 * lag) / max(wLag * 1.4, 1e-4)), 80.0));
    let kDust = dustPerUnit * knot * dustShell;
    // source: Milky Way Rv=3.1 optical dust extinction ratios (B, V, R) and albedo ~0.55.
    result.extinctionPerM = vec3f(0.78, 1.0, 1.32) * kDust;
    result.scatteringPerM = result.extinctionPerM * 0.55;
  }

  result.stepHintM = -clamp(min(wFront, wLag) * 1.25, max(footM * 0.75, 0.008 * radius), 0.12 * radius);
  result.surfaceNormal = d;
  return result;
}
