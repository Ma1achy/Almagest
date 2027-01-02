import { failed, succeeded, unhandled, type Result } from '../../core/result';
import { systemAt, type SystemAtMoment, type SystemBirthFault } from '../births/face';
import type { Spec } from '../systems/record';
import type { Moment } from '../time/clock';
import type { SystemAgeFault } from './system';

// source: ../births/history.ts systemSettledAgeMyr and ../births/disc.ts, the last impacts end by 110 million years and no disc lives for longer than 26
export const ALL_SETTLED_GYR = .11;
export class SystemFormation {
  private held?: Result<SystemAtMoment, SystemBirthFault>;
  constructor(private readonly spec: Spec) {}

  reference(): Result<SystemAtMoment, SystemBirthFault> {
    return this.held ??= systemAt(this.spec, 0n);
  }

  at(moment: Moment, ageGyr: number, firstChangeGyr: number): Result<SystemAtMoment | null, SystemAgeFault> {
    if (ageGyr >= Math.min(ALL_SETTLED_GYR, firstChangeGyr)) return succeeded(null);
    const reference = this.reference();
    if (!reference.ok) return refusal(reference.error);
    const { cloud, settledAgeMyr } = reference.value;
    if (ageGyr * 1000 < -cloud.freeFallMyr || ageGyr >= Math.min(settledAgeMyr / 1000, firstChangeGyr)) {
      return succeeded(null);
    }
    const formation = systemAt(this.spec, moment);
    return formation.ok ? formation : refusal(formation.error);
  }
}

function refusal(error: SystemBirthFault): Result<never, SystemAgeFault> {
  switch (error.kind) {
    case 'invalid-address':
    case 'kept-record':
    case 'no-drifter-at-cell': return failed({ kind: 'not-in-yet', what: error.say });
    default: return unhandled(error);
  }
}
