import type { FlatEdits, FlatRows } from './index';

export type { FlatEdits, FlatRows };

export function uploadRows(rows: FlatRows, queue: GPUQueue, buffer: GPUBuffer, fresh: boolean) {
  return rows.flush(fresh, (from, to) => {
    queue.writeBuffer(buffer, 4 * from, rows.words.buffer, 4 * from, 4 * (to - from));
  });
}
