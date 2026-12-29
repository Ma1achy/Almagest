import type { AnswerFault, Take } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';
import { atPlace } from '../run/fields/addressed';
import { cueMake } from './around/cue';
import { powerOf } from './emit';
import { mediumNamed } from './medium/media';

interface SoundCheck { readonly of: string; readonly state: 'healthy' | 'late' | 'fails'; readonly says: string; readonly next?: string }

export async function soundDoctor({ address, moment, seed }: { readonly address: string | null; readonly moment: Moment; readonly seed: number }, take?: Take): Promise<SoundCheck> {
  const of = 'sound', next = 'sound about 0 0';
  const air = mediumNamed('earth-air'), cue = cueMake('ok', 0n, seed);
  if (!air.ok || !air.value || !cue.ok) return { of, state: 'fails', says: 'The camera sounds cannot be made.' };
  const power = powerOf(cue.value, air.value);
  if (!power.ok || !power.value.some(p => p > 0)) return { of, state: 'fails', says: 'The camera sounds are silent in air.' };
  if (!address || !take) return { of, state: 'healthy', says: 'The camera sounds. Visit a world to hear what stands on it.', next };
  const face = await atPlace(take, 'sound', { address: address as Parameters<typeof atPlace>[2]['address'], moment });
  return face.ok ? { of, state: 'healthy', says: 'The camera sounds, and the place answers.', next }
    : { of, state: 'late', says: `The place cannot be heard: ${unheard(face.error)}.`, next };
}

const unheard = (fault: AnswerFault): string => 'what' in fault ? fault.what : fault.kind;
