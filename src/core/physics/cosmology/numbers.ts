import { lightSpeedKmS } from '../constants';
export interface CosmicNumbers {
  readonly hubbleOver100: number;
  readonly matterShare: number;
  readonly ordinaryMatterShare: number;
  readonly rippleTilt: number;
  readonly rippleStrength: number;
  readonly firstLightKelvin: number;
  readonly neutrinoMassEv: number;
  readonly effectiveNeutrinos: number;
}

// source: Planck Collaboration 2018 VI, table 2, last column. Fixsen 2009, ApJ 707, 916. Astropy Planck18 neutrinos.
export const today: CosmicNumbers = Object.freeze({
  hubbleOver100: 0.6766, matterShare: 0.3111, ordinaryMatterShare: 0.0490,
  rippleTilt: 0.9665, rippleStrength: 0.8102, firstLightKelvin: 2.7255,
  neutrinoMassEv: 0.06, effectiveNeutrinos: 3.046,
});

// source: SI, speed of light in vacuum
export { lightSpeedKmS };

export const { hubbleOver100, matterShare, ordinaryMatterShare, firstLightKelvin } = today;
export const hubbleKmSPerMpc = 100 * hubbleOver100;

// source: tools/studies/objects/cmb/make-tables.py, optical depth one in the last-scattering slab.
export const firstLightRedshift = 1090.6;

// source: 3 H0² / (8 π G), solar masses per cubic Mpc, Planck halo calibration.
export const criticalSolarPerMpc3 = (h: number) => 2.77536627e11 * h * h;
export const meanSolarPerMpc3 = criticalSolarPerMpc3(hubbleOver100) * matterShare;
