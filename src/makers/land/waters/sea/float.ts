import { gasConstantJMolK } from '../../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../../core/result';
import { clamp, sat } from '../../terrain/noise';

export interface FloatingPartRecord {
  readonly name: string;
  readonly offsetEastM: number;
  readonly offsetNorthM: number;
  readonly offsetUpM: number;
  readonly halfEastM: number;
  readonly halfNorthM: number;
  readonly halfUpM: number;
  readonly massKg: number;
  readonly floodedShare?: number;
  readonly hydrogenMoles?: number;
}

export interface FloatingBodyRecord {
  readonly id: string;
  readonly parts: readonly FloatingPartRecord[];
}

export interface FluidAtFloat {
  readonly present: boolean;
  readonly surfaceLevelM: number;
  readonly depthM: number;
  readonly densityKgM3: number;
  readonly warmthK: number;
  readonly surfacePressurePa: number;
  readonly gravityMS2: number;
  readonly waveSlopeEast: number;
  readonly waveSlopeNorth: number;
  readonly dominantWavelengthM: number;
  readonly significantWaveHeightM: number;
  readonly currentEastMS: number;
  readonly currentNorthMS: number;
}

export type BuoyancyFault =
  | { readonly kind: 'empty-body-parts'; readonly id: string }
  | { readonly kind: 'invalid-part-dimensions'; readonly id: string; readonly part: string }
  | { readonly kind: 'no-liquid-present'; readonly id: string };

export interface BuoyancyReading {
  readonly floats: boolean;
  readonly groundedOnBed: boolean;
  readonly weightN: number;
  readonly buoyantLiftN: number;
  readonly netVerticalForceN: number;
  readonly displacedVolumeM3: number;
  readonly totalMassKg: number;
  readonly sampledSurfaceLevelM: number;
  readonly waterlineOriginHeightM: number;
  readonly draughtM: number;
  readonly freeboardM: number;
  readonly leanEastRad: number;
  readonly leanNorthRad: number;
  readonly staticLeanEastRad: number;
  readonly staticLeanNorthRad: number;
  readonly metacentricHeightM: number;
  readonly stable: boolean;
  readonly heavePeriodS: number;
  readonly rollPeriodS: number;
  readonly swellRideRatio: number;
  readonly driftEastMS: number;
  readonly driftNorthMS: number;
}

// source: real-gas hydrogen molar excluded volume 1.58e-5 m3/mol (Z = 1.19 at 300 bar, 1.45 at 700 bar), src/makers/life/alien-seas/rust/planet-ocean/src/porter/law.rs
const GAS_R = gasConstantJMolK;
const H2_EXCLUDED_VOLUME_M3_PER_MOL = 1.58e-5;
const H2_MOLAR_MASS_KG = 2.016e-3;

export function gasChamberVolumeM3(moles: number, warmthK: number, pressurePa: number): number {
  if (!(moles > 0)) return 0;
  const p = Math.max(pressurePa, 100);
  return moles * (GAS_R * Math.max(warmthK, 50) / p + H2_EXCLUDED_VOLUME_M3_PER_MOL);
}

// source: Bessel J_1(x) by 32-point midpoint integral and damped circular-plate swell ride response, src/makers/life/alien-seas/rust/planet-ocean/src/isle/float.rs
export function besselJ1(x: number): number {
  const n = 32;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.PI * (i + 0.5) / n;
    sum += Math.cos(t - x * Math.sin(t));
  }
  return sum / n;
}

export function hullSwellRideRatio(heavePeriodS: number, effectiveRadiusM: number, wavelengthM: number, gravityMS2: number): number {
  if (!(wavelengthM > 0.2 && gravityMS2 > 0)) return 1;
  const k = (2 * Math.PI) / wavelengthM;
  const kr = Math.max(k * Math.max(effectiveRadiusM, 0.05), 1e-4);
  const hullAverage = Math.abs((2 * besselJ1(kr)) / kr);
  const freqRatio = (Math.sqrt(gravityMS2 * k) * heavePeriodS) / (2 * Math.PI);
  const resonanceDenom = Math.sqrt(Math.pow(1 - freqRatio * freqRatio, 2) + Math.pow(2 * 0.38 * freqRatio, 2));
  return clamp(hullAverage / Math.max(resonanceDenom, 0.25), 0, 1.8);
}

