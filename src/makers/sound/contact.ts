import type { SoundSolid } from './making';
import type { SoundMedium } from './wave/medium';

export interface Knock { readonly struck: SoundSolid; readonly striker?: SoundSolid; readonly strikerKg: number; readonly radiusM: number; readonly speedMs: number }

// source: Hertz, as in Johnson, Contact Mechanics 1985, eq. 11.24: 2.87 (m^2 / (R E*^2 v))^(1/5). Without a solid striker, a drop flattens in the time it falls through itself.
export function contactS({ struck, striker, strikerKg, radiusM, speedMs }: Knock): number {
  if (!striker) return 2 * radiusM / speedMs;
  const softness = (1 - struck.poisson ** 2) / struck.youngPa + (1 - striker.poisson ** 2) / striker.youngPa;
  return 2.87 * ((strikerKg * softness) ** 2 / (radiusM * speedMs)) ** 0.2;
}

// source: Fourier transform of a push that rises and falls as half a sine wave, over its value at 0 Hz.
export function pushAt(freqHz: number, lengthS: number): number {
  const turns = 2 * freqHz * lengthS, away = 1 - turns * turns;
  return Math.abs(away) < 1e-6 ? Math.PI / 4 : Math.abs(Math.cos(0.5 * Math.PI * turns) / away);
}

// source: Richards, Westcott and Jeyapalan 1979, noise of a ball stopped short: compact dipole p = rho R^3 (dU^2/dt^2) / (2 c r), its push a squared sine; above k R = 1 it grows no more.
export function joltPa({ densityKgM3, soundMps }: SoundMedium, radiusM: number, speedMs: number, lengthS: number): number {
  const compact = 1 / (1 + (2 * Math.PI * radiusM / (soundMps * lengthS)) ** 2);
  return compact * densityKgM3 * radiusM ** 3 / (2 * soundMps) * 2 * Math.PI * speedMs / lengthS ** 2;
}
export function addJolt(out: Float32Array, startsAt: number, lengthSamples: number, pressurePa: number): void {
  const from = Math.max(0, startsAt), to = Math.min(out.length, startsAt + Math.ceil(lengthSamples));
  for (let i = from; i < to; i++) out[i]! += pressurePa * Math.sin(2 * Math.PI * (i - startsAt) / lengthSamples);
}
