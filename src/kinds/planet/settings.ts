import { type Vector3 } from './data';

export interface Camera { at: Vector3; alt: number; fwd: Vector3; up: Vector3; fov: number;   axes?: readonly [Vector3, Vector3] }     // at: unit direction from the planet's centre, km, body axes; fov across, rad
export interface Settings { block: number; quality: number; lightSide: number; lightSlices: number; lightPerFrame: number; shadowSteps: number; farSteps: number; /** Pixel size, km, from which whole columns replace the walk through billows. */ farFrom: number; count: boolean;   solid: boolean; top: number;   footprint: number; /** Cloud alone, for a caller that has ground and air of its own (kinds/planet/cloud/pass.gpu.ts): `history` and `sunDepth` are what it reads. */ part?: boolean }
export const REFERENCE: Settings = { block: 1, quality: 2, lightSide: 512, lightSlices: 32, lightPerFrame: 32, shadowSteps: 24, farSteps: 160, farFrom: 1.2, count: false, solid: false, top: 19, footprint: 1 };
export const DEFAULT: Settings = { block: 4, quality: 1, lightSide: 256, lightSlices: 24, lightPerFrame: 6, shadowSteps: 12, farSteps: 48, farFrom: 0.7, count: false, solid: false, top: 19, footprint: 1 };
export const CHEAP: Settings = { block: 4, quality: 0.6, lightSide: 192, lightSlices: 16, lightPerFrame: 2, shadowSteps: 8, farSteps: 24, farFrom: 0.45, count: false, solid: false, top: 19, footprint: 1 };
export type Sources = Record<'air-view' | 'cloud-light' | 'cloud-march' | 'cloud-resolve' | 'planet-frame', string> & {   'cloud-blend'?: string };
