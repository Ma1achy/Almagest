export type Bands8 = readonly [number, number, number, number, number, number, number, number];
// source: ISO 266:1997, preferred octave bands, Hz.
export const BAND_HZ: Bands8 = [63, 125, 250, 500, 1000, 2000, 4000, 8000];

const LOWEST_HEARD_HZ = 20, HIGHEST_HEARD_HZ = 16000;
export function bandAt(freqHz: number): number {
  if (freqHz < LOWEST_HEARD_HZ || freqHz >= HIGHEST_HEARD_HZ) return -1;
  return Math.min(BAND_HZ.length - 1, Math.max(0, Math.round(Math.log2(freqHz / 1000)) + 4));
}
export const bandsOf = (of: (band: number) => number): Bands8 => [of(0), of(1), of(2), of(3), of(4), of(5), of(6), of(7)];
