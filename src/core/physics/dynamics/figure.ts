import * as det from '../../math/det';

const MOST_FLATTENING = 0.46;

// source: Maclaurin's spheroid of even density (Chandrasekhar 1969, Ellipsoidal Figures of Equilibrium, chapter 5, from memory), its spin as ω² R³ / GM with the radius R of the ball of the same volume
function spinOfEven(flattening: number): number {
  const c = 1 - flattening, e2 = 1 - c * c, e = Math.sqrt(e2);
  if (e < 0.05) return 0.4 * e2;
  return 1.5 * (c * (3 - 2 * e2) * det.atan2(e, c) / (e2 * e) - 3 * c * c / e2);
}

// source: Clairaut's first order gives a body of any layers 1 / (1 + η / 2) of the flattening of an even one, with Radau's η at its surface; OURS, that share is taken of the spin and the even body's own law does the rest, so that even bodies come out exactly
export function spunFlattening(spinShare: number, evenShare: number): number {
  const spin = spinShare * evenShare;
  if (!(spin > 0)) return 0;
  let low = 0, high = MOST_FLATTENING;
  if (spin >= spinOfEven(high)) return high;
  for (let n = 0; n < 40; n++) {
    const middle = (low + high) / 2;
    if (spinOfEven(middle) < spin) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

// source: Murray & Dermott 1999 Solar System Dynamics eq. 4.101, Darwin and Radau: 1 + η / 2 = (1 + λ²) / 2 with λ = 5 (1 - 3 C / 2) / 2
export function evenShareOf(momentOfInertiaFactor: number): number {
  const lambda = 2.5 * (1 - 1.5 * momentOfInertiaFactor);
  return 2 / (1 + lambda * lambda);
}

export const equatorRadiusM = (meanRadiusM: number, flattening: number): number => meanRadiusM / det.cbrt(1 - flattening);
export const meanRadiusM = (equatorRadiusM: number, flattening: number): number => equatorRadiusM * det.cbrt(1 - flattening);

// source: Clairaut's equation for Radau's η, r dη/dr = 6 (1 - (ρ / ρm) (1 + η)) + η (1 - η), ρm the mean density below r
export function evenShareOfLayers({ count, radiusM, densityKgM3, enclosedMassKg }: {
  readonly count: number; readonly radiusM: Float64Array; readonly densityKgM3: Float64Array; readonly enclosedMassKg: Float64Array;
}): number {
  const STEPS = 4;
  let eta = 0;
  for (let i = 1; i < count - 1; i++) {
    const from = radiusM[i]!, wide = radiusM[i + 1]! - from;
    const steepness = (share: number, at: number) => {
      const r = from + share * wide, mass = enclosedMassKg[i]! + share * (enclosedMassKg[i + 1]! - enclosedMassKg[i]!);
      const ratio = Math.min(1, (densityKgM3[i]! + share * (densityKgM3[i + 1]! - densityKgM3[i]!)) * 4 * Math.PI * r * r * r / (3 * mass));
      return (6 * (1 - ratio * (1 + at)) + at * (1 - at)) / r;
    };
    for (let k = 0; k < STEPS; k++) {
      const half = eta + wide / STEPS / 2 * steepness(k / STEPS, eta);
      eta += wide / STEPS * steepness((k + 0.5) / STEPS, half);
    }
  }
  return 1 / (1 + Math.max(0, eta) / 2);
}
