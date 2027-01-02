import * as det from '../../math/det';
import { parsecCm } from '../constants';
// source: docs/objects/dying-stars.md §1.
import { HA_PER_PHOTON, KMS, blastRadius, shellTime } from './blast';

export { HA_PER_PHOTON, blastRadius, shellTime };
const PC_CM = parsecCm;
// source: Kroupa IMF 8-100 Msun (pop.py)
export const CC_PER_MSUN = 0.0105;
// source: Lifetimes of 8–100 solar mass stars in Myr [U].
export const CC_FROM = 3, CC_UNTIL = 40;
// source: Milky Way Type Ia / core-collapse rate
export const IA_PER_CC = 0.2;
// source: ESTIMATE, published 6-50% (notes 40-50%)
export const OUTSIDE = 0.45;
// source: ESTIMATE, optical shock floor
export const OPTICAL_KMS = 70;
export const WR_PER_SFR = 700, WR_RINGS = 0.31;

export const shellRadius = (n: number, E = 1) => 22.6 * det.pow(E, 0.29) * det.pow(n, -0.42);
export function blastSpeed(t: number, n: number, E = 1, M = 1.4) {
  const h = 1e-3 * t, at = (x: number) => blastRadius(x, n, E, M);
  return t > shellTime(n, E) ? 2 / 7 * at(t) / t * KMS : (at(t) - at(t - h)) / h * KMS;
}
export function opticalUntil(n: number, E = 1) {
  const ts = shellTime(n, E), v = blastSpeed(1.0001 * ts, n, E);
  return v <= OPTICAL_KMS ? ts : ts * det.pow((v / OPTICAL_KMS), (7 / 5));
}
/** H-beta of a cooling shock into gas of density n at v km/s, erg/s/cm^2 (Dopita & Sutherland 1996). */
export const shockHbeta = (v: number, n: number) => (7.44e-6 * det.pow((v / 100), 2.41) + (v > 150 ? 9.86e-6 * det.pow((v / 100), 2.28) : 0)) * n;
export const HA_PER_HB = 3;
// source: ESTIMATE, shock [O III]/H-beta (v in km/s)
export const shockO3 = (v: number) => { const x = Math.min(1, Math.max(0, (v - 80) / 40)); return 5 * x * x * (3 - 2 * x); };
/** H-alpha of a shock too fast to cool: one photon per five to ten neutral atoms (Heng 2010), 3.03e-12 erg each. */
export const balmerHalpha = (v: number, neutral: number) => 0.15 * neutral * v * 1e5 * 3.03e-12;
const area = (R: number) => 4 * Math.PI * det.whole((R * PC_CM), 2);

export function shellLight(R: number, v: number, n: number, cover: number) {
  const slow = Math.min(v, 150), dense = n * det.whole((v / slow), 2), hb = cover * area(R) * shockHbeta(slow, dense);
  return { ha: HA_PER_HB * hb, o3: shockO3(slow) * hb };
}
export const balmerLight = (R: number, v: number, neutral: number, cover: number) => cover * area(R) * balmerHalpha(v, neutral);
/** Pulsar nebula: radius grows as t^(6/5) from 1.1 pc at 1 kyr (Gaensler & Slane 2006), here to 3 kyr. */
export const pulsarRadius = (t: number) => 1.1 * det.pow(Math.min(t, 3), 1.2);
// source: T = (3/16) mu m_p v^2 / k_B behind a strong shock in ionised gas
export const postShockK = (speedKms: number) => 1.38e5 * det.whole((speedKms / 100), 2);
