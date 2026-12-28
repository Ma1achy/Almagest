import { failed, succeeded, type Result } from '../../../../../core/result';
import { log, pow } from '../../../../../core/math/det';
import type { BodyBuildFault, LawNote, WorldLimitsInput } from '../types';
import type { RawBodyPlanMetrics } from './index';
import type { MutablePlanState } from './medium';

export function checkStructuralLimits(
  raw: RawBodyPlanMetrics,
  world: WorldLimitsInput,
  state: MutablePlanState,
  notes: LawNote[],
): Result<number, BodyBuildFault> {
  const buoyant = world.medium === 'water' || raw.swims || raw.gas;
  if (buoyant) return succeeded(4.0);

  if (raw.kind === 'plant') {
    // source: Greenhill 1881 Proc. Camb. Phil. Soc. 4:65-73 Euler self-buckling of tapered wooden column: H_crit = C * (E / (rho_wood * g))^(1/3) * D^(2/3), E = 10 GPa, rho_wood = 640 kg/m^3
    const woodModulusPa = 1.0e10;
    const woodDensityKgM3 = 640;
    const diameterM = Math.max(0.002, state.limbRadiusM * 2);
    const critHeightM = 0.79 * pow(woodModulusPa / (woodDensityKgM3 * world.gravityMS2), 1 / 3) * pow(diameterM, 2 / 3);
    const safeHeightM = critHeightM * 0.55;
    if (state.heightM > safeHeightM) {
      const neededDiameterM = pow(state.heightM / (0.55 * 0.79 * pow(woodModulusPa / (woodDensityKgM3 * world.gravityMS2), 1 / 3)), 1.5);
      if (neededDiameterM > state.heightM * 0.55) {
        if (raw.strictLimits) {
          return failed({
            kind: 'bone-crushed',
            speciesId: raw.speciesId,
            stressPa: woodDensityKgM3 * world.gravityMS2 * state.heightM,
            maxAllowablePa: 4.0e7,
            gravityMS2: world.gravityMS2,
            reason: 'stem would buckle under its own weight in this gravity',
          });
        }
        state.heightM = Math.min(state.heightM, safeHeightM);
      } else {
        notes.push({
          law: 'bone-pull',
          action: 'mended',
          before: state.limbRadiusM,
          after: neededDiameterM * 0.5,
          unit: 'm',
          cause: 'Greenhill 1881 self-buckling law thickened stem for local gravity',
        });
        state.limbRadiusM = neededDiameterM * 0.5;
      }
    }
    return succeeded(Math.max(1.5, critHeightM / Math.max(0.05, state.heightM)));
  }

  // source: Biewener 1989 Science 245:45-48 & McMahon 1973 Science 179:1201-1204: peak bone stress sigma = F_peak * L_moment / (pi * r^3) + F_peak / (pi * r^2); cortical bone ultimate ~190 MPa, silicone/stone shoulder ~7 MPa
  const supportCols = Math.max(1, raw.legCount > 0 ? Math.ceil(raw.legCount * 0.5) : 1);
  const dynamicFactor = raw.still || raw.kind === 'lith' ? 1.35 : 2.8;
  const peakLoadPerLimbN = (state.massKg * world.gravityMS2 * dynamicFactor) / supportCols;
  const ultimatePa = raw.kind === 'lith' ? 7.0e6 : raw.coatWord === 'chitin' ? 9.5e7 : 1.9e8;
  const allowablePa = ultimatePa / 2.2;
  const leverM = Math.max(0.005, raw.limbLengthM * 0.18);
  const stressAt = (r: number) => {
    const area = Math.PI * r * r;
    const sectionMod = Math.PI * r * r * r * 0.45;
    return peakLoadPerLimbN / area + (peakLoadPerLimbN * leverM) / sectionMod;
  };
  const initialStressPa = stressAt(Math.max(1e-4, state.limbRadiusM));
  if (initialStressPa > allowablePa) {
    let lo = Math.max(1e-4, state.limbRadiusM);
    let hi = Math.max(lo * 2, state.heightM * 0.6);
    while (stressAt(hi) > allowablePa && hi < state.heightM * 2) hi *= 2;
    for (let iter = 0; iter < 28; iter++) {
      const mid = 0.5 * (lo + hi);
      if (stressAt(mid) > allowablePa) lo = mid;
      else hi = mid;
    }
    const maxAnatomicalRadiusM = Math.max(state.lengthM, state.heightM) * 0.28;
    if (raw.strictLimits || hi > maxAnatomicalRadiusM) {
      return failed({
        kind: 'bone-crushed',
        speciesId: raw.speciesId,
        stressPa: initialStressPa,
        maxAllowablePa: allowablePa,
        gravityMS2: world.gravityMS2,
        reason: 'supporting bone cross-section required exceeds body envelope under local gravity',
      });
    }
    notes.push({
      law: 'bone-pull',
      action: 'mended',
      before: state.limbRadiusM,
      after: hi,
      unit: 'm',
      cause: 'Galileo/Biewener bone bending-plus-compression stress mended to safety factor >= 2.2',
    });
    state.limbRadiusM = hi;
  } else {
    notes.push({
      law: 'bone-pull',
      action: 'kept',
      before: state.limbRadiusM,
      after: state.limbRadiusM,
      unit: 'm',
      cause: 'supporting bone stress within safety factor >= 2.2',
    });
  }
  return succeeded(ultimatePa / Math.max(1, stressAt(state.limbRadiusM)));
}

