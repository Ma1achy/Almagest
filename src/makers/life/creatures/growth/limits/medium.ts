import { failed, succeeded, type Result } from '../../../../../core/result';
import { pow } from '../../../../../core/math/det';
import type { BodyBuildFault, LawNote, WorldLimitsInput } from '../types';
import type { RawBodyPlanMetrics } from './index';
import { floatSkinKgM2, maxFoodMassForWorldKg, mostFlierKg } from '../mass';

export interface MutablePlanState {
  massKg: number;
  heightM: number;
  lengthM: number;
  limbRadiusM: number;
  wingSpanM: number;
  wingAreaM2: number;
  floatRadiusM: number;
  eyeRadiusM: number;
  gillShare: number;
}

export function checkMediumLimits(
  raw: RawBodyPlanMetrics,
  world: WorldLimitsInput,
  state: MutablePlanState,
  notes: LawNote[],
): Result<void, BodyBuildFault> {
  const requiresFood = raw.trophic !== 'autotroph' && raw.trophic !== 'windtroph' && raw.trophic !== 'chemotroph';
  if (requiresFood) {
    if (world.foodYieldKgKm2Yr <= 0.01) {
      return failed({
        kind: 'food-too-scarce',
        speciesId: raw.speciesId,
        massKg: state.massKg,
        maxSupportedMassKg: 0,
        reason: 'world primary production cannot feed heterotrophic body',
      });
    }
    const isBuoyant = world.medium === 'water' || raw.swims || raw.gas;
    const maxFoodMassKg = maxFoodMassForWorldKg(world.foodYieldKgKm2Yr, raw.trophic, isBuoyant);
    if (state.massKg > maxFoodMassKg) {
      if (raw.strictLimits || state.massKg > maxFoodMassKg * 12) {
        return failed({
          kind: 'food-too-scarce',
          speciesId: raw.speciesId,
          massKg: state.massKg,
          maxSupportedMassKg: maxFoodMassKg,
          reason: 'body metabolic demand exceeds world food supply ceiling',
        });
      }
      const scale = pow(maxFoodMassKg / state.massKg, 1 / 3);
      notes.push({
        law: 'size-food',
        action: 'mended',
        before: state.massKg,
        after: maxFoodMassKg,
        unit: 'kg',
        cause: 'Kleiber M^0.75 demand capped by world food yield (Burness 2001)',
      });
      state.massKg = maxFoodMassKg;
      state.heightM *= scale;
      state.lengthM *= scale;
      state.limbRadiusM *= scale;
      state.wingSpanM *= scale;
      state.wingAreaM2 *= scale * scale;
      state.eyeRadiusM *= scale;
    } else {
      notes.push({
        law: 'size-food',
        action: 'kept',
        before: state.massKg,
        after: state.massKg,
        unit: 'kg',
        cause: 'within trophic territory yield',
      });
    }
  }

  const aerobicAnimal = raw.kind === 'animal' && raw.trophic !== 'chemotroph' && raw.trophic !== 'windtroph' && !raw.gas && raw.needsOxygen;
  if (aerobicAnimal) {
    const oxygenPa = world.oxygenShare * world.pressurePa;
    // source: Deutsch et al. 2015 Science 348:1132-1135 metabolic index & vertebrate hypoxia threshold (~1200 Pa O2 minimum for multicellular aerobes, ~4500 Pa without enlarged gill/lung surface)
    const minSurvivalO2Pa = world.medium === 'water' ? 400 : 1200;
    const comfortableO2Pa = world.medium === 'water' ? 2500 : 6500;
    if (oxygenPa < minSurvivalO2Pa) {
      return failed({
        kind: 'oxygen-too-low',
        speciesId: raw.speciesId,
        oxygenPa,
        requiredPa: minSurvivalO2Pa,
        reason: 'oxygen partial pressure below aerobic metabolic diffusion floor',
      });
    }
    if (oxygenPa < comfortableO2Pa) {
      const neededGill = Math.min(0.65, Math.max(state.gillShare, 0.12 + 0.42 * (1 - oxygenPa / comfortableO2Pa)));
      notes.push({
        law: 'breath-oxygen',
        action: 'mended',
        before: state.gillShare,
        after: neededGill,
        unit: 'share',
        cause: 'Fick diffusion gill/lung surface expanded for low oxygen partial pressure',
      });
      state.gillShare = neededGill;
    } else {
      notes.push({
        law: 'breath-oxygen',
        action: 'kept',
        before: oxygenPa,
        after: oxygenPa,
        unit: 'Pa',
        cause: 'oxygen partial pressure supports active metabolism',
      });
    }
  }

  const flierMaxKg = mostFlierKg(world, state.wingAreaM2);
  if (raw.flies && !raw.onlyFlies && state.massKg > flierMaxKg) {
    notes.push({
      law: 'wing-air',
      action: 'mended',
      before: state.massKg,
      after: flierMaxKg,
      unit: 'kg',
      cause: 'too heavy to fly in this air: it lives by its other limbs',
    });
  } else if (raw.flies) {
    if (flierMaxKg < 0.002 || world.airDensityKgM3 <= 0.05) {
      return failed({
        kind: 'air-too-thin-to-fly',
        speciesId: raw.speciesId,
        airDensityKgM3: world.airDensityKgM3,
        massKg: state.massKg,
        maxFlierMassKg: flierMaxKg,
        reason: 'air density too low to generate aerodynamic lift',
      });
    }
    if (state.massKg > flierMaxKg) {
      if (raw.strictLimits || state.massKg > flierMaxKg * 4) {
        return failed({
          kind: 'air-too-thin-to-fly',
          speciesId: raw.speciesId,
          airDensityKgM3: world.airDensityKgM3,
          massKg: state.massKg,
          maxFlierMassKg: flierMaxKg,
          reason: 'flight muscle power cannot lift body mass in this air and gravity',
        });
      }
      const scale = pow(flierMaxKg / state.massKg, 1 / 3);
      notes.push({
        law: 'wing-air',
        action: 'mended',
        before: state.massKg,
        after: flierMaxKg,
        unit: 'kg',
        cause: 'Pennycuick induced-power flight mass ceiling',
      });
      state.massKg = flierMaxKg;
      state.heightM *= scale;
      state.lengthM *= scale;
      state.limbRadiusM *= scale;
      state.eyeRadiusM *= scale;
    }
    // source: Pennycuick 2008 wing loading W/S <= 0.5 * rho * V_cruise^2 * C_L_max with V_cruise <= 26 m/s, C_L_max = 1.45
    const maxWingLoadingPa = 0.5 * world.airDensityKgM3 * 24 * 24 * 1.35;
    const minWingAreaM2 = (state.massKg * world.gravityMS2) / Math.max(1, maxWingLoadingPa);
    if (state.wingAreaM2 < minWingAreaM2) {
      const beforeArea = state.wingAreaM2;
      state.wingAreaM2 = minWingAreaM2;
      state.wingSpanM = Math.max(state.wingSpanM, Math.sqrt(state.wingAreaM2 * 6.4));
      notes.push({
        law: 'wing-air',
        action: 'mended',
        before: beforeArea,
        after: state.wingAreaM2,
        unit: 'm2',
        cause: 'wing area enlarged to keep wing loading within stall speed in local air density',
      });
    } else {
      notes.push({
        law: 'wing-air',
        action: 'kept',
        before: state.wingAreaM2,
        after: state.wingAreaM2,
        unit: 'm2',
        cause: 'wing loading holds in local air density',
      });
    }
  }

  if (raw.gas && world.medium !== 'water') {
    // source: Archimedes buoyancy of H2 / warm gas envelope: liftKgM3 = max(0, rho_air * 0.86) for non-H2 atmospheres or 0.08 * rho_air for H2 sieved/warmed envelopes (aloft/air.ts)
    const liftKgM3 = world.airDensityKgM3 * 0.35;
    // source: aloft/air.ts floatRadius: (4/3)*pi*r^3 * lift = 4*pi*r^2 * skin*(1+load) => r_min = 3 * skin * 1.8 / lift
    const minFloatRadiusM = liftKgM3 > 1e-4 ? (3 * floatSkinKgM2(state.massKg)) / liftKgM3 : Infinity;
    if (!Number.isFinite(minFloatRadiusM) || minFloatRadiusM > 2500) {
      return failed({
        kind: 'float-cannot-lift',
        speciesId: raw.speciesId,
        liftKgM3,
        minRadiusM: minFloatRadiusM,
        reason: 'atmosphere too thin for gas envelope to lift its own membrane mass',
      });
    }
    const massRadiusM = pow((3 * state.massKg) / (4 * Math.PI * Math.max(0.01, liftKgM3)), 1 / 3);
    const neededRadiusM = Math.max(minFloatRadiusM, massRadiusM);
    if (state.floatRadiusM < neededRadiusM) {
      notes.push({
        law: 'float-air',
        action: 'mended',
        before: state.floatRadiusM,
        after: neededRadiusM,
        unit: 'm',
        cause: 'Archimedes gas-cell radius sized to displace body and membrane weight',
      });
      state.floatRadiusM = neededRadiusM;
      state.heightM = Math.max(state.heightM, state.floatRadiusM * 1.6);
      state.lengthM = Math.max(state.lengthM, state.floatRadiusM * 2);
    }
  }

  return succeeded(undefined);
}
