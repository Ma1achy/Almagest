import { attempt, attemptAsync, failed, succeeded, type Result } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import type { Moment } from '../../universe/time/clock';
import { stripsFor, type Wanted } from './emit';
import type { Facing, Hertz, SoundScene } from './room/faces';
import type { SoundFault } from './hear';
import { packSoundScene, Rows, splitMoment, type MixControls, type WorkletCommand, type WorkletMeter } from './mix/protocol';
import { Measurements, type Measure } from './mix/measure';
import type { SpectrumAnswer, StripAnswer, StripsAsked } from './mix/strips/make.worker';
import earsUrl from './mix/worklet.worker?worker&url';

export interface NoSoundCard { readonly kind: 'no-sound-card'; readonly says: string }
export interface Card { readonly rateHz: Hertz; send(told: WorkletCommand, moved?: Transferable[]): void; wake(): Promise<Result<undefined, NoSoundCard>>; rest(): Promise<void>; close(): Promise<void> }
export interface StripMaker { measure?: Measure; ask(asked: StripsAsked): void; stop(): void }
export interface Doors { open(told: (meter: WorkletMeter) => void): Promise<Result<Card, NoSoundCard>>; maker(done: (answer: StripAnswer) => void): StripMaker }

const noCard = (thrown: unknown): NoSoundCard => ({ kind: 'no-sound-card', says: String(thrown) });
async function releaseAfter(fault: NoSoundCard, close: () => Promise<void>): Promise<Result<never, NoSoundCard>> {
  const closed = await attemptAsync(close, noCard);
  return failed(closed.ok ? fault : noCard(`${fault.says}. Closing sound also failed. ${closed.error.says}`));
}
export const pageDoors: Doors = {
  async open(told) {
    const made = attempt(() => new AudioContext(), noCard);
    if (!made.ok) return made;
    const context = made.value;
    const opened = await attemptAsync(async () => {
      await context.audioWorklet.addModule(earsUrl);
      const node = new AudioWorkletNode(context, 'almagest-ears', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = ({ data }: MessageEvent<WorkletMeter>) => { told(data); };
      node.connect(context.destination);
      return node;
    }, noCard);
    if (!opened.ok) return releaseAfter(opened.error, () => context.close());
    const node = opened.value;
    return succeeded({
      rateHz: context.sampleRate,
      send: (command, moved = []) => { node.port.postMessage(command, moved); },
      wake: async () => { const woken = await attemptAsync(() => context.resume(), noCard); return woken.ok ? succeeded(undefined) : woken; },
      rest: () => context.suspend(),
      close: () => context.close(),
    });
  },
  maker(done) {
    const measurements = new Measurements();
    const worker = spawn('sound strips', () => new Worker(new URL('./mix/strips/make.worker.ts', import.meta.url), { type: 'module' }), why => { measurements.stop(why); worker.terminate(); });
    worker.onmessage = ({ data }: MessageEvent<StripAnswer | SpectrumAnswer>) => {
      if ('measured' in data) measurements.finish(data.measured);
      else done(data);
    };
    return {
      measure: query => measurements.ask(query, asked => worker.postMessage(asked)),
      ask: asked => { worker.postMessage(asked); },
      stop: () => { measurements.stop('Sound closed'); worker.terminate(); },
    };
  },
};

export type StageState = 'silent' | 'open' | 'hidden';
const AHEAD_S = 0.5, METER_EVERY = 30;
const keyOf = ({ row, owner, nth }: Wanted) => `${row} ${owner} ${nth}`;

export class SoundStage {
  state: StageState = 'silent';
  meter?: WorkletMeter;
  fault?: SoundFault | NoSoundCard;
  private card?: Card;
  private maker?: StripMaker;
  private opening?: Promise<Result<StageState, NoSoundCard>>;
  private closing?: Promise<void>;
  private visibility = 0;
  private rows = new Rows();
  private asked = new Set<string>();
  private frames = 0;
  constructor(private readonly doors: Doors = pageDoors) {}

  async press(): Promise<Result<StageState, NoSoundCard>> {
    if (this.closing) await this.closing;
    if (this.card) return succeeded(this.state);
    this.opening ??= this.open().finally(() => { this.opening = undefined; });
    return this.opening;
  }

  private async open(): Promise<Result<StageState, NoSoundCard>> {
    const card = await this.doors.open(meter => { this.meter = meter; });
    if (!card.ok) return card;
    const woken = await card.value.wake();
    if (!woken.ok) return releaseAfter(woken.error, () => card.value.close());
    const maker = attempt(() => this.doors.maker(answer => {
      if (this.card !== card.value) return;
      if (answer.ok) card.value.send({ type: 'strip', strip: answer.value }, [answer.value.samples.buffer]);
      else this.fault = answer.error;
    }), noCard);
    if (!maker.ok) return releaseAfter(maker.error, () => card.value.close());
    this.maker = maker.value;
    this.card = card.value;
    card.value.send({ type: 'master', gain: 1 });
    this.state = 'open';
    return succeeded(this.state);
  }

  update(scene: SoundScene, now: Moment, pace: number, controls?: MixControls): void {
    if (!this.card || this.state !== 'open') return;
    const { scene: packed, paths } = packSoundScene(scene, this.rows, controls);
    if (scene.medium) this.order(stripsFor(scene.sources, paths, this.rows.settle(scene.sources.map(s => s.address)), now, AHEAD_S * Math.max(1, pace), scene.medium), scene.medium);
    this.card.send({ type: 'scene', scene: packed, clock: splitMoment(now), pace });
    if (this.frames++ % METER_EVERY === 0) this.card.send({ type: 'meter' });
  }
  private order(needed: readonly Wanted[], medium: StripsAsked['medium']): void {
    const keys = new Set(needed.map(keyOf)), wanted = needed.filter(want => !this.asked.has(keyOf(want)));
    this.asked = keys;
    if (wanted.length) this.maker?.ask({ wanted, medium });
  }

  get measureOnWorker(): Measure | undefined { return this.maker?.measure; }

  readonly measure: Measure = query => this.maker?.measure?.(query)
    ?? Promise.resolve(failed({ kind: 'no-measurement', why: 'No sound worker is open' }));

  turnHead(facing: Facing): void { this.card?.send({ type: 'ears', facing }); }
  async hide(hidden: boolean): Promise<void> {
    const card = this.card, revision = ++this.visibility;
    if (!card) return;
    this.state = 'hidden';
    const changed = hidden ? await attemptAsync(() => card.rest(), noCard) : await card.wake();
    if (this.card !== card || revision !== this.visibility) return;
    if (!changed.ok) this.fault = changed.error;
    else {
      if (this.fault?.kind === 'no-sound-card') this.fault = undefined;
      if (!hidden) this.state = 'open';
    }
  }
  close(): Promise<void> {
    this.closing ??= this.shut().finally(() => { this.closing = undefined; });
    return this.closing;
  }

  private async shut(): Promise<void> {
    if (this.opening) {
      const opened = await this.opening;
      if (!opened.ok) this.fault = opened.error;
    }
    const { card, maker } = this;
    this.card = undefined;
    this.maker = undefined;
    this.asked.clear();
    this.rows = new Rows();
    this.state = 'silent';
    maker?.stop();
    if (card) {
      const closed = await attemptAsync(() => card.close(), noCard);
      if (!closed.ok) this.fault = closed.error;
    }
  }
}
