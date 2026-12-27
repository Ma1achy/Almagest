// source: cloud/aliens-2 living-ground/kit.ts
import { Mesh as Plain, type Affine, type Vector3 } from '../../flora/kit';
export { type Affine, type Vector3, Rand, TAU, UNIT, add, basis, clamp, cross, dot, len, mad, mix, noise, rot, sat, scale, smooth, sub, unit } from '../../flora/kit';
export { hash4 } from '../../land/noise';

export type Hold = readonly number[];
export class Mesh extends Plain {
  /** Of a moving skin: place of each point at rest, and 16 bytes on what the skin is like there. */ rest?: Float32Array; aux?: Uint8Array;
    hold: number[] = [];
}
export function held(l: readonly (readonly [Hold, number])[]): number[] {
  const by = new Map<number, number>(); for (const [h, k] of l) for (let i = 0; i < h.length; i += 2) if (h[i + 1]! * k > 0) by.set(h[i]!, (by.get(h[i]!) ?? 0) + h[i + 1]! * k);
  const four = [...by].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = four.reduce((s, x) => s + x[1], 0) || 1; return [0, 1, 2, 3].flatMap(i => four[i] ? [four[i]![0], four[i]![1] / sum] : [0, 0]);
}
export interface Material { kind: number; refl: Vector3;   tran?: Vector3; rough?: number; f0?: number; vein?: number; nv?: number; bump?: number; moss?: number; spot?: number; lichen?: number; /** Light given off, for each steradian and square metre, in units of the sunlight, of which there are 20. */ emit?: Vector3;   raw?: readonly number[] }
export interface Rods { n: number; p: Float32Array; w: Float32Array; c: Uint8Array; hold: Float32Array; mat: number;   tip?: Float32Array }
export interface Part { mesh?: number; rods?: number; m: Affine }
export class Scene {
  mat: Material[] = []; mesh: Mesh[] = []; rods: Rods[] = []; obj: Part[][] = []; private readonly mats = new Map<string, number>();
  material(name: string, m: () => Material): number { let i = this.mats.get(name); if (i === undefined) { i = this.mat.push(m()) - 1; this.mats.set(name, i); } return i; }
  add(m: Mesh): number { return this.mesh.push(m) - 1; }
  object(p: Part[]): number { return this.obj.push(p) - 1; }
}
