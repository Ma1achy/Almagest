import { type Result, succeeded } from '../../core/result';
import type { Moment } from '../time/clock';
import type { Common } from '../common';
import type { Place } from '../interface';
import type { TimeLimitFault } from '../time/limit-words';
import { between } from '../sky';
import { cosmicInstantAt, momentAtEtaMpc } from './cosmic-time';

export type TimeMode = 'everywhere' | 'light-running' | 'light-stopped';
export interface Eye { readonly mode: TimeMode; readonly moment: Moment; readonly place: Place; readonly stoppedAt?: { readonly moment: Moment; readonly place: Place }; readonly how?: Common }

export function seenAt(target: Place, eye: Eye): Result<Moment, TimeLimitFault> {
  if (eye.mode === 'everywhere') return succeeded(eye.moment);
  const { moment, place } = eye.mode === 'light-stopped' && eye.stoppedAt || eye, now = cosmicInstantAt(moment, eye.how);
  if (!now.ok) return now;
  const [x, y, z] = between(place, target), awayMpc = Math.sqrt(x * x + y * y + z * z);
  return awayMpc === 0 ? succeeded(moment) : momentAtEtaMpc(now.value.etaMpc - awayMpc, eye.how);
}
