import { POINT_BYTES } from '../../generated/abi';
import type { SkyPicture } from '../../universe/sky';

export class PointWork {
  private weights = new Float32Array(0);
  private farStart = -1;
  private farKey = '';
  version = 0;

  forget() {
    this.farStart = -1;
    this.weights.fill(NaN);
    this.version++;
  }

  allocate(slots: number) {
    this.farStart = -1;
    this.weights = new Float32Array(slots);
  }

  galaxies(queue: Pick<GPUQueue, 'writeBuffer'>, buffer: GPUBuffer, start: number, fieldCount: number, far: SkyPicture['points']) {
    if (!far) { this.farStart = -1; return; }
    const first = start - fieldCount;
    if (this.farStart === first && this.farKey === far.key) return;
    queue.writeBuffer(buffer, first * POINT_BYTES, far.records);
    this.farStart = first;
    this.farKey = far.key;
    this.version++;
  }

  upload(queue: GPUQueue, buffer: GPUBuffer, source: Float32Array, first: number, end: number) {
    for (let i = first; i < end;) {
      if (Object.is(this.weights[i], source[i])) { i++; continue; }
      const lo = i;
      do { i++; } while (i < end && !Object.is(this.weights[i], source[i]));
      queue.writeBuffer(buffer, lo * 4, source.buffer as ArrayBuffer, source.byteOffset + lo * 4, (i - lo) * 4);
      this.weights.set(source.subarray(lo, i), lo);
      this.version++;
    }
  }
}
