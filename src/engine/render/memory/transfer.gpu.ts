import { COPY_BYTES, chunkBytes, type CopyBudget } from './room';
import { scatterOn } from './scatter.gpu';

export interface Move { readonly from: number; readonly to: number; readonly bytes: number }

export class Transfer {
  private position = 0;
  private offsetBytes = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly label: string,
    private readonly moves: readonly Move[],
    private readonly encode: (encoder: GPUCommandEncoder, moves: readonly Move[]) => (() => void) | undefined,
    private readonly alignment = 4,
  ) {}

  send(budget: CopyBudget): boolean {
    let position = this.position, offset = this.offsetBytes;
    let held: Move[] = [], heldBytes = 0;
    const submit = () => {
      if (held.length) {
        const encoder = this.device.createCommandEncoder({ label: this.label }), sent = this.encode(encoder, held);
        this.device.queue.submit([encoder.finish()]);
        sent?.();
      }
      held = [];
      heldBytes = 0;
    };
    while (position < this.moves.length) {
      const move = this.moves[position]!;
      if (offset < move.bytes) {
        const bytes = chunkBytes(move.bytes - offset, Math.min(budget.leftBytes, COPY_BYTES - heldBytes), this.alignment);
        if (!bytes && held.length && budget.leftBytes >= this.alignment) { submit(); continue; }
        if (!bytes) break;
        held.push({ from: move.from + offset, to: move.to + offset, bytes });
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
  return new Transfer(device, label, moves, (encoder, held) => scatterOn(device).encode(encoder, label, from, to, held));
}

// source: W3C WebGPU 21.2, what writeBuffer takes goes to the chip with the next submission, so an empty one ends a piece
export function writeInPieces(queue: GPUQueue, buffer: GPUBuffer, at: number, data: ArrayBufferLike, from: number, bytes: number) {
  for (let sent = 0; sent < bytes; sent += COPY_BYTES) {
    if (sent) queue.submit([]);
    queue.writeBuffer(buffer, at + sent, data as ArrayBuffer, from + sent, Math.min(COPY_BYTES, bytes - sent));
  }
}
