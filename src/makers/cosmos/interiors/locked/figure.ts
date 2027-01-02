import * as det from '../../../../core/math/det';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import { evenShareOf } from '../../../../core/physics/dynamics/figure';
import type { InsideProfile } from '../records';

export interface Figure { readonly faceM: number; readonly sideM: number; readonly poleM: number; readonly love: number }

// source: Murray & Dermott 1999, Solar System Dynamics, sections 4.6 and 4.11: a body that turns once a round is a = R (1 + 7 q h / 6), b = R (1 - q h / 3), c = R (1 - 5 q h / 6),
// with q = ω² R³ / GM and h from the moment of inertia by Darwin and Radau, h = 5 / (1 + λ²), λ = 5 (1 - 3 C / 2) / 2.
export function tidalFigure(inside: InsideProfile): Figure {
  const radiusM = inside.shape.meanRadiusM, omega = 2 * Math.PI / Math.abs(inside.spinPeriodS);
  const q = omega * omega * det.whole(radiusM, 3) / (G * inside.massKg);
  const love = 2.5 * evenShareOf(inside.shape.momentOfInertiaFactor), qh = q * love;
  return { faceM: radiusM * 7 * qh / 6, sideM: -radiusM * qh / 3, poleM: -radiusM * 5 * qh / 6, love };
}
