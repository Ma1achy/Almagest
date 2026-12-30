import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { failed, type Result } from '../../../core/result';
import { NONE, type Substance } from '../../../core/physics/matter/types';
import type { Moment } from '../../../universe/time/clock';
import { SUBSTANCES, hasSubstance, substance } from '../../../core/physics/matter/substances/index';
import type { SurfaceRecipe } from '../matter/patterns';
import {
  matterEmissionOf,
  substanceOpticsAtNu,
  type EmitterRecord,
  type MatterEmission,
  type SurfaceLayer,
} from '../../../makers/shared/light/adapters/emit';
import {
  buildGivesReading,
  buildTakesReading,
  integrateBandMean,
  integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
  type EmissionPart,
  type GivesReading,
  type SpectralBand,
  type TakesReading,
} from '../../../makers/shared/light/index';

export function substancePartitionAtNu(
  sub: Substance,
  nuHz: number,
  thicknessM = 0,
): { readonly reflected: number; readonly letThrough: number; readonly swallowed: number; readonly spread: number } {
  const opt = substanceOpticsAtNu(sub, nuHz, thicknessM);
  return { reflected: opt.reflected, letThrough: opt.letThrough, swallowed: opt.swallowed, spread: opt.spread };
}

export function engineSubstanceTakes(
  substanceId: string,
  band: SpectralBand,
  thicknessM = 0,
): Result<TakesReading, LightFault> {
  if (!hasSubstance(substanceId)) {
    return failed({ kind: 'unknown-target', address: `substance:${substanceId}`, missing: `substance '${substanceId}'` });
  }
  const sub = SUBSTANCES[substance(substanceId)]!;
  const reflected = integrateBandMean(band, nuHz => substancePartitionAtNu(sub, nuHz, thicknessM).reflected);
  const letThrough = integrateBandMean(band, nuHz => substancePartitionAtNu(sub, nuHz, thicknessM).letThrough);
  const spread = integrateBandMean(band, nuHz => substancePartitionAtNu(sub, nuHz, thicknessM).spread);
  const swallowed = Math.max(0, 1 - reflected - letThrough - spread);
  const totTrans = letThrough + spread;

  return buildTakesReading({
    address: `substance:${substanceId}`,
    family: 'ground',
    band,
    reflected,
    letThrough,
    swallowed,
    spread,
    opticalDepth: totTrans > 0 ? -Math.log(Math.min(1, totTrans)) : 1e5,
    basis: sub.measured ? 'measured' : 'extrapolated',
    source: sub.source,
    reason: `Substance '${substanceId}' reflects ${(reflected * 100).toFixed(1)}%, transmits/spreads ${(totTrans * 100).toFixed(1)}% and swallows ${(swallowed * 100).toFixed(1)}% in '${band.id}'`,
  });
}

export function engineSubstanceThermalGives(
  substanceId: string,
  temperatureK: number,
  areaM2: number,
  moment: Moment,
  band: SpectralBand,
  thicknessM = 0,
): Result<GivesReading, LightFault> {
  if (!hasSubstance(substanceId)) {
    return failed({ kind: 'unknown-target', address: `substance:${substanceId}`, missing: `substance '${substanceId}'` });
  }
  const sub = SUBSTANCES[substance(substanceId)]!;
  const thermal = integrateBandWatts(band, nuHz => {
    const eps = substancePartitionAtNu(sub, nuHz, thicknessM).swallowed;
    return areaM2 * Math.PI * eps * planckRadianceSiWPerM2SrHz(nuHz, temperatureK);
  });
  const parts: EmissionPart[] =
    thermal.watts > 0
      ? [
          {
            name: `Thermal emission of ${substanceId}`,
            family: 'ground',
            mechanism: 'Kirchhoff thermal emission from engine substance spectrum',
            direction: 'hemisphere',
            watts: thermal.watts,
            temperatureK,
            basis: sub.measured ? 'measured' : 'theory',
            source: sub.source,
          },
        ]
      : [];
  return buildGivesReading({
    address: `substance:${substanceId}`,
    family: 'ground',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because substance '${substanceId}' at ${Math.round(temperatureK)} K emits zero photons in '${band.id}'`,
  });
}

export interface RecipeHeatPattern {
  readonly crackShare?: number;
  readonly crackTemperatureK?: number;
  readonly crackSubstanceId?: string;
  readonly normal?: readonly [number, number, number];
}

export function recipeHeatEmission(
  recipe: Pick<SurfaceRecipe, 'sub' | 'share' | 'thickM'>,
  temperatureK: number,
  areaM2: number,
  address: string,
  moment: Moment,
  pattern: RecipeHeatPattern = {},
): MatterEmission {
  const crackShare = Math.min(1, Math.max(0, pattern.crackShare ?? 0));
  const baseScale = 1 - crackShare;
  const surfaces: SurfaceLayer[] = [];

  const parts: { readonly sub: Substance; readonly share: number }[] = [];
  let shareSum = 0;
  for (let i = 0; i < recipe.sub.length; i++) {
    const row = recipe.sub[i]!;
    const share = recipe.share[i] ?? 0;
    const sub = row === NONE ? undefined : SUBSTANCES[row];
    if (!sub || !(share > 0)) continue;
    parts.push({ sub, share });
    shareSum += share;
  }

  for (const { sub, share } of parts) {
    const normalized = shareSum > 0 ? (share / shareSum) * baseScale : 0;
    if (!(normalized > 0)) continue;
    surfaces.push({
      name: `${sub.id} patterned surface`,
      mechanism: 'Kirchhoff thermal emission from patterned surface substance',
      areaShare: normalized,
      temperatureK,
      optics: { form: 'substance', substanceId: sub.id, thicknessM: recipe.thickM > 0 ? recipe.thickM : undefined },
      basis: sub.measured ? 'measured' : 'extrapolated',
      source: sub.source,
    });
  }

  if (crackShare > 0) {
    const hotSub = pattern.crackSubstanceId ?? 'basalt';
    const crackMaterial = hasSubstance(hotSub) ? SUBSTANCES[substance(hotSub)] : undefined;
    const opticalBasis = crackMaterial?.measured ? 'Measured' : 'Extrapolated';
    const opticalSource = crackMaterial ? `${opticalBasis} ${hotSub} optics (${crackMaterial.source}).`
      : `No optical record for ${hotSub}.`;
    const temperatureSource = pattern.crackTemperatureK === undefined
      ? 'Temperature inherited from the patterned surface.' : 'Pattern crack temperature input.';
    surfaces.push({
      name: `Hot pattern cracks (${hotSub})`,
      mechanism: 'Kirchhoff thermal emission from crack substance',
      areaShare: crackShare,
      temperatureK: pattern.crackTemperatureK ?? temperatureK,
      optics: { form: 'substance', substanceId: hotSub },
      basis: 'extrapolated',
      source: `${opticalSource} ${temperatureSource}`,
    });
  }

  const record: EmitterRecord = {
    id: address,
    address,
    family: 'ground',
    areaM2: Math.max(0, areaM2),
    shape: { form: 'surface', ...(pattern.normal && { normal: pattern.normal }) },
    surfaces,
    source: 'core/physics/matter/substances + engine/simulate/matter/patterns.ts',
  };
  return matterEmissionOf(record, moment);
}

export { carriedLampGives } from './photometry';
