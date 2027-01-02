import * as det from '../../../../../../../core/math/det';
import { parsecCm } from '../../../../../../../core/physics/constants';
import { params as p } from '../../../data/params';
import type { Complex } from '../../../../subsystems/local-ism';

export const GAS_MAP_R = 512;
export const GAS_MAP_PHI = 512;
export const CLOUD_ROWS = 4;
// H-alpha per unit star formation, Kennicutt 1998 ARA&A 36 189 (Salpeter
// IMF): 1.26e41 erg/s per Msun/yr.
export const HALPHA_PER_SFR = 1.26e41;
export const HALPHA_UNIT = 1e41;
// Diffuse ionised gas: about half the H-alpha of a star-forming disc
// (Oey+2007 ApJ 661 801, mean 0.59 in SINGG). Its light goes as the square
// of the electrons' density, so it falls by e in a third of a kiloparsec
// while they reach 1 kpc (gas.json digHeight).
export const DIG_FRACTION = .5;
export const DIG_GRID = 64;
export const logVariance = (mach: number) => det.log(1 + det.whole(p.drivingB, 2) * mach * mach);
// source: V-band optical depth at solar dust abundance, 4.88e-22 cm² per H.
export const TAU_PER_H = 4.88e-22 * parsecCm;
export function packClouds<T extends Complex>(clouds: T[]): Float32Array {
  const data = new Float32Array(4 * CLOUD_ROWS * Math.max(1, clouds.length));
  for (const [i, c] of clouds.entries()) {
    const o = 4 * CLOUD_ROWS * i;
    data.set([...c.centre, c.mass], o);
    for (let a = 0; a < 3; a++) data.set([...c.axes[a]!, c.sigma[a]!], o + 4 * (a + 1));
  }
  return data;
}
