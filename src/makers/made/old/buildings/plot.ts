// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/buildings/plot.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// The one interface between settlements (who owns plots, ways and history) and buildings (who owns what stands on them).
// Settlements fill a Plot; buildings answer with a Standing. Metres, z up, x east, y north; angles in radians from east; years as numbers.
export type P2 = [number, number];
export interface Climate {
  /** Mean air temperature of the warmest and the coldest month, degrees C. */ warm: number; cold: number;
  /** Rain and melted snow, m a year. */ rain: number;
  /** Greatest usual load of lying snow on level ground, kN/m2. */ snow: number;
  /** Strong wind met once in fifty years, m/s, and where it mostly blows from. */ gale: number; from: number;
  /** Share of possible sunshine, 0..1. */ sun: number;
  /** Latitude, degrees: which side is sunny and how high the sun stands. */ lat: number;
}
/** What can be had at the plot. 0: none, 1: as much as wanted for the cost of carrying it. */
export interface Stores { rubble: number; ashlar: number; clay: number; timber: number; reed: number; slate: number; lime: number; iron: number; steel: number; glass: number }
export type Use = 'dwelling' | 'farm' | 'worship' | 'fort' | 'tomb' | 'store' | 'mill' | 'light' | 'work' | 'crossing' | 'mooring';
/** The body a house is for. Doors, steps, ledges, courses and heights follow from it; people are one entry. */
export interface Body { name: string; /** standing height, width and length, m */ tall: number; wide: number; long: number; /** highest point where it can do fine work, m */ reach: number; /** heaviest thing one of them sets in place, kg */ lift: number; /** steepest slope and highest step it goes up on foot; 0: it does not walk */ climb: number; step: number; /** wing span, m; 0: it does not fly */ span: number; mass: number }
export const HUMAN: Body = { name: 'human', tall: 1.7, wide: 0.55, long: 0.3, reach: 2.0, lift: 35, climb: 0.7, step: 0.2, span: 0, mass: 70 };
/** Six limbs, all of them legs that also work, and only near the ground. */ export const SIXFOOT: Body = { name: 'six-limbed', tall: 0.95, wide: 1.25, long: 2.1, reach: 1.0, lift: 60, climb: 0.62, step: 0.12, span: 0, mass: 180 };
/** Light, winged, clumsy on foot, carries little at a time. */ export const FLIER: Body = { name: 'flier', tall: 0.8, wide: 0.5, long: 0.9, reach: 0.9, lift: 1.6, climb: 0, step: 0.3, span: 3.0, mass: 11 };
export interface Plot {
  /** Whose house; people when left out. */ body?: Body;
  /** Stable address; the only source of chance for all that stands here. */ seed: number;
  /** Outline, counter-clockwise, in the plot's own frame. */ outline: P2[];
  /** Where the frame's origin lies, and height of the ground at a point of it. */ at: [number, number, number]; ground: (x: number, y: number) => number;
  /** Which edges touch a way (edge i runs from point i to i + 1), widest way first. */ access: { edge: number; width: number; kind: 'path' | 'lane' | 'street' | 'road' | 'water' | 'rail' }[];
  /** Edges shared with a neighbour's wall, so that a row stands wall to wall. */ party: number[];
  use: Use; /** People who live or work here. */ people: number;
  /** Year it was first built, and the year it is looked at. */ built: number; now: number;
  /** 0 poorest .. 1 richest of its place. */ wealth: number;
  /** Price of land against the price of building one floor; above about 1 it pays to go up. */ land: number;
  /** What this people can do: 0 bare hands, .2 stone tools, .4 iron tools, .6 water and wind power, .8 steam and rolled iron, 1 steel, lifts and pumps. */ craft: number;
  climate: Climate; stores: Stores; soilBearing: /** kPa */ number;
  /** Seed of the people: their habits come from it and are shared by all their plots. */ habit: number;
  /** Years without repair before `now`; 0 is kept up. */ neglect: number;
  /** Share of loose stone carried off by neighbours a century once it is left, 0..1. */ robbed?: number;
}
export interface Standing {
  /** Ground plan in the plot's frame, for paths, shade and plants. */ footprint: P2[][];
  /** Doors: where a way must reach, and which way they face. */ doors: { at: [number, number, number]; faces: number }[];
  /** Highest point above the lowest ground, m. */ height: number;
  /** Smoke, lamps and other things others may want to feed or light. */ signs: { kind: 'smoke' | 'lamp' | 'light'; at: [number, number, number] }[];
  /** Ground laid level or cut by the builders: height wanted, and how far it reaches. */ level: { outline: P2[]; z: number; slope: number }[];
  /** Loose stone and earth on the ground, m3, by which soil and plants come in. */ debris: number;
  /** Least margin of safety found by the structural check; below 1 it does not stand. */ margin: number;
}
