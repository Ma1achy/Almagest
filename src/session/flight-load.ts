import { UNIVERSE_CELL_PC, type Frame } from '../core/frames';
import { NOW, placeOf, type Sky } from '../universe/catalogue';
import { spacing } from '../universe/field';
import { LEAST } from '../universe/hosts';
import { ENTRY_BYTES, TILE, type FarEntries, type LatticeCell, type Vec3 } from '../universe/interface';
import { webCentreMpc, webRadiusMpc } from './flight-web';

export interface Preparation {
  part: string;
  worker: string;
  madeMs: number;
}

export interface Delivery extends LatticeCell {
  worker: string;
  elapsedMs: number;
  madeMs: number;
  galaxies: number;
  total: number;
}

export function loadWeb(sky: Sky, worker: string, nowMs: () => number,
  deliver: (cell: Delivery, rows: FarEntries) => void, radiusMpc = webRadiusMpc, centreMpc = webCentreMpc) {
  const cells: Delivery[] = [];
  const start = nowMs();
  let total = 0, before = start;
  sky.around(placeOf(centreMpc), radiusMpc, NOW, LEAST[2], (key, rows) => {
    const end = nowMs();
    total += rows.count;
    const cell = { ...key, worker, elapsedMs: end - start, madeMs: end - before, galaxies: rows.count, total };
    cells.push(cell);
    deliver(cell, rows);
    before = nowMs();
  });
  return cells;
}

export function cellBounds(key: LatticeCell) {
  const edge = TILE * spacing(key.level) * UNIVERSE_CELL_PC;
  const lo = key.cell.map(x => x * edge) as Vec3;
  return { level: key.level, lo, edge, missing: false };
}

interface Marks {
  space(frame: Frame, cell: Vec3): number;
  mark(space: number, x: number, y: number, z: number, colour: number, sizePx: number, form: number, haloMassSun: number): void;
}

export function webMarks(out: Marks, root: Frame, rows: FarEntries) {
  const origin = placeOf(webCentreMpc).cell;
  const space = out.space(root, origin), words = new DataView(rows.gpu);
  const pc = (i: number, axis: number) =>
    (words.getInt32(i * ENTRY_BYTES + 4 * axis, true) - origin[axis]! + rows.offset[3 * i + axis]!) * UNIVERSE_CELL_PC;
  for (let i = 0; i < rows.count; i++) out.mark(space, pc(i, 0), pc(i, 1), pc(i, 2), 0xffffffff, 1,
    words.getUint16(i * ENTRY_BYTES + 18, true) >> 4 & 15, rows.rank[i]!);
}
