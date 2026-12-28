import { broken } from '../../../core/result';
import toward from './toward.wgsl?raw';
import { fieldCode, frameAt, type Vector3, type VolAt } from './sky';

export const towardCode = () => `${fieldCode()}\n${toward}`;
export const FILL_BYTES = 112, FILL_TILE = 64;
/** Struct Fill of toward.wgsl. `eye`: direction of the point under it, which the frame stands on; `star`: toward it, planet axes. */
export function fillWords(o: { eye: Vector3; star: Vector3; vol: VolAt; first: number; level: number; x: number; y: number }): ArrayBuffer {
  const b = new ArrayBuffer(FILL_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.eye, [E, N] = frameAt(Z), on = (v: Vector3) => [E, N, Z].map(a => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]), [e, n] = frameAt(o.vol.c), v = o.vol;
  f.set([...on(v.c), 0, ...on(e), 0, ...on(n), 0, ...on(o.star), 0, 2 * v.half / v.cells, v.half, v.top, 0]); u.set([o.first, v.cells, v.levels, o.level, o.x, o.y, FILL_TILE, 0], 20); return b;
}
export const volBytes = (v: VolAt) => { if (v.cells % 2) broken('A block of star depth needs an even number of cells a side'); return 2 * v.cells * v.cells * v.levels; };
