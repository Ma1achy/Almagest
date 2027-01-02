import { ELP_LUNAR } from '../../core/physics/orbits/elp-lunar';
import { sphericalSeriesAt } from '../../core/physics/orbits/spherical-series';
import { elementFitAt, PLANET_ELEMENTS } from '../../core/physics/orbits/planet-elements';
import { precession, sidereal, toEquatorial, type Equatorial } from '../../core/physics/frames/sky';
export { fromGalactic, obliquity, precess, precession, sidereal, toEcliptic, toEquatorial, toGalactic, type Equatorial } from '../../core/physics/frames/sky';
import { astronomicalUnitKm } from '../../core/physics/constants';
import { along, eccentricAnomaly } from '../../core/physics/orbits/ellipse';
import { DEG } from '../light';
import { toUnixMs, type Moment } from '../../universe/time/clock';

type Degrees = number;
type AuOrKm = number;
type JulianCenturies = number;

export interface Place { latDeg: Degrees; lonDeg: Degrees; heightM: number }
export interface Horizontal { altDeg: Degrees; azDeg: Degrees }
export interface Ecliptic { lonDeg: Degrees; latDeg: Degrees; distance: AuOrKm }

const { sin, cos, atan2, asin, hypot } = Math;
export const wrap = (d: number) => ((d % 360) + 360) % 360;
export const half = (d: number) => wrap(d + 180) - 180;
export const julian = (t: Moment) => toUnixMs(t) / 86400000 + 2440587.5;
// source: IERS Delta T (2026, s)
const DELTA_T = 69.2;
export const centuries = (jd: number): JulianCenturies => (jd + DELTA_T / 86400 - 2451545) / 36525;
export function toHorizontal(q: Equatorial, place: Place, jd: number): Horizontal {
  const H = (sidereal(jd) + place.lonDeg - q.raDeg) * DEG, d = q.decDeg * DEG, f = place.latDeg * DEG;
  return { altDeg: asin(sin(f) * sin(d) + cos(f) * cos(d) * cos(H)) / DEG, azDeg: wrap(atan2(-cos(d) * sin(H), sin(d) * cos(f) - cos(d) * cos(H) * sin(f)) / DEG) };
}
export function fromHorizontal(h: Horizontal, place: Place, jd: number): Equatorial {
  const a = h.altDeg * DEG, A = h.azDeg * DEG, f = place.latDeg * DEG;
  const d = asin(sin(f) * sin(a) + cos(f) * cos(a) * cos(A)), H = atan2(-cos(a) * sin(A), sin(a) * cos(f) - cos(a) * cos(A) * sin(f));
  return { raDeg: wrap(sidereal(jd) + place.lonDeg - H / DEG), decDeg: d / DEG };
}
export function between(a: Equatorial, b: Equatorial): Degrees {
  const da = a.decDeg * DEG, db = b.decDeg * DEG, r = (b.raDeg - a.raDeg) * DEG;
  return atan2(hypot(cos(db) * sin(r), cos(da) * sin(db) - sin(da) * cos(db) * cos(r)), sin(da) * sin(db) + cos(da) * cos(db) * cos(r)) / DEG;
}
export const betweenOnSky = (a: Horizontal, b: Horizontal) => between({ raDeg: a.azDeg, decDeg: a.altDeg }, { raDeg: b.azDeg, decDeg: b.altDeg });

export function sun(T: number): Ecliptic {
  const L = 280.46646 + 36000.76983 * T, M = (357.52911 + 35999.05029 * T) * DEG, e = .016708634 - .000042037 * T;
  const C = (1.914602 - .004817 * T) * sin(M) + (.019993 - .000101 * T) * sin(2 * M) + .000289 * sin(3 * M);
  const v = M + C * DEG;
  return { lonDeg: wrap(L + C - .00569 - .00478 * sin((125.04 - 1934.136 * T) * DEG)), latDeg: 0, distance: 1.000001018 * (1 - e * e) / (1 + e * cos(v)) };
}

