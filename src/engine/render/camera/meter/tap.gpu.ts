import type { Pixels } from '../../../../core/units';
import { GLANCE_WORDS, readGlance, type Glanced, type LampSpot } from './glance.gpu';
import { METER_WORDS, readMeter, type MeterReading } from './histogram';

interface Tap { readonly buffer: GPUBuffer; busy: boolean }
const TAP_BYTES = 4 * (METER_WORDS + GLANCE_WORDS);

export class MeterTap {
  private readonly taps: Tap[] = [];
  private copied?: { readonly tap: Tap; readonly pixels: number; readonly spots?: readonly LampSpot[] };
  private open = true;
  latest?: MeterReading;
  glanced?: Glanced;
  fault?: { readonly kind: 'unread'; readonly why: string };

  constructor(private readonly device: GPUDevice, private readonly onRead?: () => void) {}

  get bytes(): number { return this.taps.length * TAP_BYTES; }

  collect(): void {
    const copied = this.copied;
    this.copied = undefined;
    if (!copied || !this.open) return;
    const { tap, pixels, spots } = copied;
    tap.buffer.mapAsync(GPUMapMode.READ).then(() => {
      if (!this.open) return;
      const read = tap.buffer.getMappedRange().slice(0);
      tap.buffer.unmap();
      tap.busy = false;
      this.latest = readMeter(new Uint32Array(read, 0, METER_WORDS), pixels);
      if (spots) this.glanced = readGlance(new Float32Array(read, 4 * METER_WORDS, GLANCE_WORDS), spots);
      this.onRead?.();
    }, cause => { this.fault = { kind: 'unread', why: String(cause) }; tap.busy = false; });
  }

  copy(encoder: GPUCommandEncoder, meter: GPUBuffer, [width, height]: readonly [Pixels, Pixels], glance?: { readonly out: GPUBuffer; readonly spots: readonly LampSpot[] }): void {
    let tap = this.taps.find(one => !one.busy);
    if (!tap) {
      if (this.taps.length >= 3) return;
      tap = { buffer: this.device.createBuffer({ label: 'Camera meter reading', size: TAP_BYTES, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false };
      this.taps.push(tap);
    }
    tap.busy = true;
    encoder.copyBufferToBuffer(meter, 0, tap.buffer, 0, METER_WORDS * 4);
    if (glance) encoder.copyBufferToBuffer(glance.out, 0, tap.buffer, METER_WORDS * 4, GLANCE_WORDS * 4);
    this.copied = { tap, pixels: width * height, spots: glance?.spots };
  }

  destroy(): void {
    this.open = false;
    for (const { buffer } of this.taps) buffer.destroy();
  }
}
