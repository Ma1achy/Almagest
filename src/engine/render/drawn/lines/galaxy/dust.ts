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

const f = Math.fround;

export function dustTau(x: number, y: number, z: number, cosI: number, dust: number): number {
  if (dust <= 0) return 0;
  const zd = f(0.06);
  const R = f(Math.sqrt(f(f(x * x) + f(y * y))));
  if (R > f(3.2)) return 0;
  let t1: number;
  let t2: number;
  if (Math.abs(cosI) < f(1e-3)) {
    if (Math.abs(z) > zd) return 0;
    t1 = 0;
    t2 = 6;
  } else {
    t1 = f(f(-zd - z) / cosI);
    t2 = f(f(zd - z) / cosI);
    if (t1 > t2) [t1, t2] = [t2, t1];
  }
  t1 = Math.max(t1, 0);
  t2 = Math.min(t2, 6);
  return f(f(f(dust * 9) * Math.max(0, f(t2 - t1))) * f(Math.exp(f(-R / f(1.6)))));
}
