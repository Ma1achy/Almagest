import { AU, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M, type Body, type StarSystem } from '../../../../../src/universe/systems/record';

export const DAY_S = 86400;
export const SOL: Body = { id: 'sun', name: 'Sun', kind: 'star', make: 'star', about: null, orbit: null, mass: SUN_KG, radius: SUN_M, temperature: SUN_K, day: 25.4 * DAY_S, tilt: 0, lean: 0, turn: 0, locked: false, warmth: SUN_K, air: 0 };
export const earth = (): StarSystem => ({ spec: { seed: 42, mass: 1, age: 4.6, metals: 0 }, pairs: [], belts: [], bodies: [SOL,
  { ...SOL, id: 'earth', name: 'Earth', kind: 'planet', make: 'sea', about: 'sun', orbit: { a: AU, e: 0.0167, inc: 0, node: 0, peri: 0, phase: 0.1 }, mass: EARTH_KG, radius: EARTH_M, temperature: 0, day: 86164, warmth: 288, air: 101325 },
  { ...SOL, id: 'moon', name: 'Moon', kind: 'moon', make: 'rock', about: 'earth', orbit: { a: 3.844e8, e: 0.0549, inc: 0.0898, node: 1, peri: 0.4, phase: 0.25 }, mass: 7.342e22, radius: 1.7374e6, temperature: 0, day: 27.32 * DAY_S, locked: true, warmth: 220 }] });
