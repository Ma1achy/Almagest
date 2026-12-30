import { positivePower } from '../../../../core/math/det';

export type BedKind = 'dune' | 'pool-riffle' | 'plane' | 'step-pool' | 'cascade';

export interface Hydraulics {
  readonly dischargeM3S: number;
  readonly slope: number;
  readonly d84M: number;
  readonly widthM: number;
  readonly depthM: number;
  readonly speedMS: number;
  readonly dragMS: number;
  readonly froude: number;
  readonly bed: BedKind;
}

// source: Ferguson 2007, mean speed over drag speed with a1 6.5 and a2 2.5.
export const ferguson = (depthOverStone: number): number =>
  6.5 * 2.5 * depthOverStone / Math.sqrt(6.5 * 6.5 + 2.5 * 2.5 * positivePower(Math.max(depthOverStone, 1e-6), 5 / 3));

export const flowSpeedMS = (depthM: number, slope: number, d84M: number, gravityMS2: number): number =>
  Math.sqrt(gravityMS2 * depthM * slope) * ferguson(depthM / d84M);

// source: Leopold and Maddock 1953 (width as the root of the flow); Parker and others 2007 (g^-0.23).
export const bankfullWidthM = (dischargeM3S: number, gravityMS2: number): number =>
  4 * Math.sqrt(dischargeM3S) * positivePower(gravityMS2 / 9.81, -0.23);

// source: Montgomery and Buffington 1997, limits as recalled in cloud/rivers-lakes hydro.rs.
export const bedKind = (slope: number, d84M: number): BedKind =>
  slope > 0.065 ? 'cascade' : slope > 0.03 ? 'step-pool' : slope > 0.015 ? 'plane' : d84M > 0.004 ? 'pool-riffle' : 'dune';

export function hydraulicsOf(dischargeM3S: number, slope: number, d84M: number, gravityMS2: number, widthM = bankfullWidthM(dischargeM3S, gravityMS2)): Hydraulics {
  const fall = Math.max(slope, 1e-6);
  let low = 1e-4, high = 60;
  for (let i = 0; i < 50; i++) {
    const middle = 0.5 * (low + high);
    if (widthM * middle * flowSpeedMS(middle, fall, d84M, gravityMS2) < dischargeM3S) low = middle;
    else high = middle;
  }
  const depthM = 0.5 * (low + high), speedMS = dischargeM3S / (widthM * depthM);
  return { dischargeM3S, slope: fall, d84M, widthM, depthM, speedMS, dragMS: Math.sqrt(gravityMS2 * depthM * fall), froude: speedMS / Math.sqrt(gravityMS2 * depthM), bed: bedKind(fall, d84M) };
}

// source: Shields criterion, number 0.045; excess is the density of the stone over that of the liquid, less one.
export const movedStoneM = (flow: Hydraulics, excess: number): number => flow.depthM * flow.slope / (0.045 * excess);

// source: Leopold and Wolman 1957, braiding above S = 0.012 Q^-0.44.
export const braids = (flow: Hydraulics): boolean => flow.slope > 0.012 * positivePower(flow.dischargeM3S, -0.44);
