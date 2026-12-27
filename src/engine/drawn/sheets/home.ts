import type { Params } from '../lines/params';

export interface LensHome {
  /** inclination, degrees */
  incl: number;
  /** azimuth (orbit about the axis), degrees */
  az: number;
  w: number;
}

export function lensHomeOf(P: Pick<Params, 'incl' | 'az' | 'winding'>): LensHome {
  return { incl: P.incl, az: P.az || 0, w: P.winding };
}
