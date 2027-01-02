import { failed, succeeded, type Result } from '../../core/result';
import { listed } from '../../makers/shared/sound/events';
import { bandsOf, type Bands8 } from '../../makers/shared/sound/wave/bands';
import { impedance, type SoundMedium } from '../../makers/shared/sound/wave/medium';
import { spectrumOf } from '../../makers/shared/sound/wave/spectrum';
import { SAMPLE_RATE_HZ } from '../../makers/shared/sound/time';
import { moment, SECOND, type Moment } from '../../universe/time/clock';
import type { Path, Source } from './room/faces';
import { hear, soundNamed, solidsFor, type SoundFault } from './hear';
import { renderFarSum, sumOf, SPECTRUM_SPAN_S, spectrumSpanS, type FarSum } from '../../makers/shared/sound/far-sum';
import { BoundedMap } from '../../core/memory/cache';
import { hashString32, type Strip, type StripAt } from './mix/protocol';
import { STRIP, STRIPS_HELD, STRIPS_PER_S } from './mix/strips/cache.hot';

const STRIP_STEPS = SECOND / BigInt(STRIPS_PER_S);
export interface Wanted { readonly source: Source; readonly row: number; readonly nth: bigint; readonly owner: number }
const stripOwner = ({ address, make }: Source, medium: SoundMedium): number =>
  hashString32(JSON.stringify([address, make, medium], (_, value: unknown) => typeof value === 'bigint' ? value.toString() : value));
export const stripAt = (nth: bigint): StripAt => {
  const wholeS = nth >> 3n;
  return { secLo: Number(BigInt.asUintN(32, wholeS)), secMid: Number(BigInt.asUintN(32, wholeS >> 32n)), secHi: Number(wholeS >> 64n), part: Number(nth & 7n) };
};
const nthAt = (t: Moment): bigint => t < 0n ? -((-t + STRIP_STEPS - 1n) / STRIP_STEPS) : t / STRIP_STEPS;
const offBy = (t: Moment, delayS: number): Moment => t + BigInt(Math.floor(delayS * Number(SECOND)));

export function stripsFor(sources: readonly Source[], paths: readonly Path[], rows: ReadonlyMap<string, number>, now: Moment, aheadS: number, medium: SoundMedium): Wanted[] {
  const nearFar = new Map<string, readonly [number, number]>();
  for (const { from, delay } of paths) {
    const [near, far] = nearFar.get(from) ?? [Infinity, 0];
    nearFar.set(from, [Math.min(near, delay), Math.max(far, delay)]);
  }
  const out: (Wanted & { readonly lateS: number })[] = [];
  for (const source of sources) {
    const row = rows.get(source.address), span = nearFar.get(source.address);
    if (row === undefined || !span) continue;
    const last = nthAt(offBy(now, aheadS)), first = nthAt(offBy(now, -span[1] - EDGE_S)), least = last - BigInt(STRIPS_HELD) + 1n;
    const owner = stripOwner(source, medium);
    for (let nth = first > least ? first : least; nth <= last; nth++) out.push({ source, row, nth, owner, lateS: Number(nth * STRIP_STEPS - now) / Number(SECOND) + span[0] });
  }
  return out.sort((a, b) => a.lateS - b.lateS);
}
// source: PRIOR: a filter's reach and the ears' own lag, well under 5 ms.
const EDGE_S = 0.005;

export type Emit = (source: Source, start: Moment, count: number, medium: SoundMedium) => Result<Float32Array<ArrayBuffer>, SoundFault>;
// source: PRIOR: from eight out of step the powers have met and their waves are a noise of the same spectrum.
const SUMMED_FROM = 8;
const sums = new BoundedMap<string, FarSum>(128);
export const spectrumKey = (make: Source['make'], medium: SoundMedium): string =>
  JSON.stringify([make, medium], (_, value: unknown) => typeof value === 'bigint' ? value.toString() : value);

