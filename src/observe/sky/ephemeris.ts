/**
 * Where sun, moon, planets and stars stand, from short published formulas: sun to .01 degree, moon to about .05, planets to
 * about .02 between 1800 and 2050. Enough for a planner; not for pointing a large telescope.
 */
import { DEG } from '../light';
import { toUnixMs, type Moment } from '../../universe/time/clock';

export interface Place { latDeg: number; /** East of Greenwich is positive. */ lonDeg: number; heightM: number }
/** Degrees, of the mean equator of date for sun, moon and planets. */
export interface Equatorial { raDeg: number; decDeg: number }
export interface Horizontal { altDeg: number; /** From north through east. */ azDeg: number }
export interface Ecliptic { lonDeg: number; latDeg: number; /** Astronomical units; the moon: km. */ distance: number }

const { sin, cos, atan2, asin, hypot, sqrt, abs } = Math;
export const wrap = (d: number) => ((d % 360) + 360) % 360;
/** -180 to 180. */
export const half = (d: number) => wrap(d + 180) - 180;
export const julian = (t: Moment) => toUnixMs(t) / 86400000 + 2440587.5;
/** Earth's clock error by 2026, s (IERS: 69.2; it has hardly moved since 2017). */
const DELTA_T = 69.2;
/** Julian centuries of dynamical time since 2000. */
export const centuries = (jd: number) => (jd + DELTA_T / 86400 - 2451545) / 36525;
export const obliquity = (T: number) => 23.439291 - .0130042 * T;

export function toEquatorial(e: { lonDeg: number; latDeg: number }, T: number): Equatorial {
  const eps = obliquity(T) * DEG, l = e.lonDeg * DEG, b = e.latDeg * DEG;
  return { raDeg: wrap(atan2(sin(l) * cos(eps) - Math.tan(b) * sin(eps), cos(l)) / DEG), decDeg: asin(sin(b) * cos(eps) + cos(b) * sin(eps) * sin(l)) / DEG };
}
export function toEcliptic(q: Equatorial, T = 0) {
  const eps = obliquity(T) * DEG, a = q.raDeg * DEG, d = q.decDeg * DEG;
  return { lonDeg: wrap(atan2(sin(a) * cos(eps) + Math.tan(d) * sin(eps), cos(a)) / DEG), latDeg: asin(sin(d) * cos(eps) - cos(d) * sin(eps) * sin(a)) / DEG };
}
/** Galactic coordinates of J2000 (IAU 1958 poles). */
export function toGalactic(q: Equatorial) {
  const a = (q.raDeg - 192.85948) * DEG, d = q.decDeg * DEG, p = 27.12825 * DEG;
  return { lDeg: wrap(122.93192 - atan2(cos(d) * sin(a), sin(d) * cos(p) - cos(d) * sin(p) * cos(a)) / DEG), bDeg: asin(sin(d) * sin(p) + cos(d) * cos(p) * cos(a)) / DEG };
}
export function fromGalactic(lDeg: number, bDeg: number): Equatorial {
  const l = (122.93192 - lDeg) * DEG, b = bDeg * DEG, p = 27.12825 * DEG;
  return { raDeg: wrap(192.85948 + atan2(cos(b) * sin(l), sin(b) * cos(p) - cos(b) * sin(p) * cos(l)) / DEG), decDeg: asin(sin(b) * sin(p) + cos(b) * cos(p) * cos(l)) / DEG };
}
/** A place among the stars of J2000, moved to the equator of date (Meeus, chapter 21, short form). */
export function precess(q: Equatorial, T: number): Equatorial {
  const z0 = (.6406161 * T + .0000839 * T * T) * DEG, z = (.6406161 * T + .0003041 * T * T) * DEG, th = (.5567530 * T - .0001185 * T * T) * DEG;
  const a = q.raDeg * DEG + z0, d = q.decDeg * DEG, A = cos(d) * sin(a), B = cos(th) * cos(d) * cos(a) - sin(th) * sin(d), C = sin(th) * cos(d) * cos(a) + cos(th) * sin(d);
  return { raDeg: wrap((atan2(A, B) + z) / DEG), decDeg: asin(Math.max(-1, Math.min(1, C))) / DEG };
}
/** The sky's turn over Greenwich, degrees. */
export function sidereal(jd: number) { const d = jd - 2451545, T = d / 36525; return wrap(280.46061837 + 360.98564736629 * d + .000387933 * T * T); }

