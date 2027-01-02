import { attempt, failed, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import type { SoundMedium } from '../../../makers/shared/sound/wave/medium';
import type { Bands8 } from '../../../makers/shared/sound/wave/bands';
import type { SoundFault } from '../hear';
import type { SoundMake } from '../room/faces';

export interface Measurement { readonly make: SoundMake; readonly medium: SoundMedium; readonly start: Moment }
export interface NoMeasurement { readonly kind: 'no-measurement'; readonly why: string }
export type Measured = Result<Bands8, SoundFault | NoMeasurement>;
export type Measure = (query: Measurement) => Promise<Measured>;
const stopped = (why: unknown): NoMeasurement => ({ kind: 'no-measurement', why: String(why) });

export class Measurements {
  private pending?: (answer: Measured) => void;
  private fault?: NoMeasurement;

  ask(query: Measurement, send: (query: Measurement) => void): Promise<Measured> {
    if (this.fault) return Promise.resolve(failed(this.fault));
    if (this.pending) return Promise.resolve(failed(stopped('A spectrum is already being measured')));
    return new Promise(resolve => {
      this.pending = resolve;
      const sent = attempt(() => send(query), stopped);
      if (!sent.ok) this.finish(sent);
    });
  }

  finish(answer: Measured): void {
    this.pending?.(answer);
    this.pending = undefined;
  }

  stop(why: string): void {
    this.fault = stopped(why);
    this.finish(failed(this.fault));
  }
}
