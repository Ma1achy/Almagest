import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';

export interface ShapeSolution {
  readonly meanRadiusM: number;
  readonly equatorialRadiusM: number;
  readonly polarRadiusM: number;
  readonly flattening: number;
  readonly momentOfInertiaFactor: number;
  readonly rotationalParameterQ: number;
}

export interface RadialGrid {
  readonly count: number;
  readonly radiusM: Float64Array;
  readonly densityKgM3: Float64Array;
  readonly enclosedMassKg: Float64Array;
  readonly gravityMs2: Float64Array;
  readonly pressurePa: Float64Array;
  readonly warmthK: Float64Array;
  readonly flowMs: Float64Array;
  readonly nuclearPowerWKg: Float64Array;
  readonly zoneIndex: Uint8Array;
}

export const RADIAL_NODES = 129;

export interface EosSample {
  readonly zeroPressureDensityKgM3: number;
  readonly bulkModulusPa: number;
  readonly polytropicExponent: number;
  readonly zoneIndex: number;
}

export interface HydrostaticSpec {
  readonly massKg: number;
  readonly meanRadiusM: number;
  readonly spinPeriodS: number;
  readonly surfacePressurePa: number;
  readonly yieldStrengthPa: number;
  readonly relaxationIterations: number;
  sampleAt(radiusShare01: number, pressurePa: number): EosSample;
}

