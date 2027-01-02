import { COPY_BYTES, chunkBytes, type CopyBudget } from './room';

export interface Move { readonly from: number; readonly to: number; readonly bytes: number }

export class Transfer {
  private position = 0;
  private offsetBytes = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly label: string,
    private readonly moves: readonly Move[],
    private readonly encode: (encoder: GPUCommandEncoder, from: number, to: number, bytes: number) => void,
    private readonly alignment = 4,
  ) {}

  send(budget: CopyBudget): boolean {
    let position = this.position, offset = this.offsetBytes;
    let encoder: GPUCommandEncoder | undefined, heldBytes = 0;
    const submit = () => { if (encoder) this.device.queue.submit([encoder.finish()]); encoder = undefined; heldBytes = 0; };
    while (position < this.moves.length) {
      const move = this.moves[position]!;
      if (offset < move.bytes) {
        const bytes = chunkBytes(move.bytes - offset, Math.min(budget.leftBytes, COPY_BYTES - heldBytes), this.alignment);
        if (!bytes && encoder && budget.leftBytes >= this.alignment) { submit(); continue; }
        if (!bytes) break;
        encoder ??= this.device.createCommandEncoder({ label: this.label });
        this.encode(encoder, move.from + offset, move.to + offset, bytes);
        budget.leftBytes -= bytes;
        heldBytes += bytes;
        offset += bytes;
        if (offset < move.bytes) continue;
      }
      position++;
      offset = 0;
    }
    submit();
    this.offsetBytes = offset;
    this.position = position;
    return position === this.moves.length;
  }
}

export function bufferTransfer(device: GPUDevice, label: string, from: GPUBuffer, to: GPUBuffer, moves: readonly Move[]) {
  return new Transfer(device, label, moves, (encoder, start, at, bytes) => encoder.copyBufferToBuffer(from, start, to, at, bytes));
}

// source: W3C WebGPU 21.2, what writeBuffer takes goes to the chip with the next submission, so an empty one ends a piece
export function writeInPieces(queue: GPUQueue, buffer: GPUBuffer, at: number, data: ArrayBufferLike, from: number, bytes: number) {
  for (let sent = 0; sent < bytes; sent += COPY_BYTES) {
    if (sent) queue.submit([]);
    queue.writeBuffer(buffer, at + sent, data as ArrayBuffer, from + sent, Math.min(COPY_BYTES, bytes - sent));
  }
}
