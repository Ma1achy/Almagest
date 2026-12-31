import { profileMs } from '../../../core/tape/profile';
import { heard } from '../../../core/workers/spawn';
import { FlatTime } from '../debug-picture/time.gpu';
import { drawsByProcessor } from '../gpu/processor';

// source: OURS, milliseconds of one submission: the guard's limit on a chip is a hundred and the shared march aims at twenty-eight
const AIM_MS = 20;
const GROWTH = 2;
// source: ESTIMATE, a sixteenth of a band under empty sky beside one on a body
const EMPTY = .02;

// source: OURS, the pieces whose dearest work speaks for the next
const JUDGED = 8;
export class Pace {
  // source: OURS, a sixteenth of a band on a body, as nobody knows what the first piece of a view costs
  room = 1;
  private readonly dear: number[] = [];
  constructor(private readonly aimMs: number) {}
  told(work: number, ms: number): void {
    this.dear.push(ms / work);
    if (this.dear.length > JUDGED) this.dear.shift();
    const wanted = this.aimMs / Math.max(...this.dear, 1e-3);
    this.room = Math.max(EMPTY, Math.min(wanted, Math.max(this.room, work * GROWTH)));
  }
}

export const PARTS = 16;
export interface Round { readonly rowPx: number; readonly columnPx: number; readonly reachPx: number; readonly core?: { readonly reachPx: number; readonly times: number } }
export type CellWork = (band: number, part: number) => number;
export const workOn = (bodies: readonly Round[], widthPx: number, bandPx: number): CellWork => {
  const wide = widthPx / PARTS, half = Math.hypot(wide, bandPx) / 2;
  const share = (reachPx: number, offPx: number) => Math.min(1, (reachPx + half - offPx) / (2 * half));
  return (band, part) => bodies.reduce((most, { rowPx, columnPx, reachPx, core }) => {
    const offPx = Math.hypot((band + .5) * bandPx - rowPx, (part + .5) * wide - columnPx);
    return Math.max(most, share(reachPx, offPx), core ? core.times * share(core.reachPx, offPx) : 0);
  }, EMPTY);
};

export interface Piece { readonly band: number; readonly bands: number; readonly part: number; readonly parts: number; readonly work: number }

export function pieceAt(cell: number, all: number, room: number, workOf: CellWork): Piece {
  const band = Math.floor(cell / PARTS), part = cell % PARTS;
  let work = workOf(band, part), parts = 1;
  for (; part + parts < PARTS; parts++) {
    const more = work + workOf(band, part + parts);
    if (more > room) return { band, bands: 1, part, parts, work };
    work = more;
  }
  let bands = 1;
  for (; !part && band + bands < all; bands++) {
    const more = work + Array.from({ length: PARTS }, (_, i) => workOf(band + bands, i)).reduce((sum, one) => sum + one, 0);
    if (more > room) break;
    work = more;
  }
  return { band, bands, part, parts, work };
}
export const cellsOf = ({ bands, parts }: Piece): number => bands > 1 ? bands * PARTS : parts;
export function columnsOf({ part, parts }: Piece, groups: number): { readonly first: number; readonly count: number } {
  const first = Math.floor(part * groups / PARTS);
  return { first, count: Math.floor((part + parts) * groups / PARTS) - first };
}

export class BandClock {
  private readonly time?: FlatTime;
  // source: OURS, a processor has no guard to fear and keeps each piece waiting behind the rays of a whole frame, so there a body goes at once
  readonly atOnce: boolean;
  private pace = new Pace(AIM_MS);
  private flying = 0;

  constructor(private readonly device: GPUDevice) {
    if (device.features?.has('timestamp-query')) this.time = new FlatTime(device, {});
    this.atOnce = drawsByProcessor(device.adapterInfo);
  }

  get free(): boolean { return this.flying === 0; }
  begin(): void { this.pace = new Pace(AIM_MS); }
  next(cell: number, all: number, workOf: CellWork): Piece { return pieceAt(cell, all, this.atOnce ? Infinity : this.pace.room, workOf); }

  send(label: string, work: number, encode: (encoder: GPUCommandEncoder, stamps?: GPUComputePassTimestampWrites) => void, done: () => void): void {
    const { device } = this, encoder = device.createCommandEncoder({ label }), time = this.time?.available ? this.time : undefined;
    time?.begin(1);
    encode(encoder, time?.forPass(0));
    time?.resolve(encoder);
    const sentMs = profileMs();
    device.queue.submit([encoder.finish()]);
    this.flying++;
    const told = (ms: number | null) => { if (ms !== null) this.pace.told(work, ms); };
    time?.measure(0, () => { told(time.ms); });
    heard(device.queue.onSubmittedWorkDone().then(() => {
      if (!time) told(profileMs() - sentMs);
    }).finally(() => { this.flying--; done(); }), 'A band of a body was lost');
  }

  destroy(): void { this.time?.destroy(); }
}
