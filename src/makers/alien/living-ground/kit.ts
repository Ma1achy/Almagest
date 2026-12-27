/** The engine's copy of the old kit, and what only imagined worlds fill: things that stand in a frame of their own, lamps, fog, and materials that give off light (cloud/wild-worlds, living-ground/kit.ts). */
import { type Affine, type Material as Plain, Scene as PlainScene, type V3, mul } from '../../flora/growth/kit';
import type { Bare, Trees } from './place.ts';
import type { Land } from '../wild-worlds/land.ts';
import type { Rock } from '../wild-worlds/solids.ts';
export * from '../../flora/growth/kit';
export interface Material extends Plain { /** 5 rock asked in space: refl and tran are its two kinds of bed, nv the bed thickness, bump the relief, moss green, lichen crusts, spot stains, tex 1: moves with its object. 6 clear crystal: tran is loss per metre, spot the cloudy share. 7 melt glass: tran is the dust, nv the width of its plates, moss how dusty. 8 soft tissue: nv its size, vein 1 for stems, spot how scaly. 9 bare ground of a wide view. */ kind: number; /** Light given off, per steradian and square metre, in the units of the sunlight; `held`: lamps stand for it, so only the eye sees the surface itself. */ emit?: V3; held?: boolean }
/** A small source of light: place, width, strength per steradian. */
export interface Lamp { p: V3; r: number; i: V3 }
/** A body of fog, or falling water. kind 0 puff, 1 fall, 2 layer. */
export interface Fog { kind: number; c: V3; r: V3; dens: number; size: number; seed: number; q?: number[] }
/** A level sheet of water: loss per metre, and how steep its ripples are. */
export interface Sheet { z: number; loss: V3; rip: number }
/** The old makers leave out what their one picture does not show. `around`: nothing is left out for lying to the side of it or behind the eye. */
/** `last`: what the scene stops at once it has been told (`Enough`), for who wants only its ground. */
export const LOOK: { around: boolean; last?: 'ground' | 'water' } = { around: false };
export class Enough extends Error { constructor(readonly scene: Scene) { super('enough'); } }
export class Scene extends PlainScene {
  declare mat: Material[]; lamps: Lamp[] = []; fog: Fog[] = []; lampCell = 3;
  /** Asked of the engine and not made here: trees, the bare ground, sheets of water (place.ts, ../wild-worlds/land.ts). */ trees: (Trees & { base?: Affine })[] = []; bare?: Bare; land?: Land; waters: Sheet[] = []; pools?: (x: number, y: number, fp: number) => { z: number; water: number } | null;
  /** The people whose place it is, where that is told: their warmth goes by it (../life/warm.ts). */ people?: string;
  /** What the bare land throws back like a face, where it is not that of soil. */ sheen?: number;
  /** Rock that stands on the land, by its solid (../wild-worlds/solids.ts). */ rocks: Rock[] = [];
  override material(name: string, m: () => Material): number { return super.material(name, m); }
  /** What is put while this is set stands in a frame of its own, such as a floating piece of land. */ base?: Affine;
  override put(obj: number, m: Affine, tint?: V3, share?: [number, number]): void { const a = this.base ? mul(this.base, m) : m; super.put(obj, a, tint, share); this.tints.push(tint ?? [1, 1, 1]); }
  private readonly tints: V3[] = [];
  /** Every copy with its tint. */ copies(f: (obj: number, m: Affine, tint: V3) => void): void { let i = 0; this.instances((obj, m) => f(obj, m, this.tints[i++]!)); }
}
