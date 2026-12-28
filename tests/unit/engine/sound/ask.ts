import type { Result } from '../../../../src/core/result';
import { hear, soundNamed, type AskedOf } from '../../../../src/engine/sound/hear';
import { mediumNamed } from '../../../../src/engine/sound/medium/media';
import { solidNamed, type GroundState } from '../../../../src/engine/simulate/matter/surface/solid';
import type { SoundRecord } from '../../../../src/makers/shared/sound/records/form';
import { decibels, spectrumOf } from '../../../../src/makers/shared/sound/wave/spectrum';

export const RATE = 48000;
export function sure<T>(answer: Result<T, { readonly kind: string }>): T {
  if (!answer.ok) throw Error(JSON.stringify(answer.error));
  return answer.value;
}
export const medium = (name: string) => sure(mediumNamed(name));
export const solid = (name: string, state?: GroundState) => sure(solidNamed(name, state));
export const record = (name: string): SoundRecord => sure(soundNamed(name));
export interface Place extends Partial<AskedOf> { medium?: string; ground?: GroundState; gravityMs2?: number }
export function heard(sound: string | SoundRecord, { medium: name, ground, gravityMs2, ...asked }: Place = {}): Float32Array {
  const r = typeof sound === 'string' ? record(sound) : sound;
  return sure(hear(r, { seed: 7, start: 0n, count: RATE, sampleRateHz: RATE, ...asked }, { outside: medium(name ?? r.medium), cabin: medium('earth-air'), ground, gravityMs2 })).pressurePa;
}
export const spectrum = (samples: Float32Array) => spectrumOf(samples, RATE);
export const db = (samples: Float32Array) => decibels(spectrum(samples).powerPa2, 20e-6);
