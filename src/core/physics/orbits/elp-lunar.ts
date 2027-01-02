import type { SphericalSeries } from './spherical-series';

// source: Meeus ch. 47 (ELP-2000/82), 1e-6 deg & 1e-3 km
const MOON_L= [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743], [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824], [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831], [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
] as const;
const MOON_B= [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359],
] as const;

// source: Meeus ch. 47, linear terms of the mean lunar arguments in ecliptic-of-date degrees per Julian century.
const L = [218.3164477, 481267.88123421] as const;
const D = [297.8501921, 445267.1114034] as const;
const M = [357.5291092, 35999.0502909] as const;
const N = [134.9633964, 477198.8675055] as const;
const F = [93.272095, 483202.0175233] as const;
const A1 = [119.75, 131.849] as const;
const A3 = [313.45, 481266.484] as const;
export const lunarMean = { longitudeDeg: L, anomalyDeg: N, latitudeArgumentDeg: F };

// source: Meeus ch. 47 (ELP-2000/82), truncated to the terms already used by the observing ephemeris.
export const ELP_LUNAR: SphericalSeries = {
  argumentsDeg: [D, M, N, F, L, A1, A3],
  meanLongitudeDeg: L,
  meanDistanceKm: 385000.56,
  amplitudeScale: [1, -.002516],
  longitudeDeg: [
    ...MOON_L.map(([d, m, n, f, l]) => [[d, m, n, f], l * 1e-6, 0, Math.abs(m)] as const),
    [[0, 0, 0, 0, 0, 1], .003958, 0],
    [[0, 0, 0, -1, 1], .001962, 0],
  ],
  latitudeDeg: [
    ...MOON_B.map(([d, m, n, f, b]) => [[d, m, n, f], b * 1e-6, 0, Math.abs(m)] as const),
    [[0, 0, 0, 0, 1], -.002235, 0],
    [[0, 0, 0, 0, 0, 0, 1], .000382, 0],
  ],
  distanceKm: MOON_L.map(([d, m, n, f, _l, r]) => [[d, m, n, f], 0, r * 1e-3, Math.abs(m)]),
};
