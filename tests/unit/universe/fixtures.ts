// Made galaxies, and a reader of the sky's buffer that goes through it as sky-layers.wgsl and field-tiles.wgsl do.
import { ballShare, plainLight, type Seen } from '../../../src/universe/sky/index';
import type { Vec3 } from '../../../src/universe/interface';

export const galaxyAt = (at: Vec3, key = '9/0/0/0/0', more: Partial<Seen> = {}): Seen => ({ key, row: 0, name: [1, 2], at, axis: [0, 0.6, 0.8], turn: 0.2, z: 0, kind: 0, satellite: false, light: plainLight(2e10, 0.3), ball: ballShare(0.2, 0.3),
  ballKpc: 1, discKpc: 5, flat: 0.15, round: 0.7, dustPower: 0, dustK: 20, radio: 0, xray: 0, fade: 1, ...more });
/** All light of the records, nMgy: header weight times colour, each source once. `base`: index of the first row. */
export function fluxOf(d: Float32Array, base: number): number[] {
  const first = d[2]!, sum = [0, 0, 0], end = d[4]!;
  for (let o = 4 * first; o < end; o += 8) { const at = 4 * (d[o + 3]! - base); for (let c = 0; c < 3; c++) sum[c]! += d[3]! * d[at + c]! * d[o + 2]! ** 2; }
  return sum;
}
/** Is every record in exactly the tiles its circle's box touches, in both lists' order, inside the data? */
export function listed(d: Float32Array): boolean {
  const [nx, ny, first] = [d[0]!, d[1]!, d[2]!], records = (d[4]! - 4 * first) / 8, seen = Array.from({ length: records }, () => new Set<number>());
  for (let t = 0; t < nx * ny; t++) {
    const [at, n, sharp, m] = d.subarray(4 + 4 * t, 8 + 4 * t) as unknown as [number, number, number, number], all = [...d.subarray(at, at + n)];
    if (all.some((v, i) => i && v <= all[i - 1]!) || [...d.subarray(sharp, sharp + m)].some(v => !all.includes(v))) return false;
    for (const v of all) seen[v / 2]!.add(t);
  }
  return seen.every((tiles, i) => {
    const [x, y] = d.subarray(4 * first + 8 * i) as unknown as [number, number], r = d[4 * first + 8 * i + 7]!;
    for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) if ((x + r >= 16 * u && x - r < 16 * u + 16 && y + r >= 16 * v && y - r < 16 * v + 16) !== tiles.has(v * nx + u)) return false;
    return true;
  });
}
