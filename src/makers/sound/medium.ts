import { BAND_HZ, type Bands8 } from './bands';

export interface SoundMedium {
  readonly kind: 'gas' | 'liquid';
  readonly pressurePa: number;
  readonly temperatureK: number;
  readonly densityKgM3: number;
  readonly soundMps: number;
  readonly heatRatio: number;
  readonly viscosityPaS: number;
  readonly lossPerM: Bands8;
  readonly windMps?: readonly [number, number, number];
}
// source: ISO 1683, reference pressures for sound in gases and in liquids.
export const referencePa = (m: SoundMedium | null): number => m?.kind === 'liquid' ? 1e-6 : 20e-6;
export const impedance = (m: SoundMedium): number => m.densityKgM3 * m.soundMps;

export function amplitudeLossAt({ lossPerM }: SoundMedium, freqHz: number): number {
  const octave = Math.log2(freqHz / BAND_HZ[0]), i = Math.min(BAND_HZ.length - 2, Math.max(0, Math.floor(octave)));
  return lossPerM[i]! * (lossPerM[i + 1]! / lossPerM[i]!) ** (octave - i);
}

// source: ISO 2533 air at 20 C and one atmosphere, at which the loudnesses in the records hold.
export const REFERENCE_AIR = { densityKgM3: 1.204, soundMps: 343.2 } as const;
const REFERENCE_IMPEDANCE = REFERENCE_AIR.densityKgM3 * REFERENCE_AIR.soundMps;
// source: plane-wave power p^2 / (rho c): the same power in another medium.
export const samePower = (m: SoundMedium): number => Math.sqrt(impedance(m) / REFERENCE_IMPEDANCE);
