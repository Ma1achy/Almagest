import { atan2, pow, turn, whole } from '../../../core/math/det';

// source: Tremaine, Touma & Namouni 2009, AJ 137, 3706, r_L^5 = J2 R² a³ M/M_star and the equilibrium of the two torques.
export function laplaceRadiusM(radiusM: number, j2: number, starDistanceM: number, massRatio: number): number {
  return radiusM * pow(j2 * whole(starDistanceM / radiusM, 3) * massRatio, 0.2);
}

export function laplaceTiltRad(ringRadiusM: number, balanceRadiusM: number, obliquityRad: number): number {
  const relative = ringRadiusM / balanceRadiusM;
  const equator = whole(Math.min(1, 1 / relative), 5);
  const stellar = 0.5 * whole(Math.min(1, relative), 5);
  const obliquity = turn(obliquityRad / Math.PI);
  return 0.5 * atan2(stellar * obliquity.s, equator + stellar * obliquity.c);
}
