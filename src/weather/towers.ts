/** The settings of march/towers.wgsl: blocks of clouds grown in voxels (core/src/door.rs `grow`), heaps first. Lengths in km, axes the planet's. */
import { frameAt, type V3 } from './march/sky';

export interface GrownAt { c: V3; half: number; cells: number; levels: number; /** Its bricks of 16 cells: first one and how many, east, north and up. */ bricks: { lo: V3; n: V3 } }
export const TOWERS = 2, LOBES = 7, TOWER_BYTES = TOWERS * 16 * (5 + LOBES) + 16;
/** Texels of the table of bricks (cloud-bricks.ts), half of it for each block. */
export const WHERE = [64, 64, 32] as const;
/** A cell is twice as wide where it then covers no more than so many pixels: the lobes that make a cloud's edge are finer than any cell and are the same for all sizes. */
export const CELL_PX = 6;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], whole = (x: number) => x - 16 * Math.floor(x / 16);
/** `eye`: direction of the point under it. `flow`: wind that carries the lobes, km an hour; `hours` of the weather's clock, which stands at 48 for the lobes as they are. */
export function towerWords(o: { radiusKm: number; hours: number; eye: V3; altKm: number; /** What a pixel covers at 1 km. */ pix: number; flow: V3; blocks: readonly (GrownAt | null)[] }): Float32Array<ArrayBuffer> {
  const f = new Float32Array(TOWER_BYTES / 4), Z = o.eye, [E, N] = frameAt(Z), on = (v: V3): V3 => [dot(v, E), dot(v, N), dot(v, Z)], q = Z.map((z, k) => z * o.radiusKm - o.flow[k]! * (o.hours - 48)) as unknown as V3;
  if (o.blocks.length > TOWERS) throw new Error(`the march holds ${TOWERS} blocks of grown clouds`);
  o.blocks.forEach((b, i) => {
    if (!b) return; const at = 4 * (5 + LOBES) * i, [e, n] = frameAt(b.c), cell = 2 * b.half / b.cells;
    f.set([b.c, e, n].flatMap(v => [...on(v), dot(v, Z) * o.radiusKm]), at); if (b.bricks.n[0] > WHERE[0] || b.bricks.n[1] > WHERE[1] || b.bricks.n[2] > WHERE[2] / TOWERS) throw new Error('a block of grown clouds has more bricks than their table');
    f.set([b.half, cell, b.cells, b.levels], at + 12); f.set([...b.bricks.lo, 2 * cell / (CELL_PX * Math.max(o.pix, 1e-9))], at + 44);
    for (let k = 0, l = 3.4 * cell; k < LOBES; k++, l /= 2.05) f.set([whole((0.8 * q[0] + 0.6 * q[1]) / l + 5.1 * k), whole((0.8 * q[1] - 0.6 * q[0]) / l), whole(q[2] / l - 3.3 * k), 1 / l], at + 16 + 4 * k);
  });
  f[4 * (5 + LOBES) * TOWERS + 2] = o.altKm; return f;
}
