import { moveOnChip, roomyBuffer } from '../../memory/grown.gpu';
import type { FlatEdits, FlatRows } from './index';

export type { FlatEdits, FlatRows };

export function uploadRows(rows: FlatRows, queue: GPUQueue, buffer: GPUBuffer, fresh: boolean) {
  return rows.flush(fresh, (from, to) => {
    queue.writeBuffer(buffer, 4 * from, rows.words.buffer, 4 * from, 4 * (to - from));
  });
}

export const mostRowBytes = ({ limits }: GPUDevice) => Math.min(limits.maxBufferSize, limits.maxStorageBufferBindingSize);

export class RowTable {
  buffer?: GPUBuffer;
  made = 0;
  constructor(private readonly device: GPUDevice, private readonly label: string) {}
  get bytes() { return this.buffer?.size ?? 0; }

  send(rows: FlatRows, leastBytes = 4 * rows.stride) {
    const { device, label } = this, before = this.buffer, need = Math.max(leastBytes, rows.bytes);
    if (!before || before.size < need) {
      const next = this.buffer = roomyBuffer(device, label, need, mostRowBytes(device));
      this.made++;
      if (before) moveOnChip(device, label + ' move', before, next, [{ from: 0, to: 0, bytes: before.size }]);
      before?.destroy();
    }
    return uploadRows(rows, device.queue, this.buffer!, !before);
  }

  destroy() { this.buffer?.destroy(); this.buffer = undefined; }
}
