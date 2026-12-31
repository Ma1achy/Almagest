import { add, along, mad, scale, unit, type Affine, type Vector3 } from '../flora/growth/kit';
import type { UnitInterval, Seconds } from '../../../core/units';
import { type PlacedColony, type SeaHabitat, bleachingAndAgeState } from './habitat';
import type { GrowthOrder } from './grow';
import type { SwellSpec } from './surge';

export interface ColonyStand {
  readonly order: GrowthOrder & { readonly env: { light: number; flow: number }; readonly state: { bleach: number; dead: number; broken: number } };
  readonly baseKey: string;
  readonly matrix: Affine;
  readonly tint: Vector3;
}

export interface StandChoice {
  readonly habitat: SeaHabitat;
  readonly swell: SwellSpec;
  readonly timeS: Seconds;
  readonly fine: number;
  readonly maxVariants: number;
}

// source: legacy reef-life/zone.ts plant, a few shapes of each kind and size are grown and each colony stands at its own size, turn and tint
export function colonyStand(col: PlacedColony, { habitat, swell, timeS, fine, maxVariants }: StandChoice): ColonyStand {
  const rec = col.record;
  const isCoral = rec.guild === 'stony-coral';
  const sizeStepWidth = fine > 2 ? 0.7 : 0.45;
  const step = Math.round(Math.log(col.sizeM) / sizeStepWidth);
  const baseSizeM = Math.exp(step * sizeStepWidth);
  const variant = (col.seed >>> 0) % maxVariants;
  const colDyn = isCoral ? bleachingAndAgeState(habitat, col.seed, rec) : undefined;
  const isHealthy = !colDyn || (colDyn.bleachShare < 0.02 && colDyn.deadShare < 0.25);
  const farBleachTint = isCoral && fine > 2 && !isHealthy;
  const bleachBin = isCoral && !isHealthy && !farBleachTint ? Math.round(colDyn!.bleachShare * 4) / 4 : 0;
  // source: legacy reef-life/zone.ts natural variant base mortality 0.05 + 0.5 * (variant / maxVariants)
  const naturalDead = isCoral ? 0.05 + 0.5 * (variant / maxVariants) : 0;
  const deadBin = !isCoral
    ? 0
    : farBleachTint
      ? naturalDead
      : isHealthy
        ? naturalDead
        : Math.round(colDyn!.deadShare * 4) / 4;
  const brokenFlag = isCoral && fine <= 2 && colDyn!.brokenShare > 0.15 ? 1 : 0;
  const lightBin = !isCoral
    ? 0
    : fine > 2
      ? -0.6
      : fine > 1
        ? (col.env.light < 0.2 ? -1.5 : -0.4)
        : Math.round(Math.log(Math.max(col.env.light, 0.02)) / 1.2) * 0.8;
  const flowBin = !isCoral ? 0 : fine > 1 ? 1 : Math.round(col.env.flow / 0.45);
  const limp = rec.traits.limpness;
  const phaseBins = limp > 0 && swell.heightM > 0 && fine < 2 ? 4 : 1;
  const phaseBin = phaseBins > 1
    ? ((Math.round((timeS / swell.periodS - (col.p[0] * Math.cos(swell.headingRad) + col.p[1] * Math.sin(swell.headingRad)) / 60) * phaseBins) % phaseBins) + phaseBins) % phaseBins
    : 0;
  const depthBin = phaseBins > 1 ? Math.round(-col.p[2] / 6) * 6 : 0;
  const orderSeed = isCoral ? variant * 13 + step + 40 : variant * 7 + 3;
  const sizeKey = `${sizeStepWidth === 0.7 ? 'f' : 'n'}${step}`;
  const baseKey = `${rec.name}/${sizeKey}/${variant}/${lightBin}/${flowBin}/${phaseBin}/${bleachBin}/${deadBin}/${brokenFlag}/${depthBin}`;
  const { traits } = rec;
  const upVec: Vector3 = [0, 0, 1];
  const axis = unit(add(scale(col.n, traits.normalAlignment), scale(upVec, traits.flatGrowth ? 1 : 0.5)));
  const a = col.spinRad;
  const turnRef: Vector3 = traits.currentFacing
    ? [1, 0.25 * Math.sin(a), 0]
    : traits.limpness > 0
      ? [Math.cos(0.35 * (a - Math.PI)), Math.sin(0.35 * (a - Math.PI)), 0]
      : [Math.cos(a), Math.sin(a), 0];
  const scaleRatio = col.sizeM / baseSizeM;
  const sinkM = traits.flatGrowth ? 0 : Math.min(0.02, 0.02 * col.sizeM);
  const liftDir = traits.flatGrowth && col.n[2] < 0.6 ? col.n : upVec;
  const liftM = traits.flatGrowth && col.n[2] < 0.6 ? 0.15 * col.sizeM : 0;
  const anchor = mad(mad(col.p, col.n, -sinkM), liftDir, liftM);
  const hueJitter = 0.86 + 0.28 * ((col.seed >>> 8) % 97) / 97;
  const algaeKeep = farBleachTint ? 1 - 0.93 * colDyn!.bleachShare : 1;
  const hostKeep = farBleachTint ? 0.25 + 0.75 * algaeKeep : 1;
  const glowBoost = farBleachTint ? 1 + 0.6 * colDyn!.bleachShare : 1;
  const broken: UnitInterval = brokenFlag ? colDyn!.brokenShare : 0;
  return {
    baseKey,
    order: { record: rec, seed: orderSeed, sizeM: baseSizeM, level: fine, env: { light: Math.exp(lightBin * 1.5), flow: flowBin * 0.45 },
      state: { bleach: bleachBin, dead: deadBin, broken }, ...phaseBins > 1 && { swell, phase01: phaseBin / phaseBins, depthM: depthBin } },
    matrix: along(axis, turnRef, anchor, scaleRatio),
    tint: [hueJitter * algaeKeep, hueJitter * hostKeep, glowBoost],
  };
}
