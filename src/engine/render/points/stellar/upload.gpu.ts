import { RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../../../makers/cosmos/galaxy/types';

interface BufferWriter {
  writeBuffer(buffer: GPUBuffer, offset: number, data: ArrayBuffer, from: number, length: number): void;
}

export class StellarUpload {
  private buffer?: GPUBuffer;
  private start = -1;
  private sent = new Uint32Array(0);
  private length = 0;
  version = 0;

  invalidate() {
    this.buffer = undefined;
    this.length = 0;
  }

  write(queue: BufferWriter, buffer: GPUBuffer, start: number, data: Float32Array, count: number, projected: boolean) {
    if (!count) { this.invalidate(); return; }
    const moved = buffer !== this.buffer || this.start !== start;
    if (!moved && !projected) return;
    const words = new Uint32Array(data.buffer, data.byteOffset, count * stride);
    const known = moved ? 0 : Math.min(this.length, words.length);
    if (this.sent.length < words.length) {
      const next = new Uint32Array(data.length);
      next.set(this.sent.subarray(0, known));
      this.sent = next;
    }
    const same = (i: number) => {
      if (i >= known) return false;
      for (let j = i; j < i + stride; j++) if (words[j] !== this.sent[j]) return false;
      return true;
    };
    for (let i = 0; i < words.length;) {
      if (same(i)) { i += stride; continue; }
      const first = i;
      do { i += stride; } while (i < words.length && !same(i));
      queue.writeBuffer(buffer, 4*(start * stride + first), data.buffer as ArrayBuffer, data.byteOffset + 4*first, 4*(i-first));
      this.sent.set(words.subarray(first, i), first);
      this.version++;
    }
    this.length = words.length;
    this.buffer = buffer;
    this.start = start;
  }
}
