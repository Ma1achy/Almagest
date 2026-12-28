import type { Moment } from '../../../universe/time/clock';
import { stream } from '../../../core/stream';
import { failed, succeeded, type Result } from '../../../core/result';
import { bandAt, bandsOf, type Bands8 } from './wave/bands';
import type { Numbers } from './making';
import { addNoise, shareOfPower } from './wave/noise';
import type { Heard, NoStuff } from './render';
import type { NoSuchCause, OutsideRange, SoundRecord } from './records/form';
import { spectrumOf } from './wave/spectrum';
import { sampleAt, wandering, WANDER_SQUARE } from './time';

export interface Member { readonly record: SoundRecord; readonly count: number; readonly causes?: Numbers }
export interface Crowd { readonly id: string; readonly members: readonly Member[]; readonly swellS: number; readonly swellDepth: number }
export interface FarSum { readonly id: string; readonly count: number; readonly atM: number; readonly bandsPa2: Bands8; readonly swellS: number; readonly swellDepth: number }
export interface HeardApart { readonly kind: 'members-heard-at-different-distances'; readonly crowd: string }
type HearOne = (member: Member, seed: number, seconds: number) => Result<Heard, NoSuchCause | OutsideRange | NoStuff>;

const EARS_OPEN_S = 4, PERIODS = 2;
function listenS({ record, causes }: Member): number {
  const longest = Math.max(0, ...record.parts.map(p => { const f = p.follows?.periodS; return f && 'times' in f ? (causes?.[f.cause] ?? record.causes[f.cause]!.value) * f.times : p.numbers.periodS ?? 0; }));
  return Math.max(EARS_OPEN_S, PERIODS * longest);
}

// source: powers of sounds that do not keep step add up (Kinsler and others, chapter 5).
export function sumOf<E extends { readonly kind: string }>(crowd: Crowd, seed: number, sampleRateHz: number, hearOne: (...given: Parameters<HearOne>) => Result<Heard, E>): Result<FarSum, E | HeardApart> {
  const all = new Float64Array(8);
  let count = 0, atM: number | undefined;
  for (const [i, member] of crowd.members.entries()) {
    const heard = hearOne(member, stream(seed, 'sound.far-member', i), listenS(member));
    if (!heard.ok) return heard;
    if (atM !== undefined && heard.value.atM !== atM) return failed({ kind: 'members-heard-at-different-distances', crowd: crowd.id });
    atM = heard.value.atM; count += member.count;
    spectrumOf(heard.value.pressurePa, sampleRateHz).bandsPa2.forEach((power, b) => { all[b]! += member.count * power; });
  }
  return succeeded({ id: crowd.id, count, atM: atM ?? 1, bandsPa2: bandsOf(b => all[b]!), swellS: crowd.swellS, swellDepth: crowd.swellDepth });
}

export function renderFarSum(sum: FarSum, seed: number, start: Moment, count: number, sampleRateHz: number): Heard {
  const out = new Float32Array(count), swells = wandering(seed, 'sound.far-swell', sum.swellS, sampleRateHz), even = 1 / (1 + WANDER_SQUARE * sum.swellDepth ** 2);
  const inBand = sum.bandsPa2.map((power, b) => { const share = shareOfPower(f => Number(bandAt(f) === b), sampleRateHz); return (f: number) => power * share(f); });
  addNoise({ out, startSample: sampleAt(start, sampleRateHz), sampleRateHz, seed }, 'sound.far', middle => {
    const loud = even * (1 + sum.swellDepth * swells(middle)) ** 2;
    return f => { const b = bandAt(f); return b < 0 ? 0 : loud * inBand[b]!(f); };
  });
  return { pressurePa: out, atM: sum.atM, wayIncluded: false };
}
