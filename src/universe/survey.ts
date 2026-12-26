import { LIT_BYTES, type Sky } from './catalogue';
import { sample, spacing } from './field';
import { hostBytes } from './hosts';
import { TILE, type Cone, type FarEntries, type LatticeCell, type Vec3 } from './interface';
import type { Web } from './web';

export interface CellReading extends LatticeCell {
  asked: boolean;
  made: boolean;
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

const traces = new WeakMap<Sky, NonNullable<Sky['trace']>>();
export function survey(sky: Sky, cone: Cone): FarEntries & { survey: Survey } {
  sky.trace = traces.get(sky) ?? { asked: new Map(), made: new Set(), missed: [], faint: [] };
  traces.set(sky, sky.trace);
  const { asked, made, faint } = sky.trace;
  let entries: FarEntries;
  try { entries = sky.look(cone); }
  finally { sky.trace = undefined; }
  const cells: CellReading[] = [], ranks = new Map<string, number>();
  for (const [key, tile] of sky.tiles) {
    let bytes = hostBytes(tile) + (sky.web.held.get(key)?.bytes ?? 0);
    for (const [rank, family] of sky.families.get(tile) ?? []) {
      bytes += family.lit.length * LIT_BYTES;
      const at = tile.lattice.subarray(3 * rank, 3 * rank + 3);
      ranks.set([tile.level, ...at, tile.slot[rank]].join('/'), rank);
    }
    cells.push({ level: tile.level, cell: tile.cell, asked: asked.has(key), made: made.has(key),
      late: false, haloes: tile.count, bytes });
  }
  for (const [key, knot] of sky.web.held) if (!sky.tiles.has(key) && !asked.has(key)) {
    cells.push({ level: knot.level, cell: knot.cell, asked: false, made: false, late: false, haloes: 0, bytes: knot.bytes });
  }
  for (const [key, cell] of asked) if (!sky.tiles.has(key)) {
    cells.push({ ...cell, asked: true, made: false, late: true, haloes: 0, bytes: sky.web.held.get(key)?.bytes ?? 0 });
  }
  return Object.assign(entries, { survey: { cells, field: density(sky.web), faint: sky.pack(faint, null), ranks } });
}
