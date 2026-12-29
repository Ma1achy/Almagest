/** What the makers of these bodies stand on (living-ground/kit.ts on cloud/aliens-2): the small meshes of src/flora/kit, a skin that knows its place at rest and its bones, and the list a dressed body is written into. */
import { Mesh as Plain, type Affine, type V3 } from '../../flora/kit';
export { type Affine, type V3, Rand, TAU, UNIT, add, basis, clamp, cross, dot, len, mad, mix, noise, rot, sat, scale, smooth, sub, unit } from '../../flora/kit';
export { hash4 } from '../../photometric/body/land/noise';

/** Four bones and their shares, for each point: b0, w0, b1, w1 and so on. */
export type Hold = readonly number[];
export class Mesh extends Plain {
  /** Of a moving skin: place of each point at rest, and 16 bytes on what the skin is like there. */ rest?: Float32Array; aux?: Uint8Array;
  /** Eight numbers a point (Hold). */ hold: number[] = [];
}
/** One hold out of several: the four largest shares, sum 1. */
export function held(l: readonly (readonly [Hold, number])[]): number[] {
  const by = new Map<number, number>(); for (const [h, k] of l) for (let i = 0; i < h.length; i += 2) if (h[i + 1]! * k > 0) by.set(h[i]!, (by.get(h[i]!) ?? 0) + h[i + 1]! * k);
  const four = [...by].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = four.reduce((s, x) => s + x[1], 0) || 1; return [0, 1, 2, 3].flatMap(i => four[i] ? [four[i]![0], four[i]![1] / sum] : [0, 0]);
}
/** `kind`: 4 plain, 6 clear crystal, 10 eye, 11 hair, 12 thin skin with light through it, 13 covering of a body: the makers' own numbers; living.wgsl has their laws. */
export interface Material { kind: number; refl: V3; /** Light let through; of a crystal: loss for each metre. */ tran?: V3; rough?: number; f0?: number; vein?: number; nv?: number; bump?: number; moss?: number; spot?: number; lichen?: number; /** Light given off, for each steradian and square metre, in units of the sunlight, of which there are 20. */ emit?: V3; /** Instead: its row of the pool, number for number. */ raw?: readonly number[] }
/** Hair: strands of four points, width at the root, two square-root coded colours, and the hold of each strand. */
export interface Rods { n: number; p: Float32Array; w: Float32Array; c: Uint8Array; hold: Float32Array; mat: number; /** Of a pelt: width at the tip; then the bytes are its pigments (animals-2/coat.rs, `Strand`). */ tip?: Float32Array }
export interface Part { mesh?: number; rods?: number; m: Affine }
export class Scene {
  mat: Material[] = []; mesh: Mesh[] = []; rods: Rods[] = []; obj: Part[][] = []; private readonly mats = new Map<string, number>();
  material(name: string, m: () => Material): number { let i = this.mats.get(name); if (i === undefined) { i = this.mat.push(m()) - 1; this.mats.set(name, i); } return i; }
  add(m: Mesh): number { return this.mesh.push(m) - 1; }
  object(p: Part[]): number { return this.obj.push(p) - 1; }
}
