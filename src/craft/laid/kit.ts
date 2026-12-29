/** From the old makers' kit (living-ground/kit.ts) to laid scenes: a mesh in the neutral form, and one placing after another. */
import type { LaidMesh } from './scene';

/** What its Mesh has, whichever branch it came with. */
interface KitMesh { nv: number; nt: number; p: { a: ArrayLike<number> }; q: { a: ArrayLike<number> }; t: { a: ArrayLike<number> }; c: { a: ArrayLike<number> }; f: { a: ArrayLike<number> }; m: ArrayLike<number> }
type Affine = number[];
export const laidMesh = (M: KitMesh): LaidMesh => ({ corners: M.nv, triangles: M.nt, p: M.p.a, n: M.q.a, t: M.t.a, c: M.c.a, f: M.f.a, m: M.m });
export const times = (a: Affine, b: Affine): Affine => { const o: number[] = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(a[4 * r]! * b[c]! + a[4 * r + 1]! * b[4 + c]! + a[4 * r + 2]! * b[8 + c]! + (c === 3 ? a[4 * r + 3]! : 0)); return o; };