export function checkLightAndVisionLimits(
  raw: RawBodyPlanMetrics,
  world: WorldLimitsInput,
  state: MutablePlanState,
  peakWavelengthNm: number,
  notes: LawNote[],
): boolean {
  if (raw.kind === 'plant') {
    notes.push({
      law: 'pigment-star',
      action: 'kept',
      before: world.starTempK,
      after: peakWavelengthNm,
      unit: 'nm',
      cause: 'Kiang 2007 photosynthetic absorbance tuned to stellar spectrum',
    });
    return true;
  }
  if (raw.kind !== 'animal') return true;

  // source: Howland et al. 2004 Vision Research 44:2043-2065 vertebrate eye allometry & Warrant and Locket 2004 Biol. Rev. 79:671-712 photon-shot-noise pupil scaling in dim light
  const fluxShare = Math.max(1e-14, world.lightFluxWM2 / 680);
  const logFlux = log(fluxShare) / log(10);
  if (logFlux < -9.5) {
    if (state.eyeRadiusM > 0) {
      notes.push({
        law: 'eye-light',
        action: 'mended',
        before: state.eyeRadiusM,
        after: 0,
        unit: 'm',
        cause: 'Warrant & Locket 2004: below 10^-9.5 daylight eyes regress in favour of mechanoreceptors and chemoreceptors',
      });
    }
    state.eyeRadiusM = 0;
    return true;
  }

  const baseEyeM = Math.max(0.0008, 0.0095 * pow(Math.max(0.001, state.massKg), 0.21));
  const dimGain = logFlux < -0.5 ? 1 + 0.16 * Math.min(6, -0.5 - logFlux) : Math.max(0.75, 1 - 0.08 * (logFlux + 0.5));
  const socketMaxM = Math.max(0.002, raw.headRadiusM * 0.44);
  const targetEyeM = Math.min(socketMaxM, Math.max(raw.eyeRadiusM > 0 ? raw.eyeRadiusM * dimGain : baseEyeM * dimGain, 0.0006));
  if (Math.abs(targetEyeM - state.eyeRadiusM) > 1e-4) {
    notes.push({
      law: 'eye-light',
      action: 'mended',
      before: state.eyeRadiusM,
      after: targetEyeM,
      unit: 'm',
      cause: 'pupil aperture scaled to star photon flux within skull socket limit',
    });
    state.eyeRadiusM = targetEyeM;
  } else {
    notes.push({
      law: 'eye-light',
      action: 'kept',
      before: state.eyeRadiusM,
      after: state.eyeRadiusM,
      unit: 'm',
      cause: 'eye aperture matches starlight flux',
    });
  }
  return false;
}
