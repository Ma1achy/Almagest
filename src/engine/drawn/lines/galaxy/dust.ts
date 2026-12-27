import type { Params } from '../params';

export const DUST_SPIRAL = 0.36;
export const DUST_LENTICULAR = DUST_SPIRAL * 0.5;
export const DUST_IRREGULAR = 0.2;
export const DUST_BULGE_SHARE = 0.5;
export const SMOOTH_BULGE = 0.95;

export function isSmooth(P: Params): boolean {
  return P.sersicN > 0 || P.bulge >= SMOOTH_BULGE;
}

export function naturalDust(P: Params): number {
  if (P.subject !== 'galaxy' || isSmooth(P)) return 0;
  const base = P.irr > 0.5 ? DUST_IRREGULAR : P.arms >= 1 ? DUST_SPIRAL : DUST_LENTICULAR;
  return base * (1 - DUST_BULGE_SHARE * Math.min(1, Math.max(0, P.bulge)));
}

export function effectiveDust(P: Params): number {
  return P.dustAuto ? Math.max(P.dust, naturalDust(P)) : P.dust;
}
