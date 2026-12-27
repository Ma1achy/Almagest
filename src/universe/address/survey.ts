import { LIT_BYTES, type Sky, type Trace } from '../catalogue/index';
import { sample, spacing } from './field';
import { hostBytes } from '../catalogue/hosts';
import { TILE, type Cone, type FarEntries, type LatticeCell, type Vec3 } from '../interface';
import type { Web } from '../web/tree';

export interface CellReading extends LatticeCell {
  asked: boolean;
  made: boolean;
  held: boolean;
  late: boolean;
  haloes: number;
  bytes: number;
}
export interface Survey {
  cells: CellReading[];
  field: Float32Array;
  faint: FarEntries;
  ranks: Map<string, number>;
}

function density(web: Web) {
  const points: number[] = [];
  for (const { level, cell, total } of web.held.values()) {
    const step = TILE / 12;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) for (let k = 0; k < 12; k++) {
      const at = [i, j, k].map((v, a) => cell[a]! * TILE + (v + .5) * step) as Vec3;
      const contrast = sample(total, 0, ...at);
      if (contrast > 0) points.push(...at.map(x => x * spacing(level)), contrast);
    }
  }
  return Float32Array.from(points);
}

/** The parts of a stream, and after the last of them what became of every tile. */
export function* survey(sky: Sky, cone: Cone): Generator<FarEntries & { survey?: Survey }> {
  const trace: Trace = { asked: new Map(), made: new Set(), late: new Set(), missed: [], faint: [] };
  yield* sky.stream(cone, trace);
  const { asked, made, late, faint } = trace;
  const cells: CellReading[] = [], ranks = new Map<string, number>();
  const bytesOf = (key: string) => sky.web.held.get(key)?.bytes ?? 0;
  for (const [key, tile] of sky.tiles) {
    let bytes = hostBytes(tile) + bytesOf(key);
    for (const [rank, family] of sky.families.get(tile) ?? []) {
      bytes += family.lit.length * LIT_BYTES;
      const at = tile.lattice.subarray(3 * rank, 3 * rank + 3);
      ranks.set([tile.level, ...at, tile.slot[rank]].join('/'), rank);
    }
    cells.push({ level: tile.level, cell: tile.cell, asked: asked.has(key), made: made.has(key), held: true,
      late: false, haloes: tile.count, bytes });
  }
  for (const [key, knot] of sky.web.held) if (!sky.tiles.has(key) && !asked.has(key)) {
    cells.push({ level: knot.level, cell: knot.cell, asked: false, made: false, held: true, late: false, haloes: 0, bytes: knot.bytes });
  }
  for (const [key, cell] of asked) if (!sky.tiles.has(key)) {
    const bytes = bytesOf(key);
    cells.push({ ...cell, asked: true, made: made.has(key), held: bytes > 0, late: late.has(key), haloes: 0, bytes });
  }
  yield Object.assign(sky.pack([], null), { survey: { cells, field: density(sky.web), faint: sky.pack(faint, null), ranks } });
}
