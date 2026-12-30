import type { Making } from '../making';
import { drawFour, floorDiv, TWO_PI } from '../time';
import { fourier } from './fourier';

export const NOISE_FRAME = 2048;
const FRAME = NOISE_FRAME, HALF = FRAME >> 1, LEAST_DRAW = 2 ** -25;
const WINDOW = Float64Array.from({ length: FRAME }, (_, i) => Math.sin(Math.PI * (i + 0.5) / FRAME));

// source: Box and Muller 1958.
function bellPair(u: number, v: number): [number, number] {
  const r = Math.sqrt(-2 * Math.log(Math.max(u, LEAST_DRAW)));
  return [r * Math.cos(TWO_PI * v), r * Math.sin(TWO_PI * v)];
}

export function shareOfPower(shape: (freqHz: number) => number, sampleRateHz: number): (freqHz: number) => number {
  const stepHz = sampleRateHz / FRAME;
  let area = 0;
  for (let k = 1; k < HALF; k++) area += shape(k * stepHz) * stepHz;
  return area > 0 ? freqHz => shape(freqHz) / area : () => 0;
}

type Place = Pick<Making, 'out' | 'startSample' | 'sampleRateHz' | 'seed'>;
export function addNoise({ out, startSample, sampleRateHz, seed }: Place, streamName: string, powerAt: (frameMiddle: bigint) => (freqHz: number) => number, loudnessAt?: (sample: bigint) => number): void {
  const count = out.length, hop = BigInt(HALF), stepHz = sampleRateHz / FRAME, re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  const first = floorDiv(startSample, hop) - 1n, last = floorDiv(startSample + BigInt(count - 1), hop);
  for (let frame = first; frame <= last; frame++) {
    const power = powerAt((frame + 1n) * hop);
    re.fill(0); im.fill(0);
    for (let k = 1; k < HALF; k += 2) {
      const [u, v, s, t] = drawFour(seed, streamName, frame, k), [a, b] = bellPair(u, v), [c, d] = bellPair(s, t);
      for (const [bin, x, y] of [[k, a, b], [k + 1, c, d]] as const) {
        if (bin >= HALF) continue;
        const size = 0.5 * FRAME * Math.sqrt(power(bin * stepHz) * stepHz);
        re[bin] = re[FRAME - bin] = size * x;
        im[bin] = size * y; im[FRAME - bin] = -size * y;
      }
    }
    fourier(re, im, true);
    const offset = Number(frame * hop - startSample), from = Math.max(0, offset), to = Math.min(count, offset + FRAME);
    for (let i = from; i < to; i++) out[i]! += re[i - offset]! * WINDOW[i - offset]! * (loudnessAt ? loudnessAt(startSample + BigInt(i)) : 1);
  }
}
