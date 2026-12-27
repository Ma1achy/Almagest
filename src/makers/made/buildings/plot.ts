// @ts-nocheck
// source: cloud/buildings 18d744f11 buildings/plot.ts
// Settlements fill a Plot; buildings answer with a Standing. Metres, z up, x east, y north; angles in radians from east; years as numbers.
export type Point2 = [number, number];
export interface Climate {
  /** Mean air temperature of the warmest and the coldest month, degrees C. */ warm: number; cold: number;
    rain: number;
  /** Greatest usual load of lying snow on level ground, kN/m2. */ snow: number;
  /** Strong wind met once in fifty years, m/s, and where it mostly blows from. */ gale: number; from: number;
  /** Share of possible sunshine, 0..1. */ sun: number;
  /** Latitude, degrees: which side is sunny and how high the sun stands. */ lat: number;
}
/** What can be had at the plot. 0: none, 1: as much as wanted for the cost of carrying it. */
export interface Stores { rubble: number; ashlar: number; clay: number; timber: number; reed: number; slate: number; lime: number; iron: number; steel: number; glass: number }
export type Use = 'dwelling' | 'farm' | 'worship' | 'fort' | 'tomb' | 'store' | 'mill' | 'light' | 'work' | 'crossing' | 'mooring';
export interface Body { name: string; /** standing height, width and length, m */ tall: number; wide: number; long: number; /** highest point where it can do fine work, m */ reach: number; /** heaviest thing one of them sets in place, kg */ lift: number;   climb: number; step: number; /** wing span, m; 0: it does not fly */ span: number; mass: number }
export const HUMAN: Body = { name: 'human', tall: 1.7, wide: 0.55, long: 0.3, reach: 2.0, lift: 35, climb: 0.7, step: 0.2, span: 0, mass: 70 };
  export const SIXFOOT: Body = { name: 'six-limbed', tall: 0.95, wide: 1.25, long: 2.1, reach: 1.0, lift: 60, climb: 0.62, step: 0.12, span: 0, mass: 180 };
  export const FLIER: Body = { name: 'flier', tall: 0.8, wide: 0.5, long: 0.9, reach: 0.9, lift: 1.6, climb: 0, step: 0.3, span: 3.0, mass: 11 };
export interface Plot {
    body?: Body;
    seed: number;
    outline: Point2[];
    at: [number, number, number]; ground: (x: number, y: number) => number;
    access: { edge: number; width: number; kind: 'path' | 'lane' | 'street' | 'road' | 'water' | 'rail' }[];
    party: number[];
  use: Use;   people: number;
    built: number; now: number;
    wealth: number;
    land: number;
    craft: number;
  climate: Climate; stores: Stores; soilBearing: /** kPa */ number;
    habit: number;
  /** Years without repair before `now`; 0 is kept up. */ neglect: number;
  /** Share of loose stone carried off by neighbours a century once it is left, 0..1. */ robbed?: number;
}
export interface Standing {
    footprint: Point2[][];
    doors: { at: [number, number, number]; faces: number }[];
  /** Highest point above the lowest ground, m. */ height: number;
    signs: { kind: 'smoke' | 'lamp' | 'light'; at: [number, number, number] }[];
    level: { outline: Point2[]; z: number; slope: number }[];
  /** Loose stone and earth on the ground, m3, by which soil and plants come in. */ debris: number;
    margin: number;
}
