import { retire } from '../gpu/memory/retired.gpu';
import { wholeBytes } from './grown.gpu';
import { StoreRoom, tableStepBytes } from './room';

export class RebuiltBuffers {
  private readonly rooms = new Map<string, StoreRoom>();
  nowS?: number;

  constructor(private readonly device: GPUDevice) {}

  clear() { this.rooms.clear(); }

  due(nowS: number) {
    for (const room of this.rooms.values()) if (room.due(nowS)) return true;
    return false;
  }

  ensure(current: GPUBuffer | undefined, bytes: number, usage: GPUBufferUsageFlags, label: string) {
    const { device } = this, { maxStorageBufferBindingSize, maxBufferSize } = device.limits;
    let room = this.rooms.get(label);
    if (!room) this.rooms.set(label, room = new StoreRoom(wholeBytes(0)));
    const limit = usage & GPUBufferUsage.STORAGE ? Math.min(maxBufferSize, maxStorageBufferBindingSize) : maxBufferSize;
    const need = wholeBytes(bytes);
    const size = current ? room.target(current.size, need, limit, this.nowS, tableStepBytes(need)) : need;
    if (current && current.size === size) return { buffer: current, changed: false };
    const buffer = device.createBuffer({ label, size: Math.max(need, size), usage });
    retire(device, current);
    return { buffer, changed: true };
  }
}
