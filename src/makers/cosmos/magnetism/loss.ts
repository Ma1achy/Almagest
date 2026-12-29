import { dot as dot3 } from '../../../core/math/vec';
import { protonKg } from '../../../core/physics/constants';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { YEAR_S } from '../../../universe/time/clock';
import { escapedShare } from '../../../universe/systems/air/escape';
import { EARTH_KG, EARTH_M } from '../../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import type { InsideBodyInput } from '../interiors/records';
import { rotateZ } from '../../../core/physics/dynamics/harmonics';
import type {
  AtmosphericWindLoss,
  FieldModel,
  StellarWindSample,
  WorldBubble,
  WorldMineralsDoseHandoff,
} from './records';
import { fieldOnGround } from './sample';
import { integratedWindYouthGyr, windYouth } from './scaling';

const PROTON_KG = protonKg;

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [1, 0, 0];
}


// source: Watson et al. 1981 (src/universe/systems/air/escape.ts) XUV energy-limited loss + Gunell et al. 2018 A&A 614, L3 & Jakosky et al. 2018 MAVEN wind stripping
export function airLossToWind(
  bodyInput: InsideBodyInput,
  worldField: FieldModel,
  wind: StellarWindSample,
  bubble: WorldBubble,
  currentInsolationWm2 = bodyInput.insolationWm2,
): AtmosphericWindLoss {
  const rP = worldField.radiusM;
  const massKg = bodyInput.massKg;
  const surfaceG = (G * massKg) / (rP * rP);
  const vEscMs = Math.sqrt((2 * G * massKg) / rP);

  if (bodyInput.surfacePressurePa <= 0 && bodyInput.gasShare <= 0) {
    return {
      xuvLossKgS: 0,
      windSputteringKgS: 0,
      polarOutflowKgS: 0,
      totalLossKgS: 0,
      magneticProtectionFactor: 1,
      cumulativeLostKg: 0,
      cumulativeLostPa: 0,
      speciesShare: { H: 0, He: 0, C: 0, N: 0, O: 0 },
    };
  }

  const fluxEarth = bodyInput.insolationWm2 / 1361;
  const ageGyr = bodyInput.ageGyr;
  const xuvFractionNow = 1e-3 * (ageGyr <= 0.1 ? 1 : (ageGyr / 0.1) ** -1.23);
  // source: Tian et al. 2008 JGR 113, E05008 CO2/NO IR cooling suppresses hydrodynamic XUV escape in N2/O2/CO2 secondary airs by ~8e-4 vs H2 envelopes
  const secondaryCoolingFactor = bodyInput.gasShare > 1e-3 ? 1 : 8e-4;
  const xuvFluxWm2 = 0.1 * currentInsolationWm2 * xuvFractionNow * secondaryCoolingFactor;
  const xuvLossKgS = (Math.PI * (rP ** 3) * xuvFluxWm2) / (G * massKg);

  const exobaseR = rP * 1.35;
  // source: Jakosky et al. 2018 Icarus 315, 146 MAVEN heavy-ion (O+/CO2+, ~16 m_p) solar-wind charge-exchange & pickup mass-loading (~2-4 kg/s unshielded)
  const windProtonFluxKgM2S = PROTON_KG * wind.protonDensityCm3 * 1e6 * (wind.speedKmS * 1e3);
  const gravityRetentionScale = Math.min(4, (11200 / Math.max(800, vEscMs)) ** 1.4);
  const unshieldedPickupKgS = 0.22 * 16 * Math.PI * exobaseR * exobaseR * windProtonFluxKgM2S * gravityRetentionScale;
  const windSputteringKgS = bubble.shieldKind === 'magnetosphere'
    ? unshieldedPickupKgS * 0.015
    : bubble.shieldKind === 'crustal-umbrellas'
      ? unshieldedPickupKgS * 0.72
      : unshieldedPickupKgS;

  // source: Gunell et al. 2018 polar cap ion outflow scales with open polar cap solid angle
  const polarOutflowKgS = bubble.shieldKind === 'magnetosphere'
    ? unshieldedPickupKgS * 0.35 * Math.min(1, 3 * bubble.openSkyShare)
    : 0;

  const totalLossKgS = xuvLossKgS + windSputteringKgS + polarOutflowKgS;
  const unshieldedTotal = xuvLossKgS + unshieldedPickupKgS;
  const magneticProtectionFactor = unshieldedTotal > 0 ? unshieldedTotal / Math.max(1e-12, totalLossKgS) : 1;

  const cumulativeShare = escapedShare(massKg / EARTH_KG, rP / EARTH_M, fluxEarth, ageGyr);
  const windExposureS = integratedWindYouthGyr(ageGyr) / windYouth(ageGyr) * 1e9 * YEAR_S;
  const windIntegratedKg = (windSputteringKgS + polarOutflowKgS) * windExposureS;
  const xuvIntegratedKg = cumulativeShare * massKg * secondaryCoolingFactor;
  const cumulativeLostKg = xuvIntegratedKg + windIntegratedKg;
  const cumulativeLostPa = (cumulativeLostKg * surfaceG) / (4 * Math.PI * rP * rP);

  const hRich = bodyInput.gasShare > 0.01;
  const speciesShare = hRich
    ? { H: 0.84, He: 0.14, C: 0.006, N: 0.004, O: 0.01 }
    : vEscMs < 7000
      ? { H: 0.28, He: 0.04, C: 0.16, N: 0.14, O: 0.38 }
      : { H: 0.68, He: 0.12, C: 0.04, N: 0.04, O: 0.12 };

  return {
    xuvLossKgS,
    windSputteringKgS,
    polarOutflowKgS,
    totalLossKgS,
    magneticProtectionFactor,
    cumulativeLostKg,
    cumulativeLostPa,
    speciesShare,
  };
}

export function doseHandoffAtPlace(
  worldField: FieldModel,
  wind: StellarWindSample,
  directionOnBody: Vector3,
  hostGiant?: { readonly dipoleSurfaceT: number; readonly orbitRadiusM: number; readonly giantRadiusM: number },
): WorldMineralsDoseHandoff {
  const dir = unit3(directionOnBody);
  const localSample = fieldOnGround(worldField, dir);
  const localSurfaceFieldT = localSample.ok ? localSample.value.magnitudeT : 0;
  const effectiveShieldDipoleT = Math.max(worldField.surfaceEquatorialDipoleT, 0.5 * localSurfaceFieldT);
  const sinMagLat = worldField.surfaceEquatorialDipoleT > 0
    ? Math.max(-1, Math.min(1, dot3(rotateZ(dir, worldField.rotationAngleRad), worldField.dipoleAxis)))
    : 0;

  return {
    dipoleSurfaceT: effectiveShieldDipoleT,
    localSurfaceFieldT,
    magneticLatRad: Math.asin(sinMagLat),
    windDensityCm3: wind.protonDensityCm3,
    ...(hostGiant
      ? {
          hostGiantDipoleT: hostGiant.dipoleSurfaceT,
          hostOrbitRadii: hostGiant.orbitRadiusM / Math.max(1, hostGiant.giantRadiusM),
        }
      : {}),
  };
}
