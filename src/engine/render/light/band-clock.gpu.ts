import { profileMs } from '../../../core/tape/profile';
import { heard } from '../../../core/workers/spawn';
import { FlatTime } from '../debug-picture/time.gpu';
import { drawsByProcessor } from '../gpu/processor';

// source: OURS, milliseconds of one submission: the guard's limit on a chip is a hundred and the shared march aims at twenty-eight; a processor has no other work to give way to
const AIM_MS = { chip: 20, processor: 4000 };
const GROWTH = 4;

/** Work for the next submission after `work` of it took `ms`. */
export const workAfter = (work: number, ms: number, aimMs: number): number => work * Math.min(GROWTH, aimMs / Math.max(ms, 1e-3));

export interface Round { readonly rowPx: number; readonly reachPx: number }
// source: ESTIMATE, a row of empty sky beside one that crosses a body from side to side
const EMPTY = .02;
/** What a band costs beside one that a body fills: the share of its width that lies on the bodies. */
export const bandWork = (rowPx: number, widthPx: number, bodies: readonly Round[]): number =>
  Math.max(EMPTY, Math.min(1, bodies.reduce((sum, body) => sum + 2 * Math.sqrt(Math.max(0, body.reachPx ** 2 - (rowPx - body.rowPx) ** 2)) / widthPx, 0)));

/** The bands from `first` on that fit in `room` together, and one at least. */
export function bandsIn(first: number, all: number, room: number, work: (band: number) => number): { readonly bands: number; readonly work: number } {
  let sum = work(first), bands = 1;
  for (; first + bands < all; bands++) {
    const more = sum + work(first + bands);
    if (more > room) break;
    sum = more;
  }
  return { bands, work: sum };
}

/** Cuts the passes of a body into bands of rows, one submission at a time, each as long as the last one says it may be. */
export class BandClock {
  private readonly time?: FlatTime;
  private readonly aimMs: number;
  /** A processor takes seconds for each frame beside the bands, so they follow one another without a frame between them. */
  readonly runsOn: boolean;
  // source: OURS, a band that a body fills from side to side, the least that can be sent
  private room = 1;
  private flying = false;

  constructor(private readonly device: GPUDevice) {
    if (device.features?.has('timestamp-query')) this.time = new FlatTime(device, {});
    this.runsOn = drawsByProcessor(device.adapterInfo);
    this.aimMs = AIM_MS[this.runsOn ? 'processor' : 'chip'];
  }

  get free(): boolean { return !this.flying; }
  next(first: number, all: number, work: (band: number) => number) { return bandsIn(first, all, this.room, work); }

  /** `done` comes when the device has finished, and the next band may be sent. */
  send(label: string, work: number, encode: (encoder: GPUCommandEncoder, stamps?: GPUComputePassTimestampWrites) => void, done: () => void): void {
    const { device } = this, encoder = device.createCommandEncoder({ label }), time = this.time?.available ? this.time : undefined;
    time?.begin(1);
    encode(encoder, time?.forPass(0));
    time?.resolve(encoder);
    const sentMs = profileMs();
    device.queue.submit([encoder.finish()]);
    this.flying = true;
    const told = (ms: number | null) => { if (ms !== null) this.room = Math.max(EMPTY, ms > this.aimMs || work * GROWTH > this.room ? workAfter(work, ms, this.aimMs) : this.room); };
    time?.measure(0, () => { told(time.ms); });
    heard(device.queue.onSubmittedWorkDone().then(() => {
      if (!time) told(profileMs() - sentMs);
    }).finally(() => { this.flying = false; done(); }), 'A band of a body was lost');
  }

  destroy(): void { this.time?.destroy(); }
}
