import { astronomicalUnitM, solarMassKg } from '../../../core/physics/constants';
import { PLANET_ELEMENTS } from '../../../core/physics/orbits/planet-elements';
import { kepler3 } from '../../../core/physics/orbits/period';
import { ZERO_UNIX_MS } from '../../time/clock';
import type { Orbit } from '../record';
import { fittedOrbit } from './fitted-orbit';
import type { SolarBody } from './solar';

const RAD_PER_DEG = Math.PI / 180;

function fromPerihelion(aAu: number, e: number, incDeg: number, nodeDeg: number, periDeg: number, perihelionMs: number): Orbit {
  const a = aAu * astronomicalUnitM;
  const mean = (ZERO_UNIX_MS - perihelionMs) / 1000 / kepler3(a, solarMassKg);
  return { a, e, inc: incDeg * RAD_PER_DEG, node: nodeDeg * RAD_PER_DEG, peri: periDeg * RAD_PER_DEG, phase: mean - Math.floor(mean) };
}

export const SOLAR_MINOR_BODIES: readonly SolarBody[] = [
  // source: NASA New Horizons Pluto Fact Sheet; orbit is the Pluto–Charon barycentre from the JPL fit.
  { id: 'Pluto', name: 'Pluto', kind: 'dwarf', make: 'ice', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.pluto),
    mass: 1.303e22, radius: 1188300, temperature: 0, locked: false, warmth: 44 },
  // source: JPL Horizons, asked 2 January 2027, elements of the day at 1 January 2026 (Ceres JPL#48, Vesta JPL#36)
  { id: 'Ceres', name: 'Ceres', kind: 'dwarf', make: 'ice', about: 'Sun', orbit: fromPerihelion(2.765557, .079602, 10.58795, 80.24911, 73.30683, Date.UTC(2027, 6, 13, 10, 51)),
    mass: 9.3835e20, radius: 469730, temperature: 0, locked: false, warmth: 168 },
  { id: 'Vesta', name: 'Vesta', kind: 'dwarf', make: 'rock', about: 'Sun', orbit: fromPerihelion(2.361546, .090178, 7.14405, 103.70227, 151.52864, Date.UTC(2025, 7, 14, 6, 14)),
    mass: 2.5908e20, radius: 262700, temperature: 0, locked: false, warmth: 160 },
  // source: JPL 1P/Halley 1986 apparition elements and 9 February perihelion; ESA Giotto dimensions. ESTIMATE, mass 10^14–10^15 kg from nucleus volume and comet density, reference warmth 100–250 K.
  { id: 'Halley', name: "Halley's comet", kind: 'comet', make: 'soot', about: 'Sun',
    orbit: fromPerihelion(17.834, .96714, 162.263, 58.420, 111.332, Date.UTC(1986, 1, 9, 11)),
    mass: 2.2e14, radius: 5500, temperature: 0, locked: false, warmth: 150 },
];
