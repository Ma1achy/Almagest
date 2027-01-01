import { broken } from '../../../../core/result';
import { bufferBacking, type Backing } from '../../memory/backing.gpu';
import { moveOnChip, type Move } from '../../memory/grown.gpu';
import { CopyBudget, tableStepBytes } from '../../memory/room';
import { parted } from './ahead';
import { writeRows } from './ahead.gpu';
import type { FlatEdits, FlatRows } from './index';

export type { FlatEdits, FlatRows };

export function uploadRows(rows: FlatRows, queue: GPUQueue, buffer: GPUBuffer, fresh: boolean) {
  return rows.flush(fresh, (from, to) => {
    writeRows(queue, buffer, 4 * from, rows.words.buffer, 4 * from, 4 * (to - from));
  });
}

export const mostRowBytes = ({ limits }: GPUDevice) => Math.min(limits.maxBufferSize, limits.maxStorageBufferBindingSize);

type Edits = readonly (FlatEdits | undefined)[];
const tables = new WeakMap<FlatRows, RowTable>();

export function rowsNeedRoom(rows: readonly FlatRows[], edits: Edits) {
  return edits.some((edit, i) => {
    const group = rows[i]!, table = tables.get(group);
    return edit && table && !table.fits(4 * edit.count * group.stride);
  });
}

export function prepareRowTables(rows: readonly FlatRows[], edits: Edits, budget: CopyBudget, nowS: number) {
  let changed = false, waiting = false;
  for (const [i, group] of rows.entries()) {
    const table = tables.get(group);
    if (!table) continue;
    const before = table.buffer, need = 4 * group.stride * Math.max(1, group.count, edits[i]?.count ?? 0);
    if (need > table.limitBytes) continue;
    table.prepare(group, need, budget, nowS);
    changed ||= before !== table.buffer;
    waiting ||= !table.fits(need);
  }
  return { changed, waiting };
}

export class RowTable {
  private store?: Backing<GPUBuffer>;
  private rows?: FlatRows;
  made = 0;
  constructor(private readonly device: GPUDevice, private readonly label: string) {}
  get limitBytes() { return mostRowBytes(this.device); }
  get bytes() { return this.store?.bytes ?? 0; }
  get buffer() { return this.store?.resource; }
  fits(bytes: number) { return !this.store?.changing && bytes <= (this.buffer?.size ?? 0); }

  prepare(rows: FlatRows, need: number, budget: CopyBudget, nowS?: number) {
    const before = this.buffer;
    const limit = mostRowBytes(this.device);
    if (need > limit) broken('Check the row count against the binding limit before uploading');
    if (!this.store) this.store = bufferBacking(this.device, this.label, limit, 0, need, tableStepBytes(need));
    else this.store.advance(need, () => before!.size, budget, nowS, tableStepBytes(need));
    if (this.buffer !== before) {
      this.made++;
      if (before && before.size > this.buffer!.size) rows.trimmed(this.buffer!.size);
    }
  }

  send(rows: FlatRows, leastBytes = 4 * rows.stride) {
    const { device, label } = this, before = this.buffer, need = Math.max(leastBytes, rows.bytes);
    if (this.rows !== rows || tables.get(rows) !== this) {
      if (this.rows && tables.get(this.rows) === this) tables.delete(this.rows);
      tables.set(rows, this);
      this.rows = rows;
    }
    if (!before) this.prepare(rows, need, new CopyBudget());
    else if (before.size < need) broken('Prepare the larger row table before accepting the edit');
    const { ahead } = rows, store = this.store!;
    const moves = new Map<GPUBuffer, Move[]>();
    const write = (from: number, to: number) => store.write(buffer =>
      writeRows(device.queue, buffer, 4 * from, rows.words.buffer, 4 * from, 4 * (to - from)));
    const bytes = rows.flush(!before, (from, to) => {
      if (!ahead) write(from, to);
      else parted(from, to, ahead.runs,
        run => {
          let group = moves.get(run.buffer);
          if (!group) moves.set(run.buffer, group = []);
          group.push({ from: 4 * run.at, to: 4 * run.from, bytes: 4 * (run.to - run.from) });
        }, write);
    });
    if (ahead) {
      for (const [from, group] of moves) store.write(buffer => moveOnChip(device, label + ' in place', from, buffer, group));
      rows.trimAhead();
    }
    return bytes;
  }

  destroy() {
    if (this.rows && tables.get(this.rows) === this) tables.delete(this.rows);
    this.rows = undefined;
    this.store?.destroy();
    this.store = undefined;
  }
}
