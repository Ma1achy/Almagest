import type { Vector3 } from '../data';

export interface SeaBandPlan { L: number; k0: number; S: number; quick: number; up: number; side: number; /** direction of a swell, rad, or -99 */ swell: number; seed: number }
export interface SeaPlan { n: number; bands: SeaBandPlan[]; foamBands: number;   amp: Float32Array; /** strength by wind 0..70 m/s in halves, a row a band, then the tail */ table: Float32Array;   lie: Float32Array;
  Hs: number; depth: number; along: number; choppy: number; g: number; tension: number; index: number; water: Vector3; soak: Vector3; bubble: Vector3; foam: { on: boolean; sg: number; streak: number; dir: number; n: number; levels: [number, number, number][] };
  wind: { n: number; levels: [number, number, number][];   data: Uint16Array }; R: number }
export interface SeaSky { dome: { w: number; h: number; mips: Uint16Array[] }; haze: { w: number; h: number; data: Uint16Array; reach: number }; share: { n: number; data: Uint16Array; mean: number }; sun: Vector3; sky: Vector3; radius: number; star: Vector3 }
export interface SeaCamera { z: number; f: Vector3; r: Vector3; u: Vector3;   px: number }
export type SeaSources = Record<'sea-patch' | 'sea-fft' | 'sea-mips' | 'sea-foam' | 'sea-mesh' | 'sea-light', string>;
