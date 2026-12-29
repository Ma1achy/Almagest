import { astronomicalUnitM, solarLuminosityW, solarMassKg, solarRadiusM } from '../../../core/physics/constants';
import { placeKey } from '../../../universe/address/place-key';
import { KEPT } from '../../../universe/systems/kept';
import { EARTH_KG, EARTH_M, type Body, type StarSystem } from '../../../universe/systems/record';
import type { KeptPlaceSummary } from './gives';
import { HOME_GALAXY_KEY } from './real-sky';

export interface KeptRecordEntry {
  readonly summary: KeptPlaceSummary;
  readonly source: string;
  readonly author: string;
  readonly replaces: readonly string[];
  readonly leavesToSeed: readonly string[];
  readonly system: StarSystem;
}

const DEG = Math.PI / 180;
const keptAddress = (slot: number) => placeKey({ galaxy: HOME_GALAXY_KEY, star: [0, 3, 0, 0, slot] });

function frozenSystem(key: string, specSeed: number, mass: number, age: number, light?: number): StarSystem | undefined {
  const raw = KEPT[key];
  if (!raw) return undefined;
  return {
    spec: { seed: specSeed, mass, age, metals: 0, stars: 1, ...light !== undefined ? { light } : {} },
    bodies: structuredClone(raw.bodies),
    pairs: structuredClone(raw.pairs),
    belts: structuredClone(raw.belts),
  };
}

// source: Squad, Kerbal Space Program (2015), scaled to real physical planetary radii and orbital mechanics
function littleRocketSystem(): StarSystem {
  const sunMass = 0.85 * solarMassKg;
  const sunRadius = 0.82 * solarRadiusM;
  const orbit = (au: number, e: number, incDeg: number, phase: number) => ({ a: au * astronomicalUnitM, e, inc: incDeg * DEG, node: 0, peri: 0, phase });
  const moon = (km: number, e: number, incDeg: number, phase: number) => ({ a: km * 1000, e, inc: incDeg * DEG, node: 0, peri: 0, phase });
  const bodies: Body[] = [
    { id: 'Kerbol', name: 'Kerbol', kind: 'star', make: 'star', about: null, orbit: null, mass: sunMass, radius: sunRadius, temperature: 5600, day: 2.2e6, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 5600, air: 0 },
    { id: 'Moho', name: 'Moho', kind: 'planet', make: 'rock', about: 'Kerbol', orbit: orbit(0.39, 0.2, 7, 0.1), mass: 0.05 * EARTH_KG, radius: 0.4 * EARTH_M, temperature: 0, day: 1.2e6, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 470, air: 0 },
    { id: 'Eve', name: 'Eve', kind: 'planet', make: 'cloud', about: 'Kerbol', orbit: orbit(0.72, 0.01, 2.1, 0.24), mass: 1.7 * EARTH_KG, radius: 1.15 * EARTH_M, temperature: 0, day: 80500, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 408, air: 5.0e5 },
    { id: 'Gilly', name: 'Gilly', kind: 'moon', make: 'rock', about: 'Eve', orbit: moon(315000, 0.55, 12, 0.4), mass: 1.2e17, radius: 13000, temperature: 0, day: 28255, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 408, air: 0 },
    { id: 'Kerbin', name: 'Kerbin', kind: 'planet', make: 'sea', about: 'Kerbol', orbit: orbit(1.0, 0, 0, 0.5), mass: EARTH_KG, radius: EARTH_M, temperature: 0, day: 86400, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 287, air: 101325 },
    { id: 'Mun', name: 'Mun', kind: 'moon', make: 'rock', about: 'Kerbin', orbit: moon(360000, 0, 0, 0.27), mass: 0.012 * EARTH_KG, radius: 0.27 * EARTH_M, temperature: 0, day: 2.3e6, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 250, air: 0 },
    { id: 'Minmus', name: 'Minmus', kind: 'moon', make: 'ice', about: 'Kerbin', orbit: moon(850000, 0, 6, 0.72), mass: 0.0005 * EARTH_KG, radius: 0.09 * EARTH_M, temperature: 0, day: 40400, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 245, air: 0 },
    { id: 'Duna', name: 'Duna', kind: 'planet', make: 'rock', about: 'Kerbol', orbit: orbit(1.52, 0.05, 0.06, 0.62), mass: 0.11 * EARTH_KG, radius: 0.53 * EARTH_M, temperature: 0, day: 65518, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 215, air: 6755 },
    { id: 'Ike', name: 'Ike', kind: 'moon', make: 'rock', about: 'Duna', orbit: moon(96000, 0.03, 0.2, 0.15), mass: 0.006 * EARTH_KG, radius: 0.21 * EARTH_M, temperature: 0, day: 65518, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 215, air: 0 },
    { id: 'Dres', name: 'Dres', kind: 'planet', make: 'rock', about: 'Kerbol', orbit: orbit(2.77, 0.145, 5, 0.81), mass: 0.0002 * EARTH_KG, radius: 0.075 * EARTH_M, temperature: 0, day: 34800, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 168, air: 0 },
    { id: 'Jool', name: 'Jool', kind: 'planet', make: 'giant', about: 'Kerbol', orbit: orbit(5.2, 0.05, 1.3, 0.19), mass: 260 * EARTH_KG, radius: 6.4e7, temperature: 0, day: 36000, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 145, air: 0 },
    { id: 'Laythe', name: 'Laythe', kind: 'moon', make: 'sea', about: 'Jool', orbit: moon(540000, 0, 0, 0.31), mass: 0.52 * EARTH_KG, radius: 0.8 * EARTH_M, temperature: 0, day: 52981, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 274, air: 60795 },
    { id: 'Vall', name: 'Vall', kind: 'moon', make: 'ice', about: 'Jool', orbit: moon(860000, 0, 0, 0.55), mass: 0.055 * EARTH_KG, radius: 0.48 * EARTH_M, temperature: 0, day: 105962, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 130, air: 0 },
    { id: 'Tylo', name: 'Tylo', kind: 'moon', make: 'rock', about: 'Jool', orbit: moon(1370000, 0, 0.025, 0.77), mass: 0.82 * EARTH_KG, radius: 0.94 * EARTH_M, temperature: 0, day: 211926, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 135, air: 0 },
    { id: 'Bop', name: 'Bop', kind: 'moon', make: 'rock', about: 'Jool', orbit: moon(2570000, 0.235, 15, 0.11), mass: 5e19, radius: 65000, temperature: 0, day: 544507, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 125, air: 0 },
    { id: 'Pol', name: 'Pol', kind: 'moon', make: 'rock', about: 'Jool', orbit: moon(3600000, 0.17, 4.25, 0.9), mass: 1.1e19, radius: 44000, temperature: 0, day: 901902, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 125, air: 0 },
    { id: 'Eeloo', name: 'Eeloo', kind: 'planet', make: 'ice', about: 'Kerbol', orbit: orbit(9.0, 0.26, 6.15, 0.43), mass: 0.0022 * EARTH_KG, radius: 0.19 * EARTH_M, temperature: 0, day: 19460, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 78, air: 0 },
  ];
  return { spec: { seed: 2015, mass: 0.85, age: 4.5, metals: 0, stars: 1 }, bodies, pairs: [], belts: [] };
}