interface ForceMoments {
  massKg: number;
  weightMomentE: number;
  weightMomentN: number;
  weightMomentZ: number;
  displacedKg: number;
  liftMomentE: number;
  liftMomentN: number;
  liftMomentZ: number;
  waterplaneAreaM2: number;
  waterplaneInertiaE: number;
  waterplaneInertiaN: number;
  lowestSubmergedM: number;
  highestDryM: number;
}

function evaluateTrim(
  parts: readonly FloatingPartRecord[],
  fluid: FluidAtFloat,
  sunkM: number,
  tiltEast: number,
  tiltNorth: number,
): ForceMoments {
  let massKg = 0;
  let weightMomentE = 0, weightMomentN = 0, weightMomentZ = 0;
  let displacedKg = 0;
  let liftMomentE = 0, liftMomentN = 0, liftMomentZ = 0;
  let waterplaneAreaM2 = 0;
  let waterplaneInertiaE = 0, waterplaneInertiaN = 0;
  let lowestSubmergedM = 0;
  let highestDryM = -Infinity;

  const subSlices = 3;
  for (const part of parts) {
    const dx = (2 * part.halfEastM) / subSlices;
    const dy = (2 * part.halfNorthM) / subSlices;
    const height = 2 * part.halfUpM;
    const colArea = dx * dy;
    const colTotalVol = colArea * height;
    const totalPartVol = 8 * part.halfEastM * part.halfNorthM * part.halfUpM;
    const dryShareOfCol = colTotalVol / Math.max(totalPartVol, 1e-12);
    const flooded = clamp(part.floodedShare ?? 0, 0, 0.98);

    for (let ix = 0; ix < subSlices; ix++) {
      const px = part.offsetEastM - part.halfEastM + (ix + 0.5) * dx;
      for (let iy = 0; iy < subSlices; iy++) {
        const py = part.offsetNorthM - part.halfNorthM + (iy + 0.5) * dy;
        const shiftZ = -sunkM + tiltEast * px + tiltNorth * py;
        const zBot = part.offsetUpM - part.halfUpM + shiftZ;
        const zTop = part.offsetUpM + part.halfUpM + shiftZ;

        highestDryM = Math.max(highestDryM, zTop);
        lowestSubmergedM = Math.min(lowestSubmergedM, zBot);

        const colDryMass = part.massKg * dryShareOfCol;
        const zMid = 0.5 * (zBot + zTop);
        const subHeight = clamp(-zBot, 0, height);
        const subFrac = subHeight / Math.max(height, 1e-9);
        const floodedMass = flooded * colTotalVol * subFrac * fluid.densityKgM3;
        const colMass = colDryMass + floodedMass;

        massKg += colMass;
        weightMomentE += colMass * px;
        weightMomentN += colMass * py;
        weightMomentZ += colMass * zMid;

        if (subHeight > 0) {
          const effDisplacedVol = colArea * subHeight * (1 - flooded);
          const dispMass = effDisplacedVol * fluid.densityKgM3;
          const zBuoy = zBot + 0.5 * subHeight;
          displacedKg += dispMass;
          liftMomentE += dispMass * px;
          liftMomentN += dispMass * py;
          liftMomentZ += dispMass * zBuoy;

          if (zTop > 0 && zBot < 0) {
            const effArea = colArea * (1 - flooded);
            waterplaneAreaM2 += effArea;
            waterplaneInertiaE += effArea * px * px;
            waterplaneInertiaN += effArea * py * py;
          }
        }
      }
    }

    if (part.hydrogenMoles && part.hydrogenMoles > 0) {
      const gz = part.offsetUpM - sunkM + tiltEast * part.offsetEastM + tiltNorth * part.offsetNorthM;
      const subDepth = Math.max(0, -gz);
      const pressurePa = fluid.surfacePressurePa + fluid.densityKgM3 * fluid.gravityMS2 * subDepth;
      const gasVol = gasChamberVolumeM3(part.hydrogenMoles, fluid.warmthK, pressurePa);
      const gasMass = part.hydrogenMoles * H2_MOLAR_MASS_KG;
      massKg += gasMass;
      weightMomentE += gasMass * part.offsetEastM;
      weightMomentN += gasMass * part.offsetNorthM;
      weightMomentZ += gasMass * gz;

      const subShare = sat(-gz / Math.max(part.halfUpM, 0.1) + 0.5);
      const gasDisp = gasVol * subShare * fluid.densityKgM3;
      displacedKg += gasDisp;
      liftMomentE += gasDisp * part.offsetEastM;
      liftMomentN += gasDisp * part.offsetNorthM;
      liftMomentZ += gasDisp * gz;
    }
  }

  return {
    massKg,
    weightMomentE,
    weightMomentN,
    weightMomentZ,
    displacedKg,
    liftMomentE,
    liftMomentN,
    liftMomentZ,
    waterplaneAreaM2,
    waterplaneInertiaE,
    waterplaneInertiaN,
    lowestSubmergedM,
    highestDryM,
  };
}

