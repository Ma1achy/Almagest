import { CopyBudget, WITH_ROOM } from './room';
import { bufferTransfer, type Move } from './transfer.gpu';

export type { Move };

const WHOLE_BYTES = 16;
export const wholeBytes = (n: number) => WHOLE_BYTES * Math.ceil(Math.max(1, n) / WHOLE_BYTES);

export function roomyBuffer(device: GPUDevice, label: string, bytes: number, limit: number, wanted = WITH_ROOM * bytes) {
  const { STORAGE, COPY_DST, COPY_SRC } = GPUBufferUsage;
  return device.createBuffer({ label, size: Math.max(wholeBytes(bytes), Math.min(WHOLE_BYTES * Math.floor(limit / WHOLE_BYTES), wholeBytes(wanted))), usage: STORAGE | COPY_DST | COPY_SRC });
}

export function moveOnChip(device: GPUDevice, label: string, from: GPUBuffer, to: GPUBuffer, moves: readonly Move[]) {
  const transfer = bufferTransfer(device, label, from, to, moves);
  while (!transfer.send(new CopyBudget())) continue;
}