// source: Unknown Worlds, Subnautica (2018)
function world4546System(): StarSystem {
  const bodies: Body[] = [
    { id: '4546', name: '4546', kind: 'star', make: 'star', about: null, orbit: null, mass: 0.94 * solarMassKg, radius: 0.92 * solarRadiusM, temperature: 5580, day: 2.1e6, tilt: 0.02, lean: 0, turn: 0, locked: false, warmth: 5580, air: 0 },
    { id: '4546A', name: '4546A', kind: 'planet', make: 'rock', about: '4546', orbit: { a: 0.54 * astronomicalUnitM, e: 0.02, inc: 0.01, node: 0, peri: 0, phase: 0.2 }, mass: 0.42 * EARTH_KG, radius: 0.76 * EARTH_M, temperature: 0, day: 1.4e5, tilt: 0.1, lean: 0, turn: 0, locked: false, warmth: 380, air: 2400 },
    { id: '4546B', name: '4546B', kind: 'planet', make: 'sea', about: '4546', orbit: { a: 0.89 * astronomicalUnitM, e: 0.01, inc: 0, node: 0, peri: 0, phase: 0.58 }, mass: 0.88 * EARTH_KG, radius: 0.95 * EARTH_M, temperature: 0, day: 72000, tilt: 0.21, lean: 0, turn: 0, locked: false, warmth: 294, air: 101325 },
    { id: '4546B-a', name: '4546B-a', kind: 'moon', make: 'rock', about: '4546B', orbit: { a: 95000000, e: 0.008, inc: 0.02, node: 0, peri: 0, phase: 0.12 }, mass: 0.015 * EARTH_KG, radius: 0.29 * EARTH_M, temperature: 0, day: 2.9e5, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 290, air: 0 },
    { id: '4546B-b', name: '4546B-b', kind: 'moon', make: 'ice', about: '4546B', orbit: { a: 260000000, e: 0.02, inc: 0.05, node: 0, peri: 0, phase: 0.67 }, mass: 0.004 * EARTH_KG, radius: 0.18 * EARTH_M, temperature: 0, day: 1.3e6, tilt: 0, lean: 0, turn: 0, locked: true, warmth: 270, air: 0 },
    { id: '4546C', name: '4546C', kind: 'planet', make: 'giant', about: '4546', orbit: { a: 4.1 * astronomicalUnitM, e: 0.04, inc: 0.03, node: 0, peri: 0, phase: 0.84 }, mass: 185 * EARTH_KG, radius: 6.1e7, temperature: 0, day: 39000, tilt: 0.14, lean: 0, turn: 0, locked: false, warmth: 150, air: 0 },
  ];
  return { spec: { seed: 4546, mass: 0.94, age: 4.4, metals: 0, stars: 1, light: 0.78 * solarLuminosityW / solarLuminosityW }, bodies, pairs: [], belts: [] };
}

