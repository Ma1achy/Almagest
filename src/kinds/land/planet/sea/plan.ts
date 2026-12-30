import type { Vector3 } from '../data';

export interface SeaBandPlan { L: number; k0: number; S: number; quick: number; up: number; side: number; swell: number; seed: number }
export interface SeaPlan {
  n: number; bands: SeaBandPlan[]; foamBands: number; amp: Float32Array; table: Float32Array; lie: Float32Array;
  Hs: number; depth: number; along: number; choppy: number; g: number; tension: number; index: number;
  water: Vector3; soak: Vector3; bubble: Vector3;
  foam: { on: boolean; sg: number; streak: number; dir: number; n: number; levels: [number, number, number][] };
  wind: { n: number; levels: [number, number, number][]; data: Uint16Array };
  R: number;
}
