import { TWO_PI } from '../time';

// source: complex rotation z[n+1] = exp((-decay + i omega) / rate) z[n]. Restart on impact-relative boundaries to bound drift and keep arbitrary cuts exact.
const RESET = 128;
export function addRing(out: Float32Array, at: number, rateHz: number, freqHz: number, decayPerS: number, pressurePa: number, lengthS: number, riseS = 0): void {
  const last = Math.min(out.length - at, Math.floor(lengthS * rateHz)), first = Math.max(0, -at);
  if (first >= last || !pressurePa) return;
  const phase = TWO_PI * freqHz / rateHz, loss = decayPerS / rateHz, rise = riseS * rateHz;
  const step = Math.exp(-loss), real = step * Math.cos(phase), imag = step * Math.sin(phase);
  for (let base = first - first % RESET; base < last; base += RESET) {
    const amplitude = pressurePa * Math.exp(-loss * base), edge = Math.min(last, base + RESET);
    let x = amplitude * Math.cos(phase * base), y = amplitude * Math.sin(phase * base);
    for (let i = base; i < edge; i++) {
      if (i >= first) out[at + i]! += i < rise ? y * (0.5 - 0.5 * Math.cos(Math.PI * i / rise)) : y;
      const next = real * x - imag * y;
      y = imag * x + real * y;
      x = next;
    }
  }
}
