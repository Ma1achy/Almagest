import type { CandelaPerM2, Metres, UnitInterval } from '../../../../core/units';
import { spreadHalvings, spreadPlace } from '../../shaders/spread.twin';
import type { ToneRecipeRecord } from '../capture/records';

// source: picture-bridge.wgsl unpack_radiance, which fills these words: 256 steps of light from 2^-16 to 2^16 cd/m2, then 64 half doublings of distance from 2^-6 m near the middle of the picture, then for both the sums of the places within each step and of their squares
const LIGHT_BINS = 256, LIT_WORD = 256, DEPTH_AT = 260, DEPTH_BINS = 64;
const SUMS_AT = DEPTH_AT + DEPTH_BINS, SQUARES_AT = SUMS_AT + LIGHT_BINS, DEPTH_SUMS_AT = SQUARES_AT + LIGHT_BINS, DEPTH_SQUARES_AT = DEPTH_SUMS_AT + DEPTH_BINS, STEPS = 127;
export const METER_WORDS = DEPTH_SQUARES_AT + DEPTH_BINS;

export interface MeterReading {
  readonly meanCdM2: CandelaPerM2;
  readonly usualCdM2: CandelaPerM2;
  readonly meteredCdM2: CandelaPerM2;
  readonly subjectM: Metres;
  readonly shares: Float64Array;
  readonly means: Float64Array;
  readonly squares: Float64Array;
}

const lightAt = (place: number) => 2 ** ((place * 32) / 255 - 16);
type Places = Pick<MeterReading, 'means' | 'squares'>;
const placeAt = ({ means, squares }: Places, bin: number, rank: UnitInterval) => bin + spreadPlace(means[bin]!, squares[bin]!, Math.min(1, Math.max(0, rank)), STEPS);
function placesIn(words: Uint32Array, pixels: number, counts: number, sums: number, squares: number, bins: number): Places {
  const halved = 2 ** spreadHalvings(pixels, STEPS), each = (at: number, by: number) => Float64Array.from({ length: bins }, (_, bin) => by * words[at + bin]! / Math.max(1, words[counts + bin]!));
  return { means: each(sums, 1), squares: each(squares, halved) };
}

type Shares = Pick<MeterReading, 'shares' | 'means' | 'squares'>;
export function lightBelow(reading: Shares, share: UnitInterval): CandelaPerM2 {
  const { shares } = reading, above = shares.findIndex(below => below > share), bin = above - 1;
  return bin < 0 ? 0 : lightAt(placeAt(reading, bin, (share - shares[bin]!) / (shares[above]! - shares[bin]!)));
}

export function stretchOf(reading: Shares, tone: ToneRecipeRecord): { readonly blackFloor?: number; readonly whiteSpan?: number } {
  if (tone.kind !== 'survey' && tone.kind !== 'press' && tone.kind !== 'xray') return {};
  // source: capture/meter.ts computePlaneStretchBounds, the same shares of the picture
  const [low, high] = tone.kind === 'survey' ? [tone.blackPercentile, tone.whitePercentile] : [0.02, 0.995];
  const blackFloor = tone.kind === 'xray' ? 0 : lightBelow(reading, low);
  return { blackFloor, whiteSpan: Math.max(1e-12, lightBelow(reading, high) - blackFloor) };
}

export function stretchNoDarker(seen: MeterReading, expected: MeterReading | undefined, tone: ToneRecipeRecord): ReturnType<typeof stretchOf> {
  const own = stretchOf(seen, tone), least = expected && stretchOf(expected, tone).whiteSpan;
  return own.whiteSpan !== undefined && least ? { ...own, whiteSpan: Math.max(own.whiteSpan, least) } : own;
}

export function readingOf(lights: readonly CandelaPerM2[]): MeterReading {
  const words = new Uint32Array(METER_WORDS);
  const halved = 2 ** spreadHalvings(lights.length, STEPS);
  for (const light of lights) if (light > 0) {
    const place = Math.min(255, Math.max(0, (Math.log2(light) + 16) * 255 / 32)), bin = Math.floor(place), step = Math.round(STEPS * (place - bin));
    words[bin]!++;
    words[LIT_WORD]!++;
    words[SUMS_AT + bin]! += step;
    words[SQUARES_AT + bin]! += Math.round(step * step / halved);
  }
  return readMeter(words, lights.length);
}

export const noDarker = (seen: MeterReading, expected?: MeterReading): MeterReading => expected ? {
  ...seen, meanCdM2: Math.max(seen.meanCdM2, expected.meanCdM2), usualCdM2: Math.max(seen.usualCdM2, expected.usualCdM2), meteredCdM2: Math.max(seen.meteredCdM2, expected.meteredCdM2),
} : seen;

export function readMeter(words: Uint32Array, pixels: number): MeterReading {
  const dark = Math.max(0, pixels - words[LIT_WORD]!), from = 0.05 * pixels, to = 0.95 * pixels;
  const shares = new Float64Array(LIGHT_BINS + 1).fill(dark / Math.max(1, pixels));
  const places = placesIn(words, pixels, 0, SUMS_AT, SQUARES_AT, LIGHT_BINS), middle = (bin: number) => lightAt(placeAt(places, bin, 0.5));
  let mean = 0, logs = 0, seen = dark, bright = 0;
  logs += Math.max(0, Math.min(dark, to) - from) * -16;
  for (let bin = 0; bin < LIGHT_BINS; bin++) {
    const count = words[bin]!;
    shares[bin + 1] = (seen + count) / Math.max(1, pixels);
    if (count === 0) continue;
    mean += count * middle(bin);
    const low = Math.max(seen, from), high = Math.min(seen + count, to);
    if (high > low) logs += (high - low) * Math.log2(lightAt(placeAt(places, bin, ((low + high) / 2 - seen) / count)));
    if (seen < 0.98 * pixels) bright = lightAt(placeAt(places, bin, (0.98 * pixels - seen) / count));
    seen += count;
  }
  const depths = words.subarray(DEPTH_AT, SUMS_AT), away = placesIn(words, pixels, DEPTH_AT, DEPTH_SUMS_AT, DEPTH_SQUARES_AT, DEPTH_BINS), hits = depths.reduce((sum, count) => sum + count, 0);
  let half = 0, subject = Infinity;
  for (let bin = 0; bin < DEPTH_BINS && hits > 0; bin++) {
    const count = depths[bin]!;
    if (half + count >= hits / 2) { subject = 2 ** (placeAt(away, bin, (hits / 2 - half) / count) / 2 - 6); break; }
    half += count;
  }
  const metered = words.subarray(0, LIGHT_BINS).reduce((sum, count, bin) => sum + count * (count && Math.min(middle(bin), bright || Infinity)), 0) / Math.max(1, pixels);
  return { meanCdM2: mean / Math.max(1, pixels), usualCdM2: 2 ** (logs / Math.max(1, to - from)), meteredCdM2: metered, subjectM: subject, shares, ...places };
}
