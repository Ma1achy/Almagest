// source: cloud/wild-worlds living-ground/kit.ts
import { type Affine, type Material as Plain, Scene as PlainScene, type Vector3, mul } from '../../flora/growth/kit';
import type { Bare, Trees } from './place.ts';
import type { Land } from '../wild-worlds/land.ts';
import type { Rock } from '../wild-worlds/solids.ts';
export * from '../../flora/growth/kit';
export interface Material extends Plain {   kind: number; /** Light given off, per steradian and square metre, in the units of the sunlight; `held`: lamps stand for it, so only the eye sees the surface itself. */ emit?: Vector3; held?: boolean }
/** A small source of light: place, width, strength per steradian. */
export interface Lamp { p: Vector3; r: number; i: Vector3 }
export interface Fog { kind: number; c: Vector3; r: Vector3; dens: number; size: number; seed: number; q?: number[] }
export interface Sheet { z: number; loss: Vector3; rip: number }
export const LOOK: { around: boolean; last?: 'ground' | 'water' } = { around: false };
export class Enough extends Error { constructor(readonly scene: Scene) { super('enough'); } }
export class Scene extends PlainScene {
  declare mat: Material[]; lamps: Lamp[] = []; fog: Fog[] = []; lampCell = 3;
    trees: (Trees & { base?: Affine })[] = []; bare?: Bare; land?: Land; waters: Sheet[] = []; pools?: (x: number, y: number, fp: number) => { z: number; water: number } | null;
    people?: string;
    sheen?: number;
    rocks: Rock[] = [];
  override material(name: string, m: () => Material): number { return super.material(name, m); }
    base?: Affine;
  override put(obj: number, m: Affine, tint?: Vector3, share?: [number, number]): void { const a = this.base ? mul(this.base, m) : m; super.put(obj, a, tint, share); this.tints.push(tint ?? [1, 1, 1]); }
  private readonly tints: Vector3[] = [];
    copies(f: (obj: number, m: Affine, tint: Vector3) => void): void { let i = 0; this.instances((obj, m) => f(obj, m, this.tints[i++]!)); }
}
