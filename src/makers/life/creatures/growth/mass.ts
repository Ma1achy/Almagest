import { pow } from '../../../../core/math/det';
import type { SpeciesRecord, WorldLimitsInput } from './types';

// source: src/makers/life/fauna/aloft/place.ts, HIDE: skins of a leaf's thickness and of a hide's, and what else a float carries as a share of its skin
const LEAF_KG_M2 = 0.07;
const HIDE_KG_M2 = 0.85;
const HIDE_FROM_KG = 80;
const FLOAT_LOAD = 1.8;
export const floatSkinKgM2 = (massKg: number): number => (massKg > HIDE_FROM_KG ? HIDE_KG_M2 : LEAF_KG_M2) * FLOAT_LOAD;
export const floatMassKg = (skinM2: number): number => skinM2 * floatSkinKgM2(skinM2 * LEAF_KG_M2 * FLOAT_LOAD);

export function maxFlierMassForAirKg(gravityMS2: number, airDensityKgM3: number): number {
  if (airDensityKgM3 <= 0.02 || gravityMS2 <= 0) return 0;
  // source: Pennycuick 2008, Modelling the Flying Bird: power to fly over power to hand falls with mass, pull^3 and thin air; Witton and Habib 2010, PLoS ONE 5:e13982: 200 to 250 kg flew on Earth
  const gShare = gravityMS2 / 9.81;
  const rhoShare = airDensityKgM3 / 1.225;
  return 250 * rhoShare * pow(Math.max(0.08, gShare), -2.4);
}

// source: src/makers/life/fauna/aloft/air.ts, fly: a glider sinks at its speed over 12; it stays up without muscle where the air rises faster
const GLIDE = 12;
const soaringKg = ({ gravityMS2, airDensityKgM3, risingMS = 0 }: WorldLimitsInput, wingM2: number): number => (
  airDensityKgM3 * wingM2 * (risingMS * GLIDE) ** 2 / (2 * gravityMS2)
);
export const mostFlierKg = (world: WorldLimitsInput, wingM2: number): number => (
  Math.max(maxFlierMassForAirKg(world.gravityMS2, world.airDensityKgM3), soaringKg(world, wingM2))
);

export function maxFoodMassForWorldKg(
  foodYieldKgKm2Yr: number,
  trophic: SpeciesRecord['trophic'],
  buoyant = false,
): number {
  if (foodYieldKgKm2Yr <= 0) return 0;
  // source: Burness et al. 2001 PNAS 98(25):14518-14523 trophic territory ceiling & Lindeman 1942 ~10% trophic transfer efficiency; pelagic/cloud filter volumes harvest ~45x planar territory
  const trophicEfficiency = trophic === 'carnivore' ? 0.11 : trophic === 'omnivore' ? 0.35 : 1.0;
  const volumeHarvestGain = buoyant ? 45 : 1;
  const foodShare = (foodYieldKgKm2Yr * trophicEfficiency * volumeHarvestGain) / 450000;
  return 42000 * pow(Math.max(0.0001, foodShare), 1.1);
}
