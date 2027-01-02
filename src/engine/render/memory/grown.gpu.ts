import { WITH_ROOM } from './room';

// source: ESTIMATE, so much of a copy is one submission, a millisecond or less of an M3
const COPY_BYTES = 8 << 20;
const WHOLE_BYTES = 16;

export interface Move { readonly from: number; readonly to: number; readonly bytes: number }

export function roomyBuffer(device: GPUDevice, label: string, bytes: number, limit: number, wanted = WITH_ROOM * bytes) {
  const { STORAGE, COPY_DST, COPY_SRC } = GPUBufferUsage, whole = (n: number) => WHOLE_BYTES * Math.ceil(Math.max(1, n) / WHOLE_BYTES);
  return device.createBuffer({ label, size: Math.max(whole(bytes), Math.min(WHOLE_BYTES * Math.floor(limit / WHOLE_BYTES), whole(wanted))), usage: STORAGE | COPY_DST | COPY_SRC });
}

export function moveOnChip(device: GPUDevice, label: string, from: GPUBuffer, to: GPUBuffer, moves: readonly Move[]) {
  let encoder = device.createCommandEncoder({ label }), left = COPY_BYTES;
  for (const move of moves) for (let at = 0; at < move.bytes;) {
    const bytes = Math.min(left, move.bytes - at);
    encoder.copyBufferToBuffer(from, move.from + at, to, move.to + at, bytes);
    at += bytes;
    if (left -= bytes) continue;
    device.queue.submit([encoder.finish()]);
    encoder = device.createCommandEncoder({ label });
    left = COPY_BYTES;
  }
  device.queue.submit([encoder.finish()]);
}
