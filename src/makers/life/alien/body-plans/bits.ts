// source: cloud/studio-life d31d98f8d studio-life/bits.ts
import { Mesh, type Vector3 } from '../biochemistry/bodies.ts';
import { blob } from '../genomes/accrete.ts';
export { BANDS, type Band, World } from '../biochemistry/matter.ts';
export const Mesh2 = () => { const mesh = new Mesh(); return { mesh, puff: (c: Vector3, r: number, mat: number, k: number) => blob(mesh, c, r, mat, [0.2, 0.1, 1], 0.7, 0, 9, 0.45, k) }; };
