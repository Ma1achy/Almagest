import type { CandelaPerM2, Metres, UnitInterval } from '../../../../core/units';
import type { ToneRecipeRecord } from '../capture/records';

// source: picture-bridge.wgsl unpack_radiance, which fills these words: 256 steps of light from 2^-16 to 2^16 cd/m2, then 64 half doublings of distance from 2^-6 m near the middle of the picture
const LIGHT_BINS = 256, LIT_WORD = 256, DEPTH_AT = 260, DEPTH_BINS = 64;
export const METER_WORDS = DEPTH_AT + DEPTH_BINS;

export interface MeterReading {
  readonly meanCdM2: CandelaPerM2;
  readonly usualCdM2: CandelaPerM2;
  readonly meteredCdM2: CandelaPerM2;
  readonly subjectM: Metres;
  readonly shares: Float64Array;
}

const lightOf = (bin: number) => 2 ** (((bin + 0.5) * 32) / 255 - 16);

export function lightBelow({ shares }: Pick<MeterReading, 'shares'>, share: UnitInterval): CandelaPerM2 {
  const bin = shares.findIndex(below => below > share);
  return bin <= 0 ? 0 : lightOf(Math.min(bin, LIGHT_BINS) - 1);
}

export function stretchOf(reading: Pick<MeterReading, 'shares'>, tone: ToneRecipeRecord): { readonly blackFloor?: number; readonly whiteSpan?: number } {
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
  for (const light of lights) if (light > 0) {
    words[Math.min(LIGHT_BINS - 1, Math.max(0, Math.floor((Math.log2(light) + 16) * 255 / 32)))]!++;
    words[LIT_WORD]!++;
  }
  return readMeter(words, lights.length);
}

export const noDarker = (seen: MeterReading, expected?: MeterReading): MeterReading => expected ? {
  ...seen, meanCdM2: Math.max(seen.meanCdM2, expected.meanCdM2), usualCdM2: Math.max(seen.usualCdM2, expected.usualCdM2), meteredCdM2: Math.max(seen.meteredCdM2, expected.meteredCdM2),
} : seen;

export function readMeter(words: Uint32Array, pixels: number): MeterReading {
  const dark = Math.max(0, pixels - words[LIT_WORD]!), from = 0.05 * pixels, to = 0.95 * pixels;
  const shares = new Float64Array(LIGHT_BINS + 1).fill(dark / Math.max(1, pixels));
  let mean = 0, logs = 0, seen = dark, bright = 0;
  logs += Math.max(0, Math.min(dark, to) - from) * -16;
  for (let bin = 0; bin < LIGHT_BINS; bin++) {
    const count = words[bin]!;
    shares[bin + 1] = (seen + count) / Math.max(1, pixels);
    if (count === 0) continue;
    mean += count * lightOf(bin);
    logs += Math.max(0, Math.min(seen + count, to) - Math.max(seen, from)) * Math.log2(lightOf(bin));
    if (seen < 0.98 * pixels) bright = lightOf(bin);
    seen += count;
  }
  const depths = words.subarray(DEPTH_AT, METER_WORDS), hits = depths.reduce((sum, count) => sum + count, 0);
  let half = 0, subject = Infinity;
  for (let bin = 0; bin < DEPTH_BINS && hits > 0; bin++) { half += depths[bin]!; if (half >= hits / 2) { subject = 2 ** ((bin + 0.5) / 2 - 6); break; } }
  const metered = words.subarray(0, LIGHT_BINS).reduce((sum, count, bin) => sum + count * Math.min(lightOf(bin), bright || Infinity), 0) / Math.max(1, pixels);
  return { meanCdM2: mean / Math.max(1, pixels), usualCdM2: 2 ** (logs / Math.max(1, to - from)), meteredCdM2: metered, subjectM: subject, shares };
}
