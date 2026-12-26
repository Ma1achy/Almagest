/**
 * Laws of supernova remnants and wind bubbles (docs/objects/dying-stars.md section 1; tags there).
 * Units: kyr, pc, km/s, H per cm^3, erg/s; E in 1e51 erg.
 */
const PC_CM = 3.0857e18, KMS = 977.8;   // pc per kyr in km/s
/** Core collapses per Msun formed: Kroupa's mass function, 8-100 Msun [M, pop.py]. */
export const CC_PER_MSUN = 0.0105;
/** Stars of 8-100 Msun die between these ages, Myr [U]. */
export const CC_FROM = 3, CC_UNTIL = 40;
/** Type Ia per core collapse in a galaxy like the Milky Way [M]. */
export const IA_PER_CC = 0.2;
/** Share of core collapses outside older cavities, which alone make an optical shell. Published: 6-50 %; the notes use 40-50 %. */
export const OUTSIDE = 0.45;
/** A shock slower than this no longer shows in optical lines [A]. */
export const OPTICAL_KMS = 70;
/** Wolf-Rayet stars per Msun/yr and the share of them with a ring. */
export const WR_PER_SFR = 700, WR_RINGS = 0.31;

/** Shell formation in even gas (Kim & Ostriker 2015). */
export const shellTime = (n: number, E = 1) => 44 * E ** 0.22 * n ** -0.55;
export const shellRadius = (n: number, E = 1) => 22.6 * E ** 0.29 * n ** -0.42;
const ejecta = (E: number, M: number) => Math.sqrt(10 * E * 1e51 / (3 * M * 1.989e33)) / 1e5;
/** Mean radius of the blast wave: free expansion joined to Sedov-Taylor, then the snowplough. M: ejecta, Msun. */
export function blastRadius(t: number, n: number, E = 1, M = 1.4): number {
  const ts = shellTime(n, E);
  if (t > ts) return blastRadius(ts, n, E, M) * (t / ts) ** (2 / 7);
  return ((ejecta(E, M) * t / KMS) ** -5 + (5 * (E / n) ** 0.2 * t ** 0.4) ** -5) ** -0.2;
}
export function blastSpeed(t: number, n: number, E = 1, M = 1.4) {
  const h = 1e-3 * t, at = (x: number) => blastRadius(x, n, E, M);
  return t > shellTime(n, E) ? 2 / 7 * at(t) / t * KMS : (at(t) - at(t - h)) / h * KMS;
}
/** Age at which the mean shock falls to OPTICAL_KMS. */
export function opticalUntil(n: number, E = 1) {
  const ts = shellTime(n, E), v = blastSpeed(1.0001 * ts, n, E);
  return v <= OPTICAL_KMS ? ts : ts * (v / OPTICAL_KMS) ** (7 / 5);
}
/** H-beta of a cooling shock into gas of density n at v km/s, erg/s/cm^2 (Dopita & Sutherland 1996). */
export const shockHbeta = (v: number, n: number) => (7.44e-6 * (v / 100) ** 2.41 + (v > 150 ? 9.86e-6 * (v / 100) ** 2.28 : 0)) * n;
export const HA_PER_HB = 3;
/** H-alpha of recombining gas for an ionising photon it takes, erg: 0.45 photons of 3.03e-12 erg, case B at 10^4 K. */
export const HA_PER_PHOTON = 1.37e-12;
/** [O III] 5007 over H-beta: none below about 80 km/s, about 5 once the shock ionises O+ (100-200 km/s) [A]. */
export const shockO3 = (v: number) => { const x = Math.min(1, Math.max(0, (v - 80) / 40)); return 5 * x * x * (3 - 2 * x); };
/** H-alpha of a shock too fast to cool: one photon per five to ten neutral atoms (Heng 2010), 3.03e-12 erg each. */
export const balmerHalpha = (v: number, neutral: number) => 0.15 * neutral * v * 1e5 * 3.03e-12;
const area = (R: number) => 4 * Math.PI * (R * PC_CM) ** 2;

/**
 * Light of an old remnant whose densest directions (share `cover`) have cooled. While the mean front is faster than a
 * cooling shock, only clouds glow: the same pressure drives a slower shock, v ~ n^-1/2, into them.
 */
export function shellLight(R: number, v: number, n: number, cover: number) {
  const slow = Math.min(v, 150), dense = n * (v / slow) ** 2, hb = cover * area(R) * shockHbeta(slow, dense);
  return { ha: HA_PER_HB * hb, o3: shockO3(slow) * hb };
}
export const balmerLight = (R: number, v: number, neutral: number, cover: number) => cover * area(R) * balmerHalpha(v, neutral);
/** Pulsar nebula: radius grows as t^(6/5) from 1.1 pc at 1 kyr (Gaensler & Slane 2006), here to 3 kyr. */
export const pulsarRadius = (t: number) => 1.1 * Math.min(t, 3) ** 1.2;
