import type { Pixels } from '../../../../core/units';
import { METER_WORDS, readMeter, type MeterReading } from './histogram';

interface Tap { readonly buffer: GPUBuffer; busy: boolean }

export class MeterTap {
  private readonly taps: Tap[] = [];
  private copied?: { readonly tap: Tap; readonly pixels: number };
  private open = true;
  latest?: MeterReading;
  fault?: { readonly kind: 'unread'; readonly why: string };

  constructor(private readonly device: GPUDevice) {}

  get bytes(): number { return this.taps.length * METER_WORDS * 4; }

  collect(): void {
    const copied = this.copied;
    this.copied = undefined;
    if (!copied || !this.open) return;
    const { tap, pixels } = copied;
    tap.buffer.mapAsync(GPUMapMode.READ).then(() => {
      if (!this.open) return;
      this.latest = readMeter(new Uint32Array(tap.buffer.getMappedRange()).slice(), pixels);
      tap.buffer.unmap();
      tap.busy = false;
    }, cause => { this.fault = { kind: 'unread', why: String(cause) }; tap.busy = false; });
  }

  copy(encoder: GPUCommandEncoder, meter: GPUBuffer, [width, height]: readonly [Pixels, Pixels]): void {
    let tap = this.taps.find(one => !one.busy);
    if (!tap) {
      if (this.taps.length >= 3) return;
      tap = { buffer: this.device.createBuffer({ label: 'Camera meter reading', size: METER_WORDS * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false };
      this.taps.push(tap);
    }
    tap.busy = true;
    encoder.copyBufferToBuffer(meter, 0, tap.buffer, 0, METER_WORDS * 4);
    this.copied = { tap, pixels: width * height };
  }

  destroy(): void {
    this.open = false;
    for (const { buffer } of this.taps) buffer.destroy();
  }
}
