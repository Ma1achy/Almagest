// source: cloud/buildings 18d744f11 buildings/plot.ts
export type Point2 = [number, number];
export interface Climate {
  warm: number; cold: number;
  rain: number;
  snow: number;
  gale: number; from: number;
  sun: number;
  lat: number;
}
export interface Stores {
  rubble: number; ashlar: number; clay: number; timber: number; reed: number;
  slate: number; lime: number; iron: number; steel: number; glass: number;
}
export type Use = 'dwelling' | 'farm' | 'worship' | 'fort' | 'tomb' | 'store' | 'mill' | 'light' | 'work' | 'crossing' | 'mooring';
export interface Body {
  name: string; tall: number; wide: number; long: number; reach: number;
  lift: number; climb: number; step: number; span: number; mass: number;
}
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
  use: Use; people: number;
  built: number; now: number;
  wealth: number;
  land: number;
  craft: number;
  climate: Climate; stores: Stores; soilBearing: number;
  habit: number;
  neglect: number;
  robbed?: number;
}
export interface Standing {
  footprint: Point2[][];
  doors: { at: [number, number, number]; faces: number }[];
  height: number;
  signs: { kind: 'smoke' | 'lamp' | 'light'; at: [number, number, number] }[];
  level: { outline: Point2[]; z: number; slope: number }[];
  debris: number;
  margin: number;
}
