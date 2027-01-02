import { PLANET_ELEMENTS } from '../../../core/physics/orbits/planet-elements';
import { rotationOf, SOLAR_ROTATIONS } from './solar-rotation';
import { SOLAR_MINOR_BODIES } from './solar-minor-bodies';
import { SOLAR_SATELLITES, orbitAbout } from './solar-satellites';
import { SOLAR_AIRS } from './airs';
import { SOLAR_LIGHT } from './solar-light';
import { SOLAR_COMPOSITION } from './solar-composition';
import { solarMix } from './solar-mix';
import { LUNAR_ORBIT } from './lunar-orbit';
import { fittedOrbit } from './fitted-orbit';
import { SOLAR_ORIENTATION } from './solar-orientation';
import { astronomicalUnitM, solarMassKg, solarRadiusM, solarTemperatureK } from '../../../core/physics/constants';
import { EARTH_KG, EARTH_M, type Body, type StarSystem } from '../record';

export type SolarBody = Omit<Body, 'id' | 'day' | 'tilt' | 'lean' | 'turn' | 'air'> & { id: keyof typeof SOLAR_ROTATIONS; followsPole?: true };

// source: NASA Planetary Fact Sheets, mass, mean radius, reference temperatures and pressures; ring sizes from NASA Planetary Rings Node.

const SOLAR_BODIES: readonly SolarBody[] = [
  { id: 'Sun', name: 'Sun', kind: 'star', make: 'star', about: null, orbit: null, mass: solarMassKg, radius: solarRadiusM, temperature: solarTemperatureK, locked: false, warmth: solarTemperatureK },
  { id: 'Mercury', name: 'Mercury', kind: 'planet', make: 'rock', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.mercury), mass: 0.0553 * EARTH_KG, radius: 0.3829 * EARTH_M, temperature: 0, locked: false, warmth: 440 },
  // source: NASA Venus Fact Sheet surface temperature; Robinson and Catling 2014, about 232 K at the 0.1 bar reference level.
  { id: 'Venus', name: 'Venus', kind: 'planet', make: 'cloud', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.venus), mass: 0.815 * EARTH_KG, radius: 0.9499 * EARTH_M, temperature: 0, locked: false, warmth: 232, surfaceWarmthK: 737 },
  // source: NOAA National Ocean Service, ocean covers 71% of Earth's surface.
  { id: 'Earth', name: 'Earth', kind: 'planet', make: 'sea', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.earth), mass: EARTH_KG, radius: EARTH_M, temperature: 0, locked: false, warmth: 288, seaShare: .71 },
  { id: 'Moon', name: 'Moon', kind: 'moon', make: 'rock', about: 'Earth', orbit: LUNAR_ORBIT, twin: true, mass: 0.0123 * EARTH_KG, radius: 1737400, temperature: 0, locked: true, warmth: 250 },
  { id: 'Mars', name: 'Mars', kind: 'planet', make: 'rock', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.mars), mass: 0.1074 * EARTH_KG, radius: 0.532 * EARTH_M, temperature: 0, locked: false, warmth: 210 },
  { id: 'Jupiter', name: 'Jupiter', like: 'jupiter', kind: 'planet', make: 'giant', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.jupiter), mass: 317.83 * EARTH_KG, radius: 69911000, temperature: 0, locked: false, warmth: 165 },
  { id: 'Saturn', name: 'Saturn', like: 'saturn', kind: 'planet', make: 'giant', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.saturn), mass: 95.16 * EARTH_KG, radius: 58232000, temperature: 0, locked: false, warmth: 134, ring: { inner: 74500000, outer: 136775000, depth: 0.85, ice: 0.99, seed: 1610, like: 'saturn' } },
  { id: 'Uranus', name: 'Uranus', like: 'uranus', kind: 'planet', make: 'neptune', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.uranus), mass: 14.54 * EARTH_KG, radius: 25362000, temperature: 0, locked: false, warmth: 76, ring: { inner: 41837000, outer: 51149000, depth: 0.08, ice: 0.25, seed: 1977, like: 'uranus' } },
  { id: 'Neptune', name: 'Neptune', like: 'neptune', kind: 'planet', make: 'neptune', about: 'Sun', orbit: fittedOrbit(PLANET_ELEMENTS.neptune), mass: 17.15 * EARTH_KG, radius: 24622000, temperature: 0, locked: false, warmth: 72, ring: { inner: 41900000, outer: 62932000, depth: 0.02, ice: 0.2, seed: 1989, like: 'neptune' } },
];

export function solarSystemRecord(): StarSystem {
  const system: StarSystem = {
    spec: { seed: 2000, mass: 1, age: 4.6, metals: 0, stars: 1, light: 1 },
    bodies: [],
    orientation: SOLAR_ORIENTATION,
    pairs: [],
    belts: [
      // source: NASA Solar System Exploration, Main Asteroid Belt & Kuiper Belt
      { id: 'main-belt', name: 'Main asteroid belt', about: 'Sun', inner: 2.2 * astronomicalUnitM, outer: 3.2 * astronomicalUnitM, thick: 0.14, inc: 0.1, node: 0, mass: 2.39e21, ice: 0.05 },
      { id: 'kuiper-belt', name: 'Kuiper belt', about: 'Sun', inner: 30 * astronomicalUnitM, outer: 50 * astronomicalUnitM, thick: 0.2, inc: 0.12, node: 0, mass: 6e22, ice: 0.7 },
    ],
  };
  for (const { followsPole, ...body } of [...SOLAR_BODIES, ...SOLAR_MINOR_BODIES, ...SOLAR_SATELLITES]) {
    const orbit = body.orbit && { ...body.orbit };
    const ring = body.ring && { ...body.ring };
    const air = SOLAR_AIRS[body.id]?.pressurePa ?? 0;
    const measured: Body = { ...body, ...SOLAR_LIGHT[body.id], air, orbit, ...ring && { ring }, ...rotationOf(system, body, SOLAR_ROTATIONS[body.id]) };
    if (orbit) measured.mix = solarMix(system, measured, SOLAR_COMPOSITION[body.id]);
    if (!orbit || !followsPole) {
      system.bodies.push(measured);
      continue;
    }
    const closed = { ...measured, orbit: orbitAbout(system, measured, orbit) };
    system.bodies.push({ ...closed, ...rotationOf(system, closed, SOLAR_ROTATIONS[body.id]) });
  }
  return system;
}
