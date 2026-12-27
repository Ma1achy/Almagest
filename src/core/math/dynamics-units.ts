// Keep dynamics in kpc, solar masses and km/s until the scene boundary.
export const G = 4.30091e-6;
export const H0 = 0.0677; // source: Planck, km/s/kpc
export const KPC_METRES = 3.085677581491367e19;
export const MYR_PER_KPC_PER_KMS = KPC_METRES / (1000 * 31557600e6);
export const SCENE_RD = 0.55;
export const MIN_VOLUME_SIGMA = 0.008;

export function kpcPerUnit(rd: number): number {
  return rd / SCENE_RD;
}

export const DUST_RD_RATIO = 1.25 / SCENE_RD;
export const LOCAL_DUST_RD_RATIO = 1.08 / SCENE_RD;
export const GAS_RD_RATIO = 1.7;