let builtKept: readonly KeptRecordEntry[] | undefined;

export function keptEntries(): readonly KeptRecordEntry[] {
  if (builtKept) return builtKept;
  const rows: KeptRecordEntry[] = [];
  const addFrozen = (slot: number, id: string, name: string, kind: string, key: string, seed: number, mass: number, age: number, light?: number) => {
    const system = frozenSystem(key, seed, mass, age, light);
    if (!system) return;
    rows.push({
      summary: { id, name, kind, address: keptAddress(slot), status: 'laid' },
      source: 'src/universe/systems/kept.json (frozen 2026-12-25)',
      author: 'owner',
      replaces: ['system-bodies', 'system-belts'],
      leavesToSeed: ['ground-relief', 'weather', 'sky-background'],
      system,
    });
  };
  addFrozen(1, 'sun-like-star', 'Sun-like star', 'Star', '[7,1,4.6,0,1,null]', 7, 1, 4.6);
  addFrozen(2, 'red-dwarf-flare', 'Red dwarf with a flare', 'Star', '[15,0.2,0.02,0,1,null]', 15, 0.2, 0.02);
  addFrozen(3, 'red-giant', 'Red giant', 'Star', '[5,1,1,0,1,1500]', 5, 1, 1, 1500);
  addFrozen(4, 'red-supergiant', 'Red supergiant', 'Star', '[21,1,0.02,0,1,50000]', 21, 1, 0.02, 50000);
  addFrozen(5, 'kept-system-1', 'Kept sea system', 'System', '[1,1,4.6,0,1,null]', 1, 1, 4.6);
  addFrozen(6, 'kept-system-54', 'Kept six-world system', 'System', '[54,1,4.6,0,1,null]', 54, 1, 4.6);
  rows.push({
    summary: { id: 'little-system', name: 'The little system', kind: 'System', address: keptAddress(7), status: 'laid', credit: 'Squad, Kerbal Space Program (2015)' },
    source: 'Squad, Kerbal Space Program (2015), real-scale orbital record',
    author: 'owner',
    replaces: ['system-bodies'],
    leavesToSeed: ['ground-relief', 'weather', 'sky-background'],
    system: littleRocketSystem(),
  });
  rows.push({
    summary: { id: 'world-4546b', name: '4546B', kind: 'Ocean world', address: keptAddress(8), status: 'laid', credit: 'Unknown Worlds, Subnautica (2018)' },
    source: 'Unknown Worlds, Subnautica (2018)',
    author: 'owner',
    replaces: ['system-bodies'],
    leavesToSeed: ['ground-relief', 'weather', 'sky-background'],
    system: world4546System(),
  });
  return builtKept = rows;
}

export const publicKeptPlaces = (): readonly KeptPlaceSummary[] => keptEntries().map(entry => entry.summary);

export function keptAtAddress(address: string): KeptRecordEntry | undefined {
  return keptEntries().find(entry => entry.summary.address === address || `kept:${entry.summary.id}` === address);
}