// source: hydrostatic sink-and-trim solver from src/makers/life/alien-seas/rust/planet-ocean/src/isle/float.rs settle
export function floatBody(record: FloatingBodyRecord, fluid: FluidAtFloat): Result<BuoyancyReading, BuoyancyFault> {
  if (record.parts.length === 0) {
    return failed({ kind: 'empty-body-parts', id: record.id });
  }
  for (const p of record.parts) {
    if (
      !(p.halfEastM > 0 && p.halfNorthM > 0 && p.halfUpM > 0 && p.massKg >= 0)
      || !Number.isFinite(p.offsetEastM + p.offsetNorthM + p.offsetUpM + p.massKg)
    ) {
      return failed({ kind: 'invalid-part-dimensions', id: record.id, part: p.name });
    }
  }
  if (!fluid.present || !(fluid.densityKgM3 > 0 && fluid.gravityMS2 > 0)) {
    return failed({ kind: 'no-liquid-present', id: record.id });
  }

  let minBot = Infinity;
  let maxTop = -Infinity;
  let maxSpanM = 0.1;
  for (const p of record.parts) {
    minBot = Math.min(minBot, p.offsetUpM - p.halfUpM);
    maxTop = Math.max(maxTop, p.offsetUpM + p.halfUpM);
    maxSpanM = Math.max(maxSpanM, Math.abs(p.offsetEastM) + p.halfEastM, Math.abs(p.offsetNorthM) + p.halfNorthM);
  }
  const bodyHeightM = Math.max(maxTop - minBot, 0.05);

  const fullySubmerged = evaluateTrim(record.parts, fluid, maxTop + 2 * bodyHeightM, 0, 0);
  const canFloat = fullySubmerged.displacedKg >= fullySubmerged.massKg * 0.9999;

  let sunkM = 0.5 * (minBot + maxTop);
  let tiltEast = 0;
  let tiltNorth = 0;

  if (canFloat) {
    let lo = minBot - bodyHeightM;
    let hi = maxTop + bodyHeightM;
    for (let iter = 0; iter < 28; iter++) {
      const mid = 0.5 * (lo + hi);
      const m = evaluateTrim(record.parts, fluid, mid, 0, 0);
      if (m.displacedKg < m.massKg) lo = mid;
      else hi = mid;
    }
    sunkM = 0.5 * (lo + hi);

    for (let iter = 0; iter < 40; iter++) {
      const m = evaluateTrim(record.parts, fluid, sunkM, tiltEast, tiltNorth);
      const aw = Math.max(m.waterplaneAreaM2, 0.02 * maxSpanM * maxSpanM);
      const df = m.massKg - m.displacedKg;
      const momentE = m.weightMomentE - m.liftMomentE;
      const momentN = m.weightMomentN - m.liftMomentN;
      const zg = m.weightMomentZ / Math.max(m.massKg, 1e-6);
      const zb = m.liftMomentZ / Math.max(m.displacedKg, 1e-6);
      const arm = (zg - zb) * m.massKg;
      const stiffE = Math.max(0.2 * fluid.densityKgM3 * Math.max(m.waterplaneInertiaE, 1e-4), fluid.densityKgM3 * m.waterplaneInertiaE - arm);
      const stiffN = Math.max(0.2 * fluid.densityKgM3 * Math.max(m.waterplaneInertiaN, 1e-4), fluid.densityKgM3 * m.waterplaneInertiaN - arm);

      const dSunk = clamp(0.55 * df / (fluid.densityKgM3 * aw), -0.25 * bodyHeightM, 0.25 * bodyHeightM);
      const dTiltE = clamp(-0.45 * momentE / Math.max(stiffE, 1e-3), -0.04, 0.04);
      const dTiltN = clamp(-0.45 * momentN / Math.max(stiffN, 1e-3), -0.04, 0.04);
      sunkM += dSunk;
      tiltEast = clamp(tiltEast + dTiltE, -0.85, 0.85);
      tiltNorth = clamp(tiltNorth + dTiltN, -0.85, 0.85);

      if (Math.abs(df) < 1e-4 * Math.max(m.massKg, 1e-3) && Math.abs(momentE) < 1e-4 * m.massKg * maxSpanM && Math.abs(momentN) < 1e-4 * m.massKg * maxSpanM) {
        break;
      }
    }
  } else {
    sunkM = minBot + fluid.depthM;
  }

  const settled = evaluateTrim(record.parts, fluid, sunkM, tiltEast, tiltNorth);
  const draughtM = Math.max(0, -settled.lowestSubmergedM);
  const groundedOnBed = !canFloat || draughtM >= fluid.depthM - 1e-3;
  const freeboardM = canFloat ? Math.max(0, settled.highestDryM) : 0;

  const displacedVolumeM3 = settled.displacedKg / fluid.densityKgM3;
  const zg = settled.weightMomentZ / Math.max(settled.massKg, 1e-6);
  const zb = settled.liftMomentZ / Math.max(settled.displacedKg, 1e-6);
  const minInertia = Math.min(settled.waterplaneInertiaE, settled.waterplaneInertiaN);
  const metacentricHeightM = canFloat && displacedVolumeM3 > 1e-9
    ? zb + minInertia / displacedVolumeM3 - zg
    : -bodyHeightM;
  const stable = canFloat && metacentricHeightM > 0.01;

  const effRadiusM = Math.sqrt(Math.max(settled.waterplaneAreaM2, 0.01) / Math.PI);
  const addedMassKg = fluid.densityKgM3 * (2 / 3) * Math.PI * Math.pow(effRadiusM, 3) * 0.62;
  const heavePeriodS = canFloat
    ? 2 * Math.PI * Math.sqrt((settled.massKg + addedMassKg) / Math.max(fluid.densityKgM3 * fluid.gravityMS2 * settled.waterplaneAreaM2, 1))
    : 0;
  const gyrationM = 0.64 * maxSpanM;
  const rollPeriodS = stable
    ? 2 * Math.PI * gyrationM * Math.sqrt(1.55 / (fluid.gravityMS2 * Math.max(metacentricHeightM, 0.02)))
    : 0;

  const swellRideRatio = canFloat
    ? hullSwellRideRatio(heavePeriodS, effRadiusM, fluid.dominantWavelengthM, fluid.gravityMS2)
    : 0;

  const staticLeanEastRad = -Math.atan(tiltEast);
  const staticLeanNorthRad = -Math.atan(tiltNorth);
  const waveLeanEastRad = Math.atan(-fluid.waveSlopeEast * swellRideRatio);
  const waveLeanNorthRad = Math.atan(-fluid.waveSlopeNorth * swellRideRatio);

  // source: Stokes surface wave drift u_s ~ omega * k * a^2 in wave travel direction + ambient surface current
  const kDom = (2 * Math.PI) / Math.max(fluid.dominantWavelengthM, 1);
  const stokesSpeed = canFloat
    ? 0.125 * Math.sqrt(fluid.gravityMS2 * kDom) * kDom * fluid.significantWaveHeightM * fluid.significantWaveHeightM * swellRideRatio
    : 0;
  const slopeMag = Math.hypot(fluid.waveSlopeEast, fluid.waveSlopeNorth);
  const stokesE = slopeMag > 1e-5 ? -stokesSpeed * (fluid.waveSlopeEast / slopeMag) : 0;
  const stokesN = slopeMag > 1e-5 ? -stokesSpeed * (fluid.waveSlopeNorth / slopeMag) : 0;

  const weightN = settled.massKg * fluid.gravityMS2;
  const buoyantLiftN = settled.displacedKg * fluid.gravityMS2;

  return succeeded({
    floats: canFloat,
    groundedOnBed,
    weightN,
    buoyantLiftN,
    netVerticalForceN: buoyantLiftN - weightN,
    displacedVolumeM3,
    totalMassKg: settled.massKg,
    sampledSurfaceLevelM: fluid.surfaceLevelM,
    waterlineOriginHeightM: fluid.surfaceLevelM - sunkM,
    draughtM: Math.min(draughtM, Math.max(fluid.depthM, draughtM)),
    freeboardM,
    leanEastRad: staticLeanEastRad + waveLeanEastRad,
    leanNorthRad: staticLeanNorthRad + waveLeanNorthRad,
    staticLeanEastRad,
    staticLeanNorthRad,
    metacentricHeightM,
    stable,
    heavePeriodS,
    rollPeriodS,
    swellRideRatio,
    driftEastMS: fluid.currentEastMS + stokesE,
    driftNorthMS: fluid.currentNorthMS + stokesN,
  });
}