export function toHorizontal(q: Equatorial, place: Place, jd: number): Horizontal {
  const H = (sidereal(jd) + place.lonDeg - q.raDeg) * DEG, d = q.decDeg * DEG, f = place.latDeg * DEG;
  return { altDeg: asin(sin(f) * sin(d) + cos(f) * cos(d) * cos(H)) / DEG, azDeg: wrap(atan2(-cos(d) * sin(H), sin(d) * cos(f) - cos(d) * cos(H) * sin(f)) / DEG) };
}
export function fromHorizontal(h: Horizontal, place: Place, jd: number): Equatorial {
  const a = h.altDeg * DEG, A = h.azDeg * DEG, f = place.latDeg * DEG;
  const d = asin(sin(f) * sin(a) + cos(f) * cos(a) * cos(A)), H = atan2(-cos(a) * sin(A), sin(a) * cos(f) - cos(a) * cos(A) * sin(f));
  return { raDeg: wrap(sidereal(jd) + place.lonDeg - H / DEG), decDeg: d / DEG };
}
/** Degrees between two directions. */
export function between(a: Equatorial, b: Equatorial) {
  const da = a.decDeg * DEG, db = b.decDeg * DEG, r = (b.raDeg - a.raDeg) * DEG;
  return atan2(hypot(cos(db) * sin(r), cos(da) * sin(db) - sin(da) * cos(db) * cos(r)), sin(da) * sin(db) + cos(da) * cos(db) * cos(r)) / DEG;
}
export const betweenOnSky = (a: Horizontal, b: Horizontal) => between({ raDeg: a.azDeg, decDeg: a.altDeg }, { raDeg: b.azDeg, decDeg: b.altDeg });

/** The sun, seen from Earth's centre (Meeus, chapter 25, the short theory). */
export function sun(T: number): Ecliptic {
  const L = 280.46646 + 36000.76983 * T, M = (357.52911 + 35999.05029 * T) * DEG, e = .016708634 - .000042037 * T;
  const C = (1.914602 - .004817 * T) * sin(M) + (.019993 - .000101 * T) * sin(2 * M) + .000289 * sin(3 * M);
  const v = M + C * DEG;
  // Aberration and the largest term of nutation.
  return { lonDeg: wrap(L + C - .00569 - .00478 * sin((125.04 - 1934.136 * T) * DEG)), latDeg: 0, distance: 1.000001018 * (1 - e * e) / (1 + e * cos(v)) };
}

// Meeus, chapter 47 (after ELP-2000/82): D, M, M', F, 1e-6 degree of longitude, 1e-3 km of distance. Terms under .003 degree are left out.
const MOON_L: readonly (readonly number[])[] = [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743], [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824], [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831], [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
];
const MOON_B: readonly (readonly number[])[] = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359],
];
/** The moon, seen from Earth's centre: degrees and km. */
export function moon(T: number): Ecliptic {
  const L = 218.3164477 + 481267.88123421 * T, D = 297.8501921 + 445267.1114034 * T, M = 357.5291092 + 35999.0502909 * T, N = 134.9633964 + 477198.8675055 * T, F = 93.272095 + 483202.0175233 * T;
  const E = 1 - .002516 * T;
  let l = 0, b = 0, r = 0;
  for (const [d, m, n, f, sl, cr] of MOON_L) { const a = (d! * D + m! * M + n! * N + f! * F) * DEG, k = m ? E : 1; l += k * sl! * sin(a); r += k * cr! * cos(a); }
  for (const [d, m, n, f, sb] of MOON_B) b += (m ? E : 1) * sb! * sin((d! * D + m! * M + n! * N + f! * F) * DEG);
  l += 3958 * sin((119.75 + 131.849 * T) * DEG) + 1962 * sin((L - F) * DEG); b += -2235 * sin(L * DEG) + 382 * sin((313.45 + 481266.484 * T) * DEG);
  return { lonDeg: wrap(L + l * 1e-6 - .00478 * sin((125.04 - 1934.136 * T) * DEG)), latDeg: b * 1e-6, distance: 385000.56 + r * 1e-3 };
}
export const EARTH_KM = 6378.14, MOON_KM = 1737.4, SUN_KM = 695700, AU_KM = 149597870.7;
/** Shift of a near thing as the watcher stands on the ground and not at Earth's centre (round Earth). */
export function fromGround(q: Equatorial, km: number, place: Place, jd: number): Equatorial & { km: number } {
  const lst = (sidereal(jd) + place.lonDeg) * DEG, f = place.latDeg * DEG, u = Math.atan(.99664719 * Math.tan(f));
  const rs = .99664719 * sin(u) + place.heightM / 6378140 * sin(f), rc = cos(u) + place.heightM / 6378140 * cos(f), a = q.raDeg * DEG, d = q.decDeg * DEG;
  const x = km * cos(d) * cos(a) - EARTH_KM * rc * cos(lst), y = km * cos(d) * sin(a) - EARTH_KM * rc * sin(lst), z = km * sin(d) - EARTH_KM * rs;
  return { raDeg: wrap(atan2(y, x) / DEG), decDeg: atan2(z, hypot(x, y)) / DEG, km: hypot(x, y, z) };
}

