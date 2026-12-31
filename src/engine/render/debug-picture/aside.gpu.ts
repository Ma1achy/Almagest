import { lookAside, placeInPixel } from '../picture/within-pixel/places';
import type { FlatRows } from './rows';

export class AsideViews {
  private rows?: GPUBuffer;
  constructor(private readonly device: GPUDevice) {}

  through<T>(encoder: GPUCommandEncoder, views: GPUBuffer, rows: FlatRows, turn: number, lay: () => T): T {
    const aside = lookAside(rows, placeInPixel(turn)), { byteLength } = aside;
    if (!this.rows || this.rows.size < 2 * byteLength) {
      this.rows?.destroy();
      this.rows = this.device.createBuffer({ label: 'Eye through the pixel', size: 4 * byteLength, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    }
    this.device.queue.writeBuffer(this.rows, 0, aside);
    this.device.queue.writeBuffer(this.rows, byteLength, new Float32Array(rows.floats.subarray(0, rows.count * rows.stride)));
    encoder.copyBufferToBuffer(this.rows, 0, views, 0, byteLength);
    const laid = lay();
    encoder.copyBufferToBuffer(this.rows, byteLength, views, 0, byteLength);
    return laid;
  }

  destroy(): void { this.rows?.destroy(); }
}