function renderOne(make: Source['make'], start: Moment, count: number, medium: SoundMedium) {
  const record = make.record ? succeeded(make.record) : soundNamed(make.law);
  if (!record.ok) return record;
  const { seed, numbers: causes, stuffs, ground, gravityMs2, events } = make;
  return hear(record.value, { seed, start, count, sampleRateHz: SAMPLE_RATE_HZ, causes, stuffs, events: events && listed(events) },
    { outside: medium, cabin: medium, ground, gravityMs2 });
}

function summed(make: Source['make'], many: number, medium: SoundMedium): Result<FarSum, SoundFault> {
  const name = spectrumKey(make, medium), had = sums.get(name);
  if (had) return succeeded(had);
  const record = make.record ? succeeded(make.record) : soundNamed(make.law);
  if (!record.ok) return record;
  const stuffs = solidsFor(record.value, make.stuffs ?? {}, make.ground);
  if (!stuffs.ok) return stuffs;
  const sum = sumOf<SoundFault>({ id: record.value.id, members: [{ record: record.value, seed: make.seed, count: many, causes: make.numbers }], swellS: 5, swellDepth: 0.1 }, make.seed, SAMPLE_RATE_HZ,
    (member, seed, lengthS) => hear(member.record, { seed, start: 0n, count: Math.round(lengthS * SAMPLE_RATE_HZ), sampleRateHz: SAMPLE_RATE_HZ, causes: member.causes, stuffs: make.stuffs },
      { outside: medium, cabin: medium, ground: make.ground, gravityMs2: make.gravityMs2 }));
  if (sum.ok) sums.set(name, sum.value);
  return sum;
}

function renderMake(make: Source['make'], start: Moment, count: number, medium: SoundMedium) {
  const many = make.count ?? 1;
  if (many >= SUMMED_FROM && !make.events) {
    const sum = summed(make, many, medium);
    return sum.ok ? succeeded(renderFarSum(sum.value, make.seed, start, count, SAMPLE_RATE_HZ)) : sum;
  }
  const one = renderOne(make, start, count, medium);
  if (!one.ok || many === 1) return one;
  return succeeded({ ...one.value, pressurePa: one.value.pressurePa.map(p => p * Math.sqrt(many)) });
}

export const emit: Emit = ({ make }, start, count, medium) => {
  const heard = renderMake(make, start, count, medium);
  if (!heard.ok) return heard;
  // source: p^2 at r is rho c P / (4 pi r^2); times the way's own 1 / (4 pi d^2) this leaves p r root(4 pi).
  const { pressurePa, atM, wayIncluded } = heard.value, much = wayIncluded ? 1 : atM * Math.sqrt(4 * Math.PI);
  return succeeded(pressurePa.map(p => p * much * (make.pressureScale ?? 1)));
};
export function powerOf(make: Source['make'], medium: SoundMedium, start: Moment = 0n): Result<Bands8, SoundFault> {
  const many = make.count ?? 1, scale = (make.pressureScale ?? 1) ** 2 * 4 * Math.PI / impedance(medium);
  if (many >= SUMMED_FROM && !make.events) {
    const sum = summed(make, many, medium);
    if (!sum.ok) return sum;
    return succeeded(bandsOf(b => sum.value.bandsPa2[b]! * scale * sum.value.atM ** 2));
  }
  const record = make.record ? succeeded(make.record) : soundNamed(make.law);
  if (!record.ok) return record;
  const spanS = make.events ? SPECTRUM_SPAN_S : spectrumSpanS({ record: record.value, count: many, causes: make.numbers });
  const heard = renderMake(make, start, Math.round(spanS * SAMPLE_RATE_HZ), medium);
  if (!heard.ok) return heard;
  // source: power through a ball about the source, 4 pi r^2 p^2 / (rho c).
  const { bandsPa2 } = spectrumOf(heard.value.pressurePa, SAMPLE_RATE_HZ), much = scale * heard.value.atM ** 2;
  return succeeded(bandsOf(b => bandsPa2[b]! * much));
}
export function stripOf(from: Emit, { source, row, nth, owner }: Wanted, medium: SoundMedium): Result<Strip, SoundFault> {
  const samples = from(source, moment(nth * STRIP_STEPS), STRIP, medium);
  return samples.ok ? succeeded({ ...stripAt(nth), row, owner, samples: samples.value }) : failed(samples.error);
}
