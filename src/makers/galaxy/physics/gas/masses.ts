import { params as p } from '../data/params';
import { SCENE_RD } from '../../../../core/math/dynamics-units';

export function interpolate(rows: number[][], x: number) {
  let a = rows[0]!;
  for (const b of rows.slice(1)) {
    if (x <= b[0]!) return a[1]! + (b[1]! - a[1]!) * Math.max(0, x - a[0]!) / (b[0]! - a[0]!);
    a = b;
  }
  return a[1]!;
}

export function gasMasses(stars: number, bulge: number, knots: number, seed: number, quenchRadius = 0) {
  const logM = Math.log10(stars);
  const z = Math.max(-p.zMax, Math.min(p.zMax, (knots - p.knotsRef) / p.knotsSpan));
  const mHIH = stars * 10 ** (interpolate(p.xgassHI, logM) + z * p.hiScatter);
  // Remove the quenched share inside the truncation radius. Taper the
  // early-type prior across the same transition as the G1 halo selection.
  const x = Math.max(0, quenchRadius) / (SCENE_RD * p.lH2OverRd);
  const early = Math.min(1, Math.max(0, (bulge - 0.5) / (p.quenchBulge - 0.5)));
  const quenched = p.quenchedFraction * (1 - (1 - early) * (1 + x) * Math.exp(-x));
  const mH2 = stars * 10 ** (interpolate(p.xcoldH2, logM) + z * p.h2Scatter) * (1 - quenched);
  // Molecular depletion time, yr (Leroy+2013). A scenario with a measured
  // molecular mass and star-formation rate replaces it with mH2 / SFR.
  return { stars, mHIH, mHI: p.helium * mHIH, mH2, seed, depletion: p.depletion as number, measured: false,
    metallicity: undefined as { centre: number; slopePerKpc: number;
      births?: readonly import('../../../../universe/census/returns').BirthStep[] } | undefined };
}

export type GasMasses = ReturnType<typeof gasMasses>;
