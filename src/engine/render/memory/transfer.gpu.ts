import { chunkBytes, type CopyBudget } from './room';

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
    let encoder: GPUCommandEncoder | undefined;
    while (position < this.moves.length) {
      const move = this.moves[position]!;
      if (offset < move.bytes) {
        const bytes = chunkBytes(move.bytes - offset, budget.leftBytes, this.alignment);
        if (!bytes) break;
        encoder ??= this.device.createCommandEncoder({ label: this.label });
        this.encode(encoder, move.from + offset, move.to + offset, bytes);
        budget.leftBytes -= bytes;
        offset += bytes;
        if (offset < move.bytes) break;
      }
      position++;
      offset = 0;
    }
    if (encoder) this.device.queue.submit([encoder.finish()]);
    this.offsetBytes = offset;
    this.position = position;
    return position === this.moves.length;
  }
}

export function bufferTransfer(device: GPUDevice, label: string, from: GPUBuffer, to: GPUBuffer, moves: readonly Move[]) {
  return new Transfer(device, label, moves, (encoder, start, at, bytes) => encoder.copyBufferToBuffer(from, start, to, at, bytes));
}
