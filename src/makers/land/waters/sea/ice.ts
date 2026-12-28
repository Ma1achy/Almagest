import { hash4, noise, sat, smooth } from '../../terrain-processes/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { freezingWarmthK, type LiquidRecord } from '../liquids';

export interface IceReading {
  readonly thicknessM: number;
  readonly coverShare: number;
  readonly floeShare: number;
  readonly pancakeShare: number;
  readonly greaseShare: number;
  readonly freeboardM: number;
  readonly slushShare: number;
  readonly shortWaveCalmShare: number;
  readonly lightTransmissionShare: number;
}

const NO_ICE: IceReading = {
  thicknessM: 0,
  coverShare: 0,
  floeShare: 0,
  pancakeShare: 0,
  greaseShare: 0,
  freeboardM: 0,
  slushShare: 0,
  shortWaveCalmShare: 1,
  lightTransmissionShare: 1,
};

// source: Stefan sea-ice equilibrium thickness k_ice * (T_freeze - T_surf) / Q_flux with k_ice = 2.1 W/(m K), and src/makers/sea/core/src/ice.rs at 0736bba73 floes/pancakes/grease
export function iceAt(
  liquid: LiquidRecord,
  dir: Vector3,
  radiusM: number,
  surfaceWarmthK: number,
  saltGKg: number,
  geothermalAndTidalHeatWm2: number,
  windSpeedMS: number,
  waterDepthM: number,
  pressurePa: number,
  seed: number,
  footprintM: number,
): IceReading {
  if (waterDepthM <= 0 || liquid.kind === 'lava') return NO_ICE;
  const freezeK = freezingWarmthK(liquid, saltGKg);
  const vacuumShell = liquid.kind !== 'methane' && pressurePa < liquid.triplePressurePa;
  const underCoolingK = freezeK - surfaceWarmthK;
  if (!vacuumShell && underCoolingK <= -1.2) return NO_ICE;

  const coldExcessK = vacuumShell ? Math.max(25, freezeK - Math.min(surfaceWarmthK, 240)) : Math.max(0, underCoolingK + 1.2);
  const oceanFluxWm2 = vacuumShell
    ? Math.max(0.015, geothermalAndTidalHeatWm2)
    : Math.max(1.8, 3.5 + 0.35 * windSpeedMS + geothermalAndTidalHeatWm2);
  const rawThicknessM = 2.1 * coldExcessK / oceanFluxWm2;
  const thicknessM = Math.min(waterDepthM * 0.92, vacuumShell ? Math.max(1.5, rawThicknessM) : rawThicknessM);
  if (thicknessM <= 1e-3) return NO_ICE;

  const macroNoise = 0.16 * noise(dir[0] * 14, dir[1] * 14, dir[2] * 14, seed + 901)
    + 0.08 * noise(dir[0] * 43, dir[1] * 43, dir[2] * 43, seed + 902);
  const totalCover = vacuumShell ? 1 : sat(smooth(0.0, 2.8, coldExcessK + 1.4 * macroNoise));
  const floeShare = vacuumShell ? 1 : sat(smooth(0.18, 0.75, thicknessM) * totalCover);
  const openAfterFloes = 1 - floeShare;
  const waveStir = smooth(1.0, 7.0, windSpeedMS);
  const pancakeShare = vacuumShell ? 0 : sat(openAfterFloes * smooth(0.03, 0.25, thicknessM) * (0.35 + 0.65 * waveStir));
  const greaseShare = vacuumShell ? 0 : sat((1 - floeShare - pancakeShare) * smooth(0.005, 0.08, thicknessM));

  let localCover = floeShare + 0.85 * pancakeShare + 0.4 * greaseShare;
  if (!vacuumShell && footprintM < 120 && floeShare < 0.98) {
    const scaleM = Math.max(12, 65 * floeShare + 8);
    const freq = Math.min(radiusM / scaleM, 25000);
    const leadPattern = noise(dir[0] * freq, dir[1] * freq, dir[2] * freq, seed + 911);
    const detail = smooth(120, 15, footprintM);
    const leadShift = 0.28 * detail * leadPattern * (1 - floeShare);
    localCover = sat(localCover + leadShift);
  }

  // source: Archimedes ice freeboard (1 - rho_ice / rho_water) * h_ice, rho_ice ~ 917 kg/m3 for water ice, ~660 for solid methane (sinks if denser, methane slush/nitrogen-rich crust ~510 kg/m3)
  const iceDensity = liquid.kind === 'methane' ? 515 : 917;
  const freeboardRatio = Math.max(0.02, 1 - iceDensity / Math.max(liquid.baseDensityKgM3, iceDensity + 10));
  const freeboardM = thicknessM * freeboardRatio * localCover;
  const slushShare = greaseShare * (1 - floeShare);

  // source: src/makers/sea/core/src/ice.rs at 0736bba73 Ice::calm and Beer-Lambert sea-ice diffuse attenuation ~ 1.5 m^-1 with surface albedo ~ 0.65
  const shortWaveCalmShare = vacuumShell
    ? 0
    : Math.max(0.03, 1 - 0.96 * smooth(0.0, 0.65, floeShare + 0.8 * pancakeShare + 0.3 * greaseShare));
  const leadLight = 1 - localCover;
  const throughIce = localCover * 0.38 * Math.exp(-1.35 * thicknessM);
  const lightTransmissionShare = sat(leadLight + throughIce);
  void hash4;

  return {
    thicknessM,
    coverShare: sat(localCover),
    floeShare,
    pancakeShare,
    greaseShare,
    freeboardM,
    slushShare,
    shortWaveCalmShare,
    lightTransmissionShare,
  };
}
