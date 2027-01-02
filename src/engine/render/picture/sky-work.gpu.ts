import { heard, noteFailure } from '../../../core/workers/spawn';
import { attemptAsync, failed, succeeded, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import type { ChipFault } from '../../run/jobs/chip';
import { bufferTransfer } from '../memory/transfer.gpu';
import { ScratchBuffers } from '../memory/scratch.gpu';
import { FlatTime } from '../debug-picture/time.gpu';
import { SkyStore, type SkySlot } from './sky-store.gpu';
import { TileBatch } from './work-bounds';

// source: picture budget for a submission of sky work, in milliseconds.
const SKY_MS = 8;

export interface SkyBatch extends Pick<TileBatch, 'room'> {
  begin?(encoder: GPUCommandEncoder): GPUComputePassTimestampWrites | undefined;
  resolve?(encoder: GPUCommandEncoder): void;
  measured?(columns: number): Promise<void>;
}
export type SkyTurn = (step: string) => Promise<Result<SkyBatch, { kind: 'changed' }>>;

export interface SkyWorkspace {
  readonly scratch: ScratchBuffers;
  reserve(words: number, readerWords: number, largestWords: number): SkySlot;
}

export type OpenSkyWriter = (device: GPUDevice) => Promise<SkyWriter>;
export type SkyWriter = (ask: object, turn: SkyTurn, page: (store: GPUBuffer, index: number) => void, workspace?: SkyWorkspace) => Promise<Result<GPUBuffer, ChipFault>>;

export class SkyWork {
  private readonly shelves = new Set<SkyStore>();
  private readonly stores = new Map<number, { buffer: GPUBuffer; slot?: SkySlot; readers: number; released: boolean }>();
  private writer?: Promise<SkyWriter>;
  private readonly scratch: ScratchBuffers;
  private available = Promise.resolve();
  constructor(private readonly device: GPUDevice) {
    this.scratch = new ScratchBuffers(device);
    if (device.features?.has('timestamp-query')) this.clock = new FlatTime(device, {});
    this.columns.open('columns', false);
    this.depths.open('star depths', false);
  }

  async lay(open: OpenSkyWriter, id: number, ask: object, signal: AbortSignal, page: (index: number) => void) {
    const write = await (this.writer ??= open(this.device));
    const before = this.available;
    let leave!: () => void;
    this.available = new Promise(done => { leave = done; });
    await before;
    try {
      return await this.admit(signal, async (turn): Promise<Result<void, ChipFault>> => {
        let stored = false, published = false, slot: SkySlot | undefined;
        const keep = (buffer: GPUBuffer) => {
          if (stored) return;
          stored = true;
          this.stores.set(id, { buffer, slot, readers: 0, released: false });
        };
        const result = await write(ask, turn, (store, index) => {
          keep(store);
          if (signal.aborted || this.closed) return;
          published = true;
          page(index);
        }, {
          scratch: this.scratch,
          reserve: (words, readerWords, largestWords) => slot = this.reserve(id, words, readerWords, largestWords),
        });
        if (result.ok) keep(result.value);
        else if (!stored) slot?.drop();
        if (signal.aborted || this.closed) {
          if (!published || this.closed) this.release(id);
          return failed({ kind: 'chip', why: 'Sky withdrawn' });
        }
        return result.ok ? succeeded(undefined) : result;
      });
    } finally {
      if (this.closed) this.scratch.clear();
      leave();
    }
  }

  private reserve(id: number, words: number, readerWords: number, largestWords: number) {
    for (const shelf of this.shelves) {
      const same = shelf.take(id, words, readerWords);
      if (same) return same;
    }
    return this.moreRoom(words + readerWords, largestWords).take(id, words, readerWords)!;
  }

  moreRoom(words: number, largestWords = words) {
    const shelf = new SkyStore(this.device, words, buffer => {
      this.shelves.delete(shelf);
      this.retire(buffer);
    }, largestWords);
    this.shelves.add(shelf);
    return shelf;
  }

  slot(id: number) { return this.stores.get(id)?.slot; }

  move(id: number, to: SkyStore, release: (() => void)[]) {
    const from = this.slot(id);
    if (!from || from.store === to) return;
    const dest = to.take(id, from.words, 0);
    if (!dest) return;
    const after: (() => void)[] = [];
    this.get(id, after);
    let carried = false;
    release.push(() => {
      if (!carried) {
        dest.drop();
        for (const done of after) done();
      }
    });
    return {
      transfer: bufferTransfer(this.device, 'Sky move', from.buffer, dest.buffer,
        [{ from: 4 * from.firstWord, to: 4 * dest.firstWord, bytes: 4 * from.words }]),
      finish: () => {
        carried = true;
        if (this.slot(id) === from) {
          this.release(id);
          this.stores.set(id, { slot: dest, buffer: dest.buffer, readers: 0, released: false });
          this.get(id, release);
        } else release.push(dest.drop);
        for (const done of after) done();
      },
    };
  }

  get(id: number, afterCopies: (() => void)[]) {
    const store = this.stores.get(id);
    if (!store) return;
    store.readers++;
    afterCopies.push(() => {
      store.readers--;
      if (store.released && !store.readers) this.drop(store);
    });
    return store.buffer;
  }

  release(id: number) {
    const store = this.stores.get(id);
    if (!store) return;
    this.stores.delete(id);
    store.released = true;
    if (!store.readers) this.drop(store);
  }

  private drop(store: { buffer: GPUBuffer; slot?: SkySlot }) {
    if (store.slot) store.slot.drop();
    else this.retire(store.buffer);
  }

  private retire(buffer: GPUBuffer) {
    const done = attemptAsync(() => this.device.queue.onSubmittedWorkDone(), cause => ({ kind: 'queue', cause } as const));
    heard(done.then(result => {
      buffer.destroy();
      if (!result.ok) noteFailure('Waiting for the last sky copy', result.error.cause);
    }), 'Releasing a sky');
  }

  private readonly columns = new TileBatch(true);
  private readonly depths = new TileBatch(true);
  private readonly clock?: FlatTime;
  private startedMs = 0;
  private closed = false;
  private running = Promise.resolve();
  private picturePending = false;

  pictureSubmitted() { this.picturePending = true; }

  async admit<T>(signal: AbortSignal, make: (turn: SkyTurn) => Promise<T>): Promise<T> {
    let leave: (() => void) | undefined;
    try {
      return await make(async (step): Promise<Result<SkyBatch, { kind: 'changed' }>> => {
        leave?.();
        const before = this.running;
        this.running = new Promise(done => { leave = done; });
        await before;
        if (this.picturePending && !signal.aborted && !this.closed) {
          this.picturePending = false;
          await this.device.queue.onSubmittedWorkDone();
        }
        if (this.closed || signal.aborted) return failed({ kind: 'changed' });
        if (step !== 'tiles' && step !== 'stars') return succeeded(this.columns);
        const batch = step === 'tiles' ? this.columns : this.depths;
        return succeeded({
          room: (group, most) => Math.max(1, batch.roomWithin(group, most, SKY_MS)),
          begin: () => {
            this.startedMs = profileMs();
            this.clock?.begin(1);
            return this.clock?.forPass(0);
          },
          resolve: encoder => this.clock?.resolve(encoder),
          measured: async columns => {
            if (this.closed) return;
            const wallMs = profileMs() - this.startedMs;
            this.clock?.measure(0);
            await this.clock?.pending;
            const ms = this.clock ? this.clock.ms : wallMs;
            if (ms && ms > 0) batch.told({ first: 0, count: 1, view: batch.view, tables: 0, fineness: 0, perTile: columns, rays: columns }, [ms]);
          },
        });
      });
    } finally { leave?.(); }
  }

  destroy() { this.closed = true; this.scratch.clear(); for (const id of this.stores.keys()) this.release(id); this.clock?.destroy(); }
}
