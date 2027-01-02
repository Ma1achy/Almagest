import { atan2 } from '../../../core/math/det';
import { dot } from '../../../core/math/vec';
import { kilometresToMetres } from '../../../core/units';
import { JULIAN_CENTURY_S } from '../../time/julian';
import { equator, poleOf } from '../orbits/orbit';
import { bodyOf, DAY, type Body, type Orbit, type StarSystem } from '../record';
import type { SolarBody } from './solar';

const RAD_PER_DEG = Math.PI / 180;

// source: OURS, the years around the fit for which the slow turning of a pericentre is followed
const TURNS_CENTURIES = 10;
type Fitted = readonly [periodDays: number, longitudeDeg: number, periDeg: number, periDegPerDay: number];

// source: JPL Horizons, asked 2 January 2027 (jup365, sat441l, nep098, plu060): 81 places of each moon from 2020 to 2031, to which a mean motion and a slowly turning ellipse in the plane below were fitted; what is left is under .07 degrees. Longitudes count from the node on the equator of the planet, at 1 January 2026.
function fittedMoon(aKm: number, e: number, incDeg: number, [periodDays, longitudeDeg, periDeg, periDegPerDay]: Fitted): Orbit {
  const meanTurn = (longitudeDeg - periDeg) / 360;
  return { a: kilometresToMetres(aKm), e, inc: incDeg * RAD_PER_DEG, node: 0, peri: periDeg * RAD_PER_DEG, phase: meanTurn - Math.floor(meanTurn),
    secular: { fromCentury: -TURNS_CENTURIES, toCentury: TURNS_CENTURIES, aMPerCentury: 0, ePerCentury: 0, incRadPerCentury: 0, nodeRadPerCentury: 0,
      periRadPerCentury: periDegPerDay * RAD_PER_DEG * JULIAN_CENTURY_S / DAY, periodS: 360 / (360 / periodDays - periDegPerDay) * DAY } };
}

type Satellite = Omit<SolarBody, 'kind' | 'temperature' | 'locked'> & { orbit: Orbit; about: string };

// source: NASA NSSDC satellite fact sheets and JPL Planetary Satellite Mean Elements; radii are mean radii, orbit inclinations relative to local equators.
// source: OURS, the node follows from the pole of the moon, which turns with its round
export const SOLAR_SATELLITES: readonly SolarBody[] = ([
  { id: 'Io', name: 'Io', about: 'Jupiter', make: 'rock', orbit: fittedMoon(421700, .0041, .036, [1.769137767, 120.2587, 13.654, -.74]), mass: 8.93194e22, radius: 1821600, warmth: 110 },
  { id: 'Europa', name: 'Europa', about: 'Jupiter', make: 'ice', orbit: fittedMoon(671034, .009, .466, [3.551180961, 133.0518, 259.454, -.74]), mass: 4.79984e22, radius: 1560800, warmth: 102 },
  { id: 'Ganymede', name: 'Ganymede', about: 'Jupiter', make: 'ice', orbit: fittedMoon(1070412, .0013, .177, [7.154552949, 202.2675, 199.646, .006]), mass: 1.4819e23, radius: 2631200, warmth: 110 },
  { id: 'Callisto', name: 'Callisto', about: 'Jupiter', make: 'ice', orbit: fittedMoon(1882709, .0074, .192, [16.689017481, 310.6425, 231.904, .002]), mass: 1.07594e23, radius: 2410300, warmth: 134 },
  { id: 'Titan', name: 'Titan', about: 'Saturn', make: 'ice', orbit: fittedMoon(1221870, .0288, .349, [15.945458687, 259.4437, 267.028, .002]), mass: 1.3452e23, radius: 2574730, warmth: 94 },
  { id: 'Triton', name: 'Triton', about: 'Neptune', make: 'ice', orbit: fittedMoon(354759, .000016, 156.865, [5.876843069, 41.8636, 101.291, 0]), mass: 2.139e22, radius: 1353400, warmth: 38 },
  { id: 'Charon', name: 'Charon', about: 'Pluto', make: 'ice', orbit: fittedMoon(19596, 0, 0, [6.387222061, 232.7226, 157.155, 0]), twin: true, mass: 1.586e21, radius: 606000, warmth: 53 },
] satisfies readonly Satellite[]).map(body => ({ ...body, kind: 'moon', temperature: 0, locked: true, followsPole: true }));

export function orbitAbout(system: StarSystem, body: Body, orbit: Orbit): Orbit {
  const pole = poleOf(system, body), [x, y] = equator(system, bodyOf(system, body.about!)!), way = Math.sign(body.day);
  return { ...orbit, node: orbit.inc ? atan2(way * dot(pole, x), -way * dot(pole, y)) : 0 };
}
