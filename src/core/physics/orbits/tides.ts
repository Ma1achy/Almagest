import { conductiveIceM, crustDepthM, interiorVolumes } from '../matter/lid';
import { whole } from '../../math/det';
import { gravityM3KgS2 } from '../constants';
import { kepler3 } from './period';

export interface TidalOrbitInput {
  readonly hostMassKg: number;
  readonly semiMajorAxisM: number;
  readonly eccentricity: number;
}

interface MoonInterior {
  readonly massKg: number;
  readonly radiusM: number;
  readonly waterShare: number;
  readonly ironShare: number;
  readonly surfaceWarmthK: number;
}

// source: Peale, Cassen & Reynolds 1979, synchronous eccentricity tides, divided by surface area.
export function tidalFluxWm2(moon: MoonInterior, orbit: TidalOrbitInput): number {
  const { hostMassKg, semiMajorAxisM, eccentricity } = orbit;
  const { massKg, radiusM, surfaceWarmthK } = moon;
  if (semiMajorAxisM <= radiusM || eccentricity <= 0 || hostMassKg <= 0 || massKg <= 0 || radiusM <= 0) return 0;
  const frequencyRadS = 2 * Math.PI / kepler3(semiMajorAxisM, hostMassKg + massKg);
  const densityKgM3 = massKg / (4 * Math.PI / 3 * whole(radiusM, 3));
  const gravityMS2 = gravityM3KgS2 * massKg / (radiusM * radiusM);
  const forcingWm2 = 10.5 * gravityM3KgS2 * hostMassKg * hostMassKg * whole(radiusM, 3)
    * frequencyRadS * eccentricity * eccentricity / (4 * Math.PI * whole(semiMajorAxisM, 6));

  // source: Murray & Dermott 1999 eq. 4.132. Tobie et al. 2005, effective elastic ice and rock end members.
  const rigidity = (shearPa: number) => 19 * shearPa / (2 * densityKgM3 * gravityMS2 * radiusM);
  const rockShearPa = 35e9;
  const solid = rigidity(rockShearPa);
  const coldWm2 = forcingWm2 * 1.5 / ((1 + solid) * 100);
  const volume = interiorVolumes(moon.ironShare, moon.waterShare);
  if (moon.waterShare > 0 && surfaceWarmthK < 273.15) {
    // source: Choblet et al. 2017, Nature Astronomy 1, 841–847, porous core (20–30% voids).
    // source: Effective weak-core shear 10 MPa is an estimate calibrated to Howett et al. 2011, 15.8 ± 3.1 GW.
    const volumeM3Kg = 1 / densityKgM3;
    const voids = volumeM3Kg > volume.total ? (volumeM3Kg - volume.total) / (volumeM3Kg - volume.water) : 0;
    const shearPa = voids >= 0.2 ? 1e7 : 4e9;
    const oceanWm2 = forcingWm2 * 1.5 / ((1 + rigidity(shearPa)) * 45);
    const waterDepthM = radiusM * (1 - volume.rockTop);
    if (conductiveIceM(surfaceWarmthK, oceanWm2) < waterDepthM) return oceanWm2;
  }

  // source: Fourier conduction through a basalt lid, 3 W/(m K), 1400 K solidus.
  const mantleM = radiusM * (volume.rockTop - volume.core);
  const lidM = crustDepthM(moon.waterShare, mantleM, gravityMS2, coldWm2);
  if (surfaceWarmthK + coldWm2 * lidM / 3 < 1400) return coldWm2;

  // source: Henning, O'Connell & Sasselov 2009 Maxwell loss. Effective partial-melt viscosity 2.5e15 Pa s calibrated to Io (Lainey et al. 2009).
  const maxwell = frequencyRadS * 2.5e15 / rockShearPa;
  const response = (1 + solid) * maxwell;
  return forcingWm2 * 1.5 * solid * maxwell / (1 + response * response);
}

// source: Newtonian quadrupole equilibrium tide, high minus low from P₂(1) − P₂(0).
export function equilibriumRangeM(raisingKg: number, massKg: number, radiusM: number, distanceM: number): number {
  return 1.5 * (raisingKg / massKg) * whole(radiusM / distanceM, 3) * radiusM;
}