// Standish, Keplerian elements for approximate positions of the major planets, 1800 to 2050 (JPL): a, e, I, L, perihelion, node and their change a century.
const PLANETS = {
  mercury: [[.38709927, .20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [.00000037, .00001906, -.00594749, 149472.67411175, .16047689, -.12534081]],
  venus: [[.72333566, .00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [.0000039, -.00004107, -.0007889, 58517.81538729, .00268329, -.27769418]],
  earth: [[1.00000261, .01671123, -.00001531, 100.46457166, 102.93768193, 0], [.00000562, -.00004392, -.01294668, 35999.37244981, .32327364, 0]],
  mars: [[1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [.00001847, .00007882, -.00813131, 19140.30268499, .44441088, -.29257343]],
  jupiter: [[5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-.00011607, -.00013253, -.00183714, 3034.74612775, .21252668, .20469106]],
  saturn: [[9.53667594, .05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-.0012506, -.00050991, .00193609, 1222.49362201, -.41897216, -.28867794]],
  uranus: [[19.18916464, .04725744, .77263783, 313.23810451, 170.9542763, 74.01692503], [-.00196176, -.00004397, -.00242939, 428.48202785, .40805281, .04240589]],
  neptune: [[30.06992276, .00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [.00026291, .00005105, .00035372, 218.45945325, -.32241464, -.00508664]],
} as const;
export type PlanetName = Exclude<keyof typeof PLANETS, 'earth'>;
export const PLANET_NAMES = Object.keys(PLANETS).filter(p => p !== 'earth') as PlanetName[];
/** From elements to a place round the sun, in the ecliptic of J2000. Comets and small planets use it too. */
export function orbit(a: number, e: number, iDeg: number, nodeDeg: number, argPeriDeg: number, meanDeg: number): [number, number, number] {
  const m = half(meanDeg) * DEG;
  let E = m + e * sin(m);
  for (let i = 0; i < 50; i++) { const step = (E - e * sin(E) - m) / (1 - e * cos(E)); E -= step; if (abs(step) < 1e-13) break; }
  const x = a * (cos(E) - e), y = a * sqrt(1 - e * e) * sin(E), w = argPeriDeg * DEG, n = nodeDeg * DEG, i = iDeg * DEG;
  const cw = cos(w), sw = sin(w), cn = cos(n), sn = sin(n), ci = cos(i);
  return [(cw * cn - sw * sn * ci) * x + (-sw * cn - cw * sn * ci) * y, (cw * sn + sw * cn * ci) * x + (-sw * sn + cw * cn * ci) * y, sw * sin(i) * x + cw * sin(i) * y];
}
function around(p: keyof typeof PLANETS, T: number) {
  const [at, by] = PLANETS[p], [a, e, i, L, peri, node] = at.map((v, k) => v + by[k]! * T) as [number, number, number, number, number, number];
  return orbit(a, e, i, node, peri - node, L - peri);
}
/** The equinox of date runs ahead of J2000's by this, degrees. */
export const precession = (T: number) => 1.396971 * T + .0003086 * T * T;
export interface Seen extends Ecliptic { sunAu: number; phaseDeg: number }
/** Any body whose place round the sun is known, as seen from Earth; light's travel time allowed for. */
export function seen(at: (T: number) => readonly [number, number, number], T: number): Seen {
  const [ex, ey, ez] = around('earth', T);
  let d = 1, x = 0, y = 0, z = 0, r = 1;
  for (let i = 0; i < 3; i++) { const p = at(T - d * 499.005 / 86400 / 36525); x = p[0] - ex; y = p[1] - ey; z = p[2] - ez; d = hypot(x, y, z); r = hypot(p[0], p[1], p[2]); }
  const s = hypot(ex, ey, ez);
  return { lonDeg: wrap(atan2(y, x) / DEG + precession(T)), latDeg: atan2(z, hypot(x, y)) / DEG, distance: d, sunAu: r, phaseDeg: Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - s * s) / (2 * r * d)))) / DEG };
}
export const planet = (p: PlanetName, T: number) => seen(t => around(p, t), T);
/** V magnitudes (Explanatory Supplement 1992 forms; Saturn's rings at a middling tilt, so it can be .5 off). */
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
/** The moon as it lights a place: phase angle 0 full, 180 new. */
export function moonFor(place: Place, jd: number) {
  const T = centuries(jd), m = moon(T), s = sun(T), q = toEquatorial(m, T), near = fromGround(q, m.distance, place, jd);
  const apart = between(q, toEquatorial(s, T)) * DEG, r = s.distance * AU_KM;
  const phaseDeg = atan2(r * sin(apart), m.distance - r * cos(apart)) / DEG;
  return { ...toHorizontal(near, place, jd), equatorial: near, phaseDeg, lit: (1 + cos(phaseDeg * DEG)) / 2, km: near.km };
}
export function sunFor(place: Place, jd: number) { const T = centuries(jd), q = toEquatorial(sun(T), T); return { ...toHorizontal(q, place, jd), equatorial: q }; }
/** Where a crossing of 0 falls between two times, by halving. */
export function crossing(f: (jd: number) => number, a: number, b: number) {
  const up = f(a) < 0;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) < 0 === up) a = m; else b = m; }
  return (a + b) / 2;
}
