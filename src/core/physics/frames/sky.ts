import * as det from '../../math/det';
import type { Vector3 } from '../../math/vec';

const DEG = Math.PI / 180;
const { sin, cos, tan, atan2, asin } = det;
const wrap = (angleDeg: number) => angleDeg - 360 * Math.floor(angleDeg / 360);
export interface Equatorial { raDeg: number; decDeg: number }

// source: Meeus, Astronomical Algorithms, ch. 22, mean obliquity in degrees
export const obliquity = (T: number) => 23.439291 - .0130042 * T;

export function toEquatorial(e: { lonDeg: number; latDeg: number }, T: number): Equatorial {
  const eps = obliquity(T) * DEG, l = e.lonDeg * DEG, b = e.latDeg * DEG;
  return { raDeg: wrap(atan2(sin(l) * cos(eps) - tan(b) * sin(eps), cos(l)) / DEG), decDeg: asin(sin(b) * cos(eps) + cos(b) * sin(eps) * sin(l)) / DEG };
}
export function toEcliptic(q: Equatorial, T = 0) {
  const eps = obliquity(T) * DEG, a = q.raDeg * DEG, d = q.decDeg * DEG;
  return { lonDeg: wrap(atan2(sin(a) * cos(eps) + tan(d) * sin(eps), cos(a)) / DEG), latDeg: asin(sin(d) * cos(eps) - cos(d) * sin(eps) * sin(a)) / DEG };
}
// source: IAU 1958 galactic frame, equatorial J2000 angles from the Hipparcos convention
export function toGalactic(q: Equatorial) {
  const a = (q.raDeg - 192.85948) * DEG, d = q.decDeg * DEG, p = 27.12825 * DEG;
  return { lDeg: wrap(122.93192 - atan2(cos(d) * sin(a), sin(d) * cos(p) - cos(d) * sin(p) * cos(a)) / DEG), bDeg: asin(sin(d) * sin(p) + cos(d) * cos(p) * cos(a)) / DEG };
}
export function fromGalactic(lDeg: number, bDeg: number): Equatorial {
  const l = (122.93192 - lDeg) * DEG, b = bDeg * DEG, p = 27.12825 * DEG;
  return { raDeg: wrap(192.85948 + atan2(cos(b) * sin(l), sin(b) * cos(p) - cos(b) * sin(p) * cos(l)) / DEG), decDeg: asin(sin(b) * sin(p) + cos(b) * cos(p) * cos(l)) / DEG };
}
export function fromSpherical(lonDeg: number, latDeg: number): Vector3 {
  const lon = lonDeg * DEG, lat = latDeg * DEG;
  return [cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)];
}

export function eclipticVector([x, y, z]: Readonly<Vector3>): Vector3 {
  const angle = obliquity(0) * DEG;
  return [x, cos(angle) * y + sin(angle) * z, -sin(angle) * y + cos(angle) * z];
}

export function galacticDirection(lDeg: number, bDeg: number): [number, number, number] {
  const l = lDeg * Math.PI / 180, b = bDeg * Math.PI / 180;
  return [-cos(b) * cos(l), -cos(b) * sin(l), sin(b)];
}

// source: Meeus, Astronomical Algorithms, ch. 21, IAU 1976 precession
export function precess(q: Equatorial, T: number, inverse = false): Equatorial {
  const z0 = (.6406161 * T + .0000839 * T * T) * DEG, z = (.6406161 * T + .0003041 * T * T) * DEG, th = (.5567530 * T - .0001185 * T * T) * DEG;
  const a = q.raDeg * DEG + (inverse ? -z : z0), d = q.decDeg * DEG, tip = inverse ? -th : th;
  const A = cos(d) * sin(a), B = cos(tip) * cos(d) * cos(a) - sin(tip) * sin(d), C = sin(tip) * cos(d) * cos(a) + cos(tip) * sin(d);
  return { raDeg: wrap((atan2(A, B) + (inverse ? -z0 : z)) / DEG), decDeg: asin(Math.max(-1, Math.min(1, C))) / DEG };
}
// source: Meeus, Astronomical Algorithms, ch. 12, Greenwich mean sidereal time in degrees
export function sidereal(jd: number): number {
  const d = jd - 2451545, T = d / 36525;
  return wrap(280.46061837 + 360.98564736629 * d + .000387933 * T * T);
}

// source: Meeus, Astronomical Algorithms, ch. 21, general precession in longitude from J2000 in degrees.
export const PRECESSION_DEG_PER_JULIAN_CENTURY = 1.396971;
// source: OURS, the squared term was fitted to some centuries about J2000; past twenty of them only the mean turning goes on
const PRECESSION_FIT_CENTURIES = 20;
export const precession = (centuries: number) => PRECESSION_DEG_PER_JULIAN_CENTURY * centuries + .0003086 * Math.min(PRECESSION_FIT_CENTURIES, Math.abs(centuries)) ** 2;
