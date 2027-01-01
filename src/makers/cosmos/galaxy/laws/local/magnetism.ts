import * as det from '../../../../../core/math/det';
import { protonLIS, electronLIS } from '../../../../../core/physics/light/spectrum/cosmic-rays';
import type { GalaxyLaws } from '../face';
import { clamp } from '../../../../../core/math/vec';
import type { CosmicRayPlaceState, GasPhaseState, MagneticFieldPlaceState } from '../types';

const PROTON_1GEV_LIS = protonLIS(1);
const ELECTRON_1GEV_LIS = electronLIS(1);

export function fieldsAt(input: {
  laws: GalaxyLaws;
  gas: GasPhaseState;
  rdKpc: number;
  rKpc: number;
  heightAboveWarpKpc: number;
  armRidge: number;
  spinSign: number;
  winding: number;
  cosPhi: number;
  sinPhi: number;
}) {
  const { laws, gas, rdKpc, rKpc, heightAboveWarpKpc, armRidge, spinSign, winding, cosPhi, sinPhi } = input;
  // source: Orlando & Strong 2013 MNRAS 436 2127 & Beck 2015 A&ARv 24 4 — Milky Way at R0=8.2 kpc has B_reg=3 uG, B_rand=5 uG, scaling as Sigma_SFR^0.3
  const mwSfrSurf = 1.65 / (Math.PI * det.whole((2 * 2.6), 2));
  const galSfrSurf = Math.max(1e-5, laws.record.causes.sfrMsunPerYr) / (Math.PI * det.whole((2 * rdKpc), 2));
  const bScale = clamp(det.pow((galSfrSurf / mwSfrSurf), 0.3), 0.12, 4.5);
  const rRegScale = Math.max(4, 5.5 * rdKpc);
  const rRandScale = Math.max(5, 8.5 * rdKpc);
  const regularMicroG =
    3.0 *
    bScale *
    det.exp((8.2 * (rdKpc / 2.6) - rKpc) / rRegScale) *
    det.exp(-Math.abs(heightAboveWarpKpc) / 1.4) *
    (1 + 0.35 * armRidge * laws.record.shape.armStrength);
  const randomMicroG =
    5.0 *
    bScale *
    det.exp((8.2 * (rdKpc / 2.6) - rKpc) / rRandScale) *
    det.exp(-Math.abs(heightAboveWarpKpc) / 3.6) *
    (1 + 0.45 * armRidge);
  const totalMicroG = det.hypot(regularMicroG, randomMicroG);
  const pitchRad = (laws.record.shape.pitchDeg * Math.PI) / 180;
  const bAzimuth = spinSign * det.cos(pitchRad);
  const bRadial = det.sin(pitchRad) * winding;
  const bxMicroG = regularMicroG * (-bAzimuth * sinPhi + bRadial * cosPhi);
  const byMicroG = regularMicroG * (bAzimuth * cosPhi + bRadial * sinPhi);
  const bzMicroG = 0.08 * regularMicroG * det.tanh(heightAboveWarpKpc / 0.8);
  // source: magnetic energy density B^2 / (8 pi) in CGS: (1 uG)^2 / (8 pi) = 3.9789e-14 erg/cm^3 = 0.024834 eV/cm^3
  const magEvCm3 = 0.024834 * totalMicroG * totalMicroG;

  const magneticField: MagneticFieldPlaceState = {
    vectorMicroG: [bxMicroG, byMicroG, bzMicroG],
    regularMicroG,
    randomMicroG,
    totalMicroG,
    energyDensityEvCm3: magEvCm3,
  };

  // source: Strong et al. 2010 ApJ 722 L58 & Bisschoff et al. 2019 ApJ 878 59 — CR diffusion halo H_CR=4 kpc, radial scale ~6 kpc at MW Rd=2.6 kpc
  const crGalScale = clamp(det.pow((galSfrSurf / mwSfrSurf), 0.72), 0.02, 18);
  const r0Scaled = 8.2 * (rdKpc / 2.6);
  const rCrScale = Math.max(2.5, 2.3 * rdKpc);
  const radialCr = det.exp((r0Scaled - Math.max(rKpc, 1.5 * rdKpc)) / rCrScale);
  const haloHeightCrKpc = Math.max(2.5, 4.0 * det.pow((rdKpc / 2.6), 0.5));
  const vertCr = Math.max(0.01, 1 - Math.min(0.99, Math.abs(heightAboveWarpKpc) / (1.35 * haloHeightCrKpc)));
  const fluxScaleSolar = crGalScale * radialCr * vertCr * (1 + 0.25 * armRidge);
  // source: Padovani, Galli & Glassgold 2009 A&A 501 619 primary H2 CR ionisation ~2e-16 s^-1 at Solar LIS, attenuated in dense cores
  const coreShield = 1 / (1 + det.pow((gas.molecularMsunPc3 / 8), 0.35));

  const cosmicRays: CosmicRayPlaceState = {
    fluxScaleSolar,
    energyDensityEvCm3: 0.96 * fluxScaleSolar,
    protonFlux1GevM2SSrGev: PROTON_1GEV_LIS * fluxScaleSolar,
    electronFlux1GevM2SSrGev: ELECTRON_1GEV_LIS * fluxScaleSolar,
    ionisationRatePerS: 2.1e-16 * fluxScaleSolar * coreShield,
  };
  return { magneticField, cosmicRays };
}
