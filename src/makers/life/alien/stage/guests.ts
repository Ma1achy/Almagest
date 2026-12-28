// source: cloud/studio-worlds 4547f3268 studio-worlds/guests.ts
import type { Scene, Vector3 } from '../living-ground/kit.ts';
import type { Field } from './fields.ts';
import type { Mark, Marks } from './marks.ts';
import type { Stage } from './index.ts';
export interface Guest { thing: string; at?: number[][]; on?: number; per?: number; d?: number; share?: number; r?: [number, number]; where?: Field;   mark?: Mark; z?: [number, number]; size?: [number, number]; foot?: number; sink?: number; skip?: string[]; forms?: number; yaw?: number; loose?: number; level?: number; t?: number }
export interface Town { people: string; layers: Record<string, unknown>[] }
export type Host = (sc: Scene, s: Stage, list: Guest[], land: (x: number, y: number, fp: number) => number, stood: { x: number; y: number; z: number; R: number; tall: number; yaw: number }[][], eye: Vector3, pix: number, seen: (x: number, y: number, r: number) => boolean, marks: (m: Mark) => Marks) => number;
export type Founder = (sc: Scene, t: Town, seed: number, land: (x: number, y: number, fp: number) => number, eye: Vector3, R: number) => number;
