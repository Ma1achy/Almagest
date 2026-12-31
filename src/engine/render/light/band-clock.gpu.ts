import { profileMs } from '../../../core/tape/profile';
import { heard } from '../../../core/workers/spawn';
import { FlatTime } from '../debug-picture/time.gpu';
import { drawsByProcessor } from '../gpu/processor';

// source: OURS, milliseconds of one submission: the guard's limit on a chip is a hundred and the shared march aims at twenty-eight; a processor has no other work to give way to
const AIM_MS = { chip: 20, processor: 4000 };
const GROWTH = 4;

/** Bands of rows for the next submission after `count` of them took `ms`. */
export const bandsAfter = (count: number, ms: number, aimMs: number): number =>
  Math.max(1, Math.floor(count * Math.min(GROWTH, aimMs / Math.max(ms, 1e-3))));

/** Cuts the passes of a body into bands of rows, one submission at a time, each as long as the last one says it may be. */
export class BandClock {
  private readonly time?: FlatTime;
  private readonly aimMs: number;
  /** A processor takes seconds for each frame beside the bands, so they follow one another without a frame between them. */
  readonly runsOn: boolean;
  private bands = 1;
  private flying = false;

  constructor(private readonly device: GPUDevice) {
    if (device.features?.has('timestamp-query')) this.time = new FlatTime(device, {});
    this.runsOn = drawsByProcessor(device.adapterInfo);
    this.aimMs = AIM_MS[this.runsOn ? 'processor' : 'chip'];
  }

  get free(): boolean { return !this.flying; }
  next(left: number): number { return Math.min(left, this.bands); }
  /** Another kind of body costs something else. */
  restart(): void { this.bands = 1; }

  /** `done` comes when the device has finished, and the next band may be sent. */
  send(label: string, count: number, encode: (encoder: GPUCommandEncoder, stamps?: GPUComputePassTimestampWrites) => void, done: () => void): void {
    const { device } = this, encoder = device.createCommandEncoder({ label }), time = this.time?.available ? this.time : undefined;
    time?.begin(1);
    encode(encoder, time?.forPass(0));
    time?.resolve(encoder);
    const sentMs = profileMs();
    device.queue.submit([encoder.finish()]);
    this.flying = true;
    const told = (ms: number | null) => { if (ms !== null && count === this.bands) this.bands = bandsAfter(count, ms, this.aimMs); };
    time?.measure(0, () => { told(time.ms); });
    heard(device.queue.onSubmittedWorkDone().then(() => {
      if (!time) told(profileMs() - sentMs);
    }).finally(() => { this.flying = false; done(); }), 'A band of a body was lost');
  }

  destroy(): void { this.time?.destroy(); }
}
