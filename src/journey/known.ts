// Two real systems, for tests and first tries: published sizes and mean orbits, rounded; no ephemeris.
import type { World } from './system';
import { TAU } from './orbits/vec';
const D = TAU / 360, DAY = 86400;
/** Laplace's reach of a small body's pull. */
export const reach = (a: number, m: number, M: number) => a * Math.pow(m / M, 0.4);
const SUN = 1.32712440018e20, EARTH = 3.986004418e14, MOON = 4.9048695e12, AU = 1.495978707e11;
/** Sun, Earth, Moon, Mars; the Moon goes round a fixed Earth. */
export const HOME: World[] = [
  { id: 'sun', name: 'Sun', kind: 'star', parent: null, mu: SUN, radius: 6.957e8, reach: Infinity, pole: [0, 0, 1], light: 3.828e26 },
  { id: 'earth', name: 'Earth', kind: 'planet', parent: 'sun', orbit: { a: 1.00000011 * AU, e: 0.01671, inc: 0, node: 0, peri: 102.95 * D, turn: 0.99, period: 365.256 * DAY }, mu: EARTH, radius: 6.371e6, reach: reach(AU, EARTH, SUN), pole: [0, -0.3978, 0.9175], day: 86164.1, air: { top: 1.2e5, scale: 8500, density: 1.225 }, relief: 9000 },
  { id: 'moon', name: 'Moon', kind: 'moon', parent: 'earth', orbit: { a: 3.844e8, e: 0.0549, inc: 5.145 * D, node: 1, peri: 2, turn: 0.2, period: 27.32166 * DAY }, mu: MOON, radius: 1.7374e6, reach: reach(3.844e8, MOON, EARTH), pole: [0, 0, 1], day: 27.32166 * DAY, relief: 9000 },
  { id: 'mars', name: 'Mars', kind: 'planet', parent: 'sun', orbit: { a: 1.52366 * AU, e: 0.09341, inc: 1.85 * D, node: 49.58 * D, peri: 286.5 * D, turn: 0.3, period: 686.98 * DAY }, mu: 4.282837e13, radius: 3.3895e6, reach: reach(1.52366 * AU, 4.282837e13, SUN), pole: [0.45, 0, 0.89], day: 88642.7, air: { top: 8e4, scale: 11000, density: 0.02 }, relief: 22000 },
];
