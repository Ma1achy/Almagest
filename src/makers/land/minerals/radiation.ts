import { radiationUmK } from '../../../core/physics/light/planck';
import { clamp } from '../terrain/noise';

export interface RadiationInput {
  readonly pressurePa: number;
  readonly gravityMs2: number;
  readonly o2Share: number;
  readonly dipoleSurfaceT: number;
  readonly magneticLatRad: number;
  readonly windDensityCm3: number;
  readonly starFluxWm2: number;
  readonly starTemperatureK: number;
  readonly starAgeGyr: number;
  readonly hostGiantDipoleT?: number;
  readonly hostOrbitRadii?: number;
  readonly hostBeltDoseSvYr?: number;
  readonly rockKShare: number;
  readonly rockThPpm: number;
  readonly rockUPpm: number;
  readonly ageGyr: number;
}

export interface RadiationEnvironment {
  readonly totalSvYr: number;
  readonly gcrSvYr: number;
  readonly particleSvYr: number;
  readonly radiogenicSvYr: number;
  readonly uvWm2: number;
  readonly columnGCm2: number;
  readonly hazard: 'low' | 'moderate' | 'high' | 'extreme';
}

// source: Planck law spectral fraction in 200-400 nm UV band by 8-point midpoint quadrature
function planckUvFraction(temperatureK: number): number {
  const safeT = clamp(temperatureK, 1500, 40000);
  const c2 = radiationUmK * 1e-6;
  const stefanFactor = (Math.PI ** 4) / 15;
  let uvIntegral = 0;
  const steps = 8;
  const loUm = 0.20;
  const hiUm = 0.40;
  const dUm = (hiUm - loUm) / steps;
  for (let i = 0; i < steps; i++) {
    const lambdaM = (loUm + (i + 0.5) * dUm) * 1e-6;
    const x = c2 / (lambdaM * safeT);
    if (x < 60) {
      const dx = (c2 / safeT) * (dUm * 1e-6) / (lambdaM * lambdaM);
      uvIntegral += (x * x * x / Math.expm1(x)) * dx;
    }
  }
  return clamp(uvIntegral / stefanFactor, 0, 0.85);
}

// source: Matthiä et al. (2013) GCR unshielded ~0.48 Sv/yr; Pfotzer atmospheric cascade ~100 g/cm2;
// source: UNSCEAR (2000) terrestrial gamma dose coefficients for K, Th, U; Europa magnetospheric belt ~1970 Sv/yr.
export function radiationAtPlace(input: RadiationInput): RadiationEnvironment {
  const safeG = Math.max(input.gravityMs2, 0.001);
  const columnGCm2 = Math.max(0, input.pressurePa / safeG) * 0.1;
  const cosLat = Math.cos(clamp(input.magneticLatRad, -Math.PI / 2, Math.PI / 2));
  const cos4 = cosLat * cosLat * cosLat * cosLat;
  const dipoleT = Math.max(0, input.dipoleSurfaceT);

  const windRatio = Math.max(0, input.windDensityCm3) / 6.5;
  const helioModulation = 1 / (1 + 0.08 * windRatio ** 0.35);
  const gcrMagneticShield = 1 / (1 + 2.2 * (dipoleT / 3e-5) * cos4);
  const gcrAtm = (1 + 2.2 * (columnGCm2 / 100) * Math.exp(-columnGCm2 / 100)) * Math.exp(-columnGCm2 / 135);
  const gcrSvYr = 0.48 * helioModulation * gcrMagneticShield * gcrAtm;

  const youngStar = (4.6 / Math.max(input.starAgeGyr, 0.05)) ** 1.1;
  const sepMagneticShield = Math.exp(-8 * (dipoleT / 3e-5) * cos4);
  const sepAtm = Math.exp(-columnGCm2 / 22);
  const sepSvYr = 0.14 * windRatio * Math.min(40, youngStar) * sepMagneticShield * sepAtm;

  const hostB = Math.max(0, input.hostGiantDipoleT ?? 0);
  const hostR = input.hostOrbitRadii ?? 0;
  const beltSvYr = input.hostBeltDoseSvYr !== undefined
    ? Math.max(0, input.hostBeltDoseSvYr) * Math.exp(-columnGCm2 / 15) * gcrMagneticShield
    : hostB > 0 && hostR > 0
      ? 1970 * (hostB / 4.2e-4) * (9.4 / Math.max(hostR, 1.5)) ** 4 * Math.exp(-columnGCm2 / 15) * gcrMagneticShield
      : 0;
  const particleSvYr = sepSvYr + beltSvYr;

  // source: UNSCEAR (2000) Table 5 absorbed dose rates: 13.2 nGy/h per %K, 5.48 per ppm Th, 12.6 per ppm U;
  // source: K-40 half-life 1.248 Gyr boosts ancient potassium dose relative to 4.5 Gyr modern calibration.
  const k40Boost = 2 ** ((4.5 - Math.max(0, input.ageGyr)) / 1.248);
  const kPct = Math.max(0, input.rockKShare) * 100;
  const radiogenicSvYr = (
    kPct * 1.156e-4 * clamp(k40Boost, 0.1, 20)
    + Math.max(0, input.rockThPpm) * 4.80e-5
    + Math.max(0, input.rockUPpm) * 1.104e-4
  );

  const topUvWm2 = Math.max(0, input.starFluxWm2) * planckUvFraction(input.starTemperatureK);
  const ozoneTau = 2.8 * (Math.max(0, input.o2Share) / 0.21) ** 0.5 * Math.min(2, input.pressurePa / 1e5);
  const rayleighTau = 0.35 * (columnGCm2 / 1033);
  const uvWm2 = topUvWm2 * (0.65 * Math.exp(-rayleighTau - 0.15 * ozoneTau) + 0.35 * Math.exp(-rayleighTau - 3.5 * ozoneTau));

  const totalSvYr = gcrSvYr + particleSvYr + radiogenicSvYr;
  const hazard: RadiationEnvironment['hazard'] = totalSvYr < 0.01
    ? 'low'
    : totalSvYr < 0.25
      ? 'moderate'
      : totalSvYr < 5
        ? 'high'
        : 'extreme';

  return { totalSvYr, gcrSvYr, particleSvYr, radiogenicSvYr, uvWm2, columnGCm2, hazard };
}
