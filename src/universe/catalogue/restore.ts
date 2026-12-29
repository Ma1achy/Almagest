import { attempt, failed, succeeded, type Result } from '../../core/result';
import { TILE, type Vec3 } from '../interface';
import { isCellIndex } from '../rows';
import { COARSEST, spacing } from '../address/field';
import { DEEPEST, SUBS, type HostTile } from './hosts';

export type SavedTileFault = { kind: 'format'; message: string } | { kind: 'universe'; message: string; seed: number };
export function restoreTiles(saved: ArrayBuffer, seed: number, key: string, legacy: boolean): Result<HostTile[], SavedTileFault> {
  const damaged = { kind: 'format', message: 'The saved galaxies are damaged' } as const;
  if (saved.byteLength < 4) return failed(damaged);
  const n = new DataView(saved).getUint32(0, true);
  if (n > saved.byteLength - 4) return failed(damaged);
  const header = attempt(() => JSON.parse(new TextDecoder().decode(new Uint8Array(saved, 4, n))) as unknown, () => damaged);
  if (!header.ok) return header;
  if (!Array.isArray(header.value) || ![1, 2].includes(header.value[0]) || !Array.isArray(header.value[2])) return failed(damaged);
  const [version, original, head, recipe] = header.value;
  if (original !== seed || (version === 1 ? !legacy : recipe !== key)) return failed({ kind: 'universe', message: 'The saved galaxies belong to another universe', seed });
  const tiles: HostTile[] = [];
  let o = 4 + n;
  const decoded = attempt((): Result<HostTile[], SavedTileFault> => {
    const take = <T>(Make: { new(b: ArrayBuffer): T; BYTES_PER_ELEMENT: number }, count: number) => {
      const start = o;
      o += count * Make.BYTES_PER_ELEMENT;
      return new Make(saved.slice(start, o));
    };
    for (const row of head) {
      if (!Array.isArray(row) || row.length !== 5) return failed(damaged);
      const [level, cell, count, top, has] = row as [number, Vec3, number, number, number];
      if (!Number.isSafeInteger(level) || level < COARSEST || level > DEEPEST || !Array.isArray(cell) || cell.length !== 3
        || !cell.every(c => isCellIndex(c * TILE) && isCellIndex(Math.floor(c * TILE * spacing(level))))
        || !Number.isSafeInteger(count) || count < 0 || !Number.isFinite(top) || (has !== 0 && has !== 1)) return failed(damaged);

      const at = take(Float64Array, 3 * count), box = take(Float64Array, 6), below = has ? take(Float64Array, 48 * SUBS) : undefined, name = take(Uint32Array, 2 * count), pull = take(Float32Array, 3 * count), pull2 = take(Float32Array, 3 * count);
      const t: HostTile = { level, cell, corner: cell.map(c => c * spacing(level) * TILE) as Vec3, count, at, box, below, name, pull, pull2, logM: take(Float32Array, count), speed: take(Float32Array, count), born: take(Float32Array, count), lattice: take(Int32Array, 3 * count), slot: take(Uint8Array, count), top };
      if (o > saved.byteLength) return failed(damaged);
      tiles.push(t);
    }
    return o === saved.byteLength ? succeeded(tiles) : failed(damaged);
  }, () => damaged);
  return decoded.ok ? decoded.value : decoded;
}
