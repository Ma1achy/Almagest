import type { Moment } from '../../../universe/time/clock';
import { stream } from '../../../core/stream';
import { failed, succeeded, type Result } from '../../../core/result';
import { onlyOf, type EventStream } from './events';
import { lawOf } from './laws';
import type { Numbers, SoundSolid } from './making';
import type { SoundMedium } from './wave/medium';
import { STANDARD_GRAVITY_MS2 } from './wave/power';
import { causesOf, numbersOf, type NoSuchCause, type OutsideRange, type SoundRecord } from './records/form';
import { drawFour, sampleAt } from './time';

export interface NoStuff { readonly kind: 'no-stuff'; readonly record: string; readonly slot: string }
export interface Asked {
  readonly seed: number;
  readonly start: Moment;
  readonly count: number;
  readonly sampleRateHz: number;
  readonly medium: SoundMedium | null;
  readonly gravityMs2?: number;
  readonly causes?: Numbers;
  readonly stuffs?: Readonly<Record<string, SoundSolid>>;
  readonly events?: EventStream;
}
export interface Heard { readonly pressurePa: Float32Array; readonly atM: number; readonly wayIncluded: boolean }

export function renderRecord(record: SoundRecord, asked: Asked): Result<Heard, NoSuchCause | OutsideRange | NoStuff> {
  const { seed, start, count, sampleRateHz, medium, gravityMs2 = STANDARD_GRAVITY_MS2, stuffs = {}, events } = asked, given = causesOf(record, asked.causes ?? {});
  if (!given.ok) return given;
  const missing = record.parts.flatMap(p => [p.struck, p.striker]).find(slot => slot !== undefined && !stuffs[slot]);
  if (missing) return failed({ kind: 'no-stuff', record: record.id, slot: missing });
  const pressurePa = new Float32Array(count), causes = given.value, wayIncluded = typeof record.heardAtM !== 'number';
  const atM = typeof record.heardAtM === 'number' ? record.heardAtM : causes[record.heardAtM.cause]!;
  if (medium) {
    const startSample = sampleAt(start, sampleRateHz), own = drawFour(seed, 'sound.own-phase', 0n)[0];
    record.parts.forEach((part, i) => {
      const numbers = numbersOf(part, causes), out = new Float32Array(count);
      lawOf(part.law).render({ out, startSample, sampleRateHz, medium, seed: stream(seed, 'sound.part', i),
        pulseSeed: part.pulse ? stream(seed, `sound.${part.pulse}`) : undefined, shape: part.shape ?? 'plate',
        numbers: { gravityMs2, ...numbers, phase: (numbers.phase ?? 0) + own }, events: events && part.on && onlyOf(part.on, events),
        struck: part.struck === undefined ? undefined : stuffs[part.struck], striker: part.striker === undefined ? undefined : stuffs[part.striker] }, part.on ?? 'strike');
      for (let k = 0; k < count; k++) pressurePa[k]! += out[k]!;
    });
  }
  return succeeded({ pressurePa, atM, wayIncluded });
}