export function integrateHydrostaticGrid(spec: HydrostaticSpec): {
  readonly grid: RadialGrid;
  readonly shape: ShapeSolution;
} {
  const count = RADIAL_NODES;
  const radiusM = new Float64Array(count);
  const densityKgM3 = new Float64Array(count);
  const enclosedMassKg = new Float64Array(count);
  const gravityMs2 = new Float64Array(count);
  const pressurePa = new Float64Array(count);
  const warmthK = new Float64Array(count);
  const flowMs = new Float64Array(count);
  const nuclearPowerWKg = new Float64Array(count);
  const zoneIndex = new Uint8Array(count);

  const outerR = spec.meanRadiusM;
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    radiusM[i] = outerR * u;
    pressurePa[i] = spec.surfacePressurePa;
  }

  const iterations = Math.max(1, spec.relaxationIterations);
  for (let step = 0; step < iterations; step++) {
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      const eos = spec.sampleAt(u, pressurePa[i]!);
      zoneIndex[i] = eos.zoneIndex;
      // source: Murnaghan 1944 PNAS 30, 244 isothermal equation of state rho(P) = rho0 * (1 + K' * P / K0)^(1 / K')
      const kPrime = Math.max(1, eos.polytropicExponent);
      const compression = eos.bulkModulusPa > 0
        ? (1 + (kPrime * Math.max(0, pressurePa[i]!)) / eos.bulkModulusPa) ** (1 / kPrime)
        : 1;
      densityKgM3[i] = Math.max(1e-12, eos.zeroPressureDensityKgM3 * compression);
    }

    let rawMass = 0;
    enclosedMassKg[0] = 0;
    for (let i = 0; i < count - 1; i++) {
      const r0 = radiusM[i]!;
      const r1 = radiusM[i + 1]!;
      const shellVolM3 = (4 * Math.PI / 3) * (r1 * r1 * r1 - r0 * r0 * r0);
      const meanRho = 0.5 * (densityKgM3[i]! + densityKgM3[i + 1]!);
      rawMass += shellVolM3 * meanRho;
      enclosedMassKg[i + 1] = rawMass;
    }

    const massScale = rawMass > 0 ? spec.massKg / rawMass : 1;
    for (let i = 0; i < count; i++) {
      densityKgM3[i]! *= massScale;
      enclosedMassKg[i]! *= massScale;
      const r = radiusM[i]!;
      gravityMs2[i] = r > 0 ? (G * enclosedMassKg[i]!) / (r * r) : 0;
    }
    enclosedMassKg[count - 1] = spec.massKg;

    pressurePa[count - 1] = Math.max(0, spec.surfacePressurePa);
    for (let i = count - 2; i >= 0; i--) {
      const dr = radiusM[i + 1]! - radiusM[i]!;
      const grad0 = densityKgM3[i]! * gravityMs2[i]!;
      const grad1 = densityKgM3[i + 1]! * gravityMs2[i + 1]!;
      pressurePa[i] = pressurePa[i + 1]! + 0.5 * (grad0 + grad1) * dr;
    }
  }

  let inertiaIntegral = 0;
  for (let i = 0; i < count - 1; i++) {
    const r0 = radiusM[i]!;
    const r1 = radiusM[i + 1]!;
    const meanRho = 0.5 * (densityKgM3[i]! + densityKgM3[i + 1]!);
    // source: spherical shell axial moment of inertia dI = (8*pi/15) * rho * (r1^5 - r0^5)
    inertiaIntegral += (8 * Math.PI / 15) * meanRho * (r1 ** 5 - r0 ** 5);
  }
  const rawMoi = inertiaIntegral / (spec.massKg * outerR * outerR);
  const momentOfInertiaFactor = Math.min(0.42, Math.max(0.02, rawMoi));

  const absSpinS = Math.abs(spec.spinPeriodS);
  const omegaRadS = absSpinS > 0 && Number.isFinite(absSpinS) ? (2 * Math.PI) / absSpinS : 0;
  // source: Lineweaver & Norman 2010 potato-radius yield suppression when central pressure <= yieldStrengthPa
  const centralP = Math.max(pressurePa[0]!, 1);
  const fluidityShare = spec.yieldStrengthPa > 0
    ? 1 / (1 + (spec.yieldStrengthPa / centralP) ** 2)
    : 1;

  // source: Murray & Dermott 1999 Solar System Dynamics eq. 4.101 Darwin-Radau relation
  const radauLambda = 2.5 * (1 - 1.5 * momentOfInertiaFactor);
  const radauDenom = 2 * (1 + radauLambda * radauLambda);

  let flattening = 0;
  let rotationalParameterQ = 0;
  for (let k = 0; k < 4; k++) {
    const eqR = outerR / Math.cbrt(Math.max(0.2, 1 - flattening));
    rotationalParameterQ = (omegaRadS * omegaRadS * eqR * eqR * eqR) / (G * spec.massKg);
    const fluidFlattening = (5 * rotationalParameterQ) / radauDenom;
    flattening = Math.min(0.48, Math.max(0, fluidFlattening * fluidityShare));
  }

  const equatorialRadiusM = outerR / Math.cbrt(Math.max(0.2, 1 - flattening));
  const polarRadiusM = equatorialRadiusM * (1 - flattening);

  return {
    grid: {
      count,
      radiusM,
      densityKgM3,
      enclosedMassKg,
      gravityMs2,
      pressurePa,
      warmthK,
      flowMs,
      nuclearPowerWKg,
      zoneIndex,
    },
    shape: {
      meanRadiusM: outerR,
      equatorialRadiusM,
      polarRadiusM,
      flattening,
      momentOfInertiaFactor,
      rotationalParameterQ,
    },
  };
}

export function shellMetricsOf(grid: RadialGrid, meanRadiusM: number, totalMassKg: number) {
  const massBetween = (r0: number, r1: number): number => {
    const idx = (r: number) => Math.min(grid.count - 1, Math.max(0, Math.round((r / meanRadiusM) * (grid.count - 1))));
    return Math.max(0, (grid.enclosedMassKg[idx(r1)]! - grid.enclosedMassKg[idx(r0)]!) / totalMassKg);
  };
  const rhoBetween = (r0: number, r1: number): number => {
    const vol = (4 * Math.PI / 3) * (r1 ** 3 - r0 ** 3);
    return (massBetween(r0, r1) * totalMassKg) / Math.max(1, vol);
  };
  return { massBetween, rhoBetween };
}
