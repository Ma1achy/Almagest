import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import type { Moment } from '../../universe/time/clock';
import { stripsFor, type Wanted } from './emit';
import type { Facing, Hertz, SoundScene } from './room/faces';
import type { SoundFault } from './hear';
import { packSoundScene, Rows, splitMoment, type MixControls, type WorkletCommand, type WorkletMeter } from './mix/protocol';
import type { StripAnswer, StripsAsked } from './mix/strips.worker';
import earsUrl from './mix/worklet.worker?worker&url';

export interface NoSoundCard { readonly kind: 'no-sound-card'; readonly says: string }
export interface Card { readonly rateHz: Hertz; send(told: WorkletCommand, moved?: Transferable[]): void; wake(): Promise<Result<undefined, NoSoundCard>>; rest(): Promise<void>; close(): Promise<void> }
export interface StripMaker { ask(asked: StripsAsked): void; stop(): void }
export interface Doors { open(told: (meter: WorkletMeter) => void): Promise<Result<Card, NoSoundCard>>; maker(done: (answer: StripAnswer) => void): StripMaker }

const noCard = (thrown: unknown): NoSoundCard => ({ kind: 'no-sound-card', says: String(thrown) });
export const pageDoors: Doors = {
  async open(told) {
    const opened = await attemptAsync(async () => {
      const context = new AudioContext();
      await context.audioWorklet.addModule(earsUrl);
      const node = new AudioWorkletNode(context, 'almagest-ears', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = ({ data }: MessageEvent<WorkletMeter>) => { told(data); };
      node.connect(context.destination);
      return { context, node };
    }, noCard);
    if (!opened.ok) return opened;
    const { context, node } = opened.value;
    return succeeded({
      rateHz: context.sampleRate,
      send: (command, moved = []) => { node.port.postMessage(command, moved); },
      wake: async () => { const woken = await attemptAsync(() => context.resume(), noCard); return woken.ok ? succeeded(undefined) : woken; },
      rest: () => context.suspend(),
      close: () => context.close(),
    });
  },
  maker(done) {
    const worker = spawn('sound strips', () => new Worker(new URL('./mix/strips.worker.ts', import.meta.url), { type: 'module' }), () => { worker.terminate(); });
    worker.onmessage = ({ data }: MessageEvent<StripAnswer>) => { done(data); };
    return { ask: asked => { worker.postMessage(asked); }, stop: () => { worker.terminate(); } };
  },
};

export type StageState = 'silent' | 'open' | 'hidden';
const AHEAD_S = 0.5, METER_EVERY = 30;
const keyOf = ({ row, source, nth }: Wanted) => `${row} ${source.address} ${source.make.law} ${nth}`;

export class SoundStage {
  state: StageState = 'silent';
  meter?: WorkletMeter;
  fault?: SoundFault;
  private card?: Card;
  private maker?: StripMaker;
  private rows = new Rows();
  private asked = new Set<string>();
  private frames = 0;
  constructor(private readonly doors: Doors = pageDoors) {}

  async press(): Promise<Result<StageState, NoSoundCard>> {
    if (this.card) return succeeded(this.state);
    const card = await this.doors.open(meter => { this.meter = meter; });
    if (!card.ok) return card;
    this.maker = this.doors.maker(answer => {
      if (answer.ok) this.card?.send({ type: 'strip', strip: answer.value }, [answer.value.samples.buffer]);
      else this.fault = answer.error;
    });
    this.card = card.value;
    const woken = await card.value.wake();
    if (!woken.ok) { await this.close(); return failed(woken.error); }
    card.value.send({ type: 'master', gain: 1 });
    this.state = 'open';
    return succeeded(this.state);
  }

  update(scene: SoundScene, now: Moment, pace: number, controls?: MixControls): void {
    if (!this.card || this.state !== 'open') return;
    const { scene: packed, paths } = packSoundScene(scene, this.rows, controls);
    if (scene.medium) this.order(stripsFor(scene.sources, paths, this.rows.settle(scene.sources.map(s => s.address)), now, AHEAD_S * Math.max(1, pace)), scene.medium);
    this.card.send({ type: 'scene', scene: packed, clock: splitMoment(now), pace });
    if (this.frames++ % METER_EVERY === 0) this.card.send({ type: 'meter' });
  }
  private order(needed: readonly Wanted[], medium: StripsAsked['medium']): void {
    const keys = new Set(needed.map(keyOf)), wanted = needed.filter(want => !this.asked.has(keyOf(want)));
    this.asked = keys;
    if (wanted.length) this.maker?.ask({ wanted, medium });
  }

  turnHead(facing: Facing): void { this.card?.send({ type: 'ears', facing }); }
  async hide(hidden: boolean): Promise<void> {
    if (!this.card) return;
    this.state = hidden ? 'hidden' : 'open';
    if (hidden) await this.card.rest();
    else await this.card.wake();
  }
  async close(): Promise<void> {
    const { card, maker } = this;
    this.card = undefined;
    this.maker = undefined;
    this.asked.clear();
    this.rows = new Rows();
    this.state = 'silent';
    maker?.stop();
    await card?.close();
  }
}
