import { dot, scale, type Vector3 } from '../../math/vec';
import { each } from '../../math/geometry/components';
import type { Metres, Radians, UnitInterval } from '../../units';

// source: Lambert (1760), the light of an evenly white ball at the angle between its sun and the eye, over that of the full ball
export const phaseShare = (angle: Radians): UnitInterval => (Math.sin(angle) + (Math.PI - angle) * Math.cos(angle)) / Math.PI;

export interface SunOnBall { readonly toward: Vector3; readonly share: UnitInterval }
export interface LitBall {
  // what an even source with the same light towards the eye would give in all
  readonly watts: Vector3;
  readonly ownWm2Sr: Vector3;
  readonly suns: readonly { readonly toward: Vector3; readonly sentWm2Sr: Vector3 }[];
}

// source: a Lambert ball that sends back W of its sun's light in all gives 2 W / 3 pi a steradian when full, and W / (pi R)^2 a square metre and steradian where the sun stands overhead; its own heat leaves W / 4 (pi R)^2 everywhere
export function litBall(ownW: Vector3, reflectedW: Vector3, radiusM: Metres, suns: readonly SunOnBall[], towardEye: Vector3): LitBall {
  const perArea = 1 / (Math.PI * radiusM) ** 2, full = 8 / 3;
  const phase = suns.reduce((sum, { toward, share }) => sum + share * phaseShare(Math.acos(Math.min(1, Math.max(-1, dot(toward, towardEye))))), 0);
  return {
    watts: each(c => ownW[c]! + full * phase * reflectedW[c]!), ownWm2Sr: scale(ownW, perArea / 4),
    suns: suns.map(({ toward, share }) => ({ toward, sentWm2Sr: scale(reflectedW, share * perArea) })),
  };
}
