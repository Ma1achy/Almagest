import { kiloparsecM } from '../constants';
import { hubbleKmSPerMpc } from '../cosmology/numbers';
type KpcKm2PerS2PerSolarMass = number;
export const G: KpcKm2PerS2PerSolarMass = 4.30091e-6;
export const H0 = hubbleKmSPerMpc / 1000;
export const KPC_METRES = kiloparsecM;
export const MYR_PER_KPC_PER_KMS = KPC_METRES / (1000 * 31557600e6);
export const SCENE_RD = 0.55;
export const MIN_VOLUME_SIGMA = 0.008;

export function kpcPerUnit(rd: number): number {
  return rd / SCENE_RD;
}

export const DUST_RD_RATIO = 1.25 / SCENE_RD;
export const LOCAL_DUST_RD_RATIO = 1.08 / SCENE_RD;
export const GAS_RD_RATIO = 1.7;