export function moon(T: number): Ecliptic {
  const place = sphericalSeriesAt(ELP_LUNAR, T);
  return { ...place, lonDeg: wrap(place.lonDeg - .00478 * sin((125.04 - 1934.136 * T) * DEG)) };
}
export const EARTH_KM = 6378.14, MOON_KM = 1737.4, SUN_KM = 695700, AU_KM = astronomicalUnitKm;
export function fromGround(q: Equatorial, km: number, place: Place, jd: number): Equatorial & { km: number } {
  const lst = (sidereal(jd) + place.lonDeg) * DEG, f = place.latDeg * DEG, u = Math.atan(.99664719 * Math.tan(f));
  const rs = .99664719 * sin(u) + place.heightM / 6378140 * sin(f), rc = cos(u) + place.heightM / 6378140 * cos(f), a = q.raDeg * DEG, d = q.decDeg * DEG;
  const x = km * cos(d) * cos(a) - EARTH_KM * rc * cos(lst), y = km * cos(d) * sin(a) - EARTH_KM * rc * sin(lst), z = km * sin(d) - EARTH_KM * rs;
  return { raDeg: wrap(atan2(y, x) / DEG), decDeg: atan2(z, hypot(x, y)) / DEG, km: hypot(x, y, z) };
}

export type PlanetName = Exclude<keyof typeof PLANET_ELEMENTS, 'earth' | 'pluto'>;
export const PLANET_NAMES = Object.keys(PLANET_ELEMENTS).filter(p => p !== 'earth' && p !== 'pluto') as PlanetName[];
export function orbit(a: number, e: number, iDeg: number, nodeDeg: number, argPeriDeg: number, meanDeg: number): [number, number, number] {
  const ellipse = { a, e, inc: iDeg * DEG, node: nodeDeg * DEG, peri: argPeriDeg * DEG };
  return along(ellipse, eccentricAnomaly(half(meanDeg) / 360, e));
}
export function heliocentric(p: keyof typeof PLANET_ELEMENTS, T: number) {
  const [a, e, i, L, peri, node] = elementFitAt(PLANET_ELEMENTS[p], T);
  return orbit(a, e, i, node, peri - node, L - peri);
}
export interface Seen extends Ecliptic { sunAu: number; phaseDeg: number }
export function seen(at: (T: number) => readonly [number, number, number], T: number): Seen {
  const [ex, ey, ez] = heliocentric('earth', T);
  let d = 1, x = 0, y = 0, z = 0, r = 1;
  for (let i = 0; i < 3; i++) { const p = at(T - d * 499.005 / 86400 / 36525); x = p[0] - ex; y = p[1] - ey; z = p[2] - ez; d = hypot(x, y, z); r = hypot(p[0], p[1], p[2]); }
  const s = hypot(ex, ey, ez);
  return { lonDeg: wrap(atan2(y, x) / DEG + precession(T)), latDeg: atan2(z, hypot(x, y)) / DEG, distance: d, sunAu: r, phaseDeg: Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - s * s) / (2 * r * d)))) / DEG };
}
export const planet = (p: PlanetName, T: number) => seen(t => heliocentric(p, t), T);
// source: Explanatory Supplement 1992 (V mag)
export function planetMagnitude(p: PlanetName, s: Seen) {
  const a = s.phaseDeg, far = 5 * Math.log10(s.distance * s.sunAu);
  switch (p) {
    case 'mercury': return -.42 + far + .038 * a - .000273 * a * a + 2e-6 * a ** 3;
    case 'venus': return -4.4 + far + .0009 * a + .000239 * a * a - 6.5e-7 * a ** 3;
    case 'mars': return -1.52 + far + .016 * a;
    case 'jupiter': return -9.4 + far + .005 * a;
    case 'saturn': return -8.88 + far + .044 * a - .7;
    case 'uranus': return -7.19 + far;
    case 'neptune': return -6.87 + far;
  }
}
export function moonFor(place: Place, jd: number) {
  const T = centuries(jd), m = moon(T), s = sun(T), q = toEquatorial(m, T), near = fromGround(q, m.distance, place, jd);
  const apart = between(q, toEquatorial(s, T)) * DEG, r = s.distance * AU_KM;
  const phaseDeg = atan2(r * sin(apart), m.distance - r * cos(apart)) / DEG;
  return { ...toHorizontal(near, place, jd), equatorial: near, phaseDeg, lit: (1 + cos(phaseDeg * DEG)) / 2, km: near.km };
}
export function sunFor(place: Place, jd: number) { const T = centuries(jd), q = toEquatorial(sun(T), T); return { ...toHorizontal(q, place, jd), equatorial: q }; }
export function crossing(f: (jd: number) => number, a: number, b: number) {
  const up = f(a) < 0;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) < 0 === up) a = m; else b = m; }
  return (a + b) / 2;
}
