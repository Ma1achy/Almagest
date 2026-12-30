import type { Moment } from '../../../universe/time/clock';
import { stream } from '../../../core/stream';
import { failed, succeeded, type Result } from '../../../core/result';
import { bandAt, bandsOf, type Bands8 } from './wave/bands';
import type { Numbers } from './making';
import { addNoise, NOISE_FRAME } from './wave/noise';
import type { Heard, NoStuff } from './render';
import type { NoSuchCause, OutsideRange, SoundRecord } from './records/form';
import { spectrumOf } from './wave/spectrum';
import { sampleAt, wandering, WANDER_SQUARE } from './time';

export interface Member { readonly seed?: number; readonly record: SoundRecord; readonly count: number; readonly causes?: Numbers }
export interface Crowd { readonly id: string; readonly members: readonly Member[]; readonly swellS: number; readonly swellDepth: number }
export interface FarSum { readonly id: string; readonly count: number; readonly atM: number; readonly bandsPa2: Bands8; readonly densityPa2Hz: Float64Array; readonly swellS: number; readonly swellDepth: number }
export interface HeardApart { readonly kind: 'members-heard-at-different-distances'; readonly crowd: string }
type HearOne = (member: Member, seed: number, seconds: number) => Result<Heard, NoSuchCause | OutsideRange | NoStuff>;

// source: PRIOR: at least eight seconds or a complete cycle for slow sources.
export const SPECTRUM_SPAN_S = 8;
export function spectrumSpanS({ record, causes }: Member): number {
  const longest = Math.max(0, ...record.parts.map(p => { const f = p.follows?.periodS; return f && 'times' in f ? (causes?.[f.cause] ?? record.causes[f.cause]!.value) * f.times : p.numbers.periodS ?? 0; }));
  return Math.max(SPECTRUM_SPAN_S, longest);
}

// source: powers of sounds that do not keep step add up (Kinsler and others, chapter 5).
export function sumOf<E extends { readonly kind: string }>(crowd: Crowd, seed: number, sampleRateHz: number, hearOne: (...given: Parameters<HearOne>) => Result<Heard, E>): Result<FarSum, E | HeardApart> {
  const all = new Float64Array(8), densityPa2Hz = new Float64Array(NOISE_FRAME / 2);
  const binHz = sampleRateHz / NOISE_FRAME;
  let count = 0, atM: number | undefined;
  for (const [i, member] of crowd.members.entries()) {
    const heard = hearOne(member, member.seed ?? stream(seed, 'sound.far-member', i), spectrumSpanS(member));
    if (!heard.ok) return heard;
    if (atM !== undefined && heard.value.atM !== atM) return failed({ kind: 'members-heard-at-different-distances', crowd: crowd.id });
    atM = heard.value.atM; count += member.count;
    const { bandsPa2, binsPa2, stepHz } = spectrumOf(heard.value.pressurePa, sampleRateHz);
    bandsPa2.forEach((power, b) => { all[b]! += member.count * power; });
    // source: each Welch bin contains integrated power. Split it between the adjacent synthesis bins by frequency.
    binsPa2.forEach((power, k) => {
      if (bandAt(k * stepHz) < 0) return;
      const at = Math.min(densityPa2Hz.length - 1, Math.max(1, k * stepHz / binHz));
      const low = Math.floor(at), fraction = at - low, density = member.count * power / binHz;
      densityPa2Hz[low]! += (1 - fraction) * density;
      if (fraction) densityPa2Hz[low + 1]! += fraction * density;
    });
  }
  return succeeded({ id: crowd.id, count, densityPa2Hz, atM: atM ?? 1, bandsPa2: bandsOf(b => all[b]!), swellS: crowd.swellS, swellDepth: crowd.swellDepth });
}

export function renderFarSum(sum: FarSum, seed: number, start: Moment, count: number, sampleRateHz: number): Heard {
  const out = new Float32Array(count), swells = wandering(seed, 'sound.far-swell', sum.swellS, sampleRateHz), even = 1 / (1 + WANDER_SQUARE * sum.swellDepth ** 2);
  const binHz = sampleRateHz / NOISE_FRAME;
  addNoise({ out, startSample: sampleAt(start, sampleRateHz), sampleRateHz, seed }, 'sound.far', middle => {
    const loud = even * (1 + sum.swellDepth * swells(middle)) ** 2;
    return f => loud * sum.densityPa2Hz[Math.round(f / binHz)]!;
  });
  return { pressurePa: out, atM: sum.atM, wayIncluded: false };
}
