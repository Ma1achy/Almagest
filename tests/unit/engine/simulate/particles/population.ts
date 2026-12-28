import type { ParticleSourceRecord } from '../../../../../src/makers/shared/particles/types';
import type { Moment } from '../../../../../src/universe/time/clock';
import { type ParticleInspection, inspectParticle } from '../../../../../src/engine/simulate/particles/inspect';
import { good } from './source';
import { activeParticleWindow } from '../../../../../src/makers/shared/particles/window';

export function living(source: ParticleSourceRecord, now: Moment): ParticleInspection[] {
  const { firstNumber, endNumber } = good(activeParticleWindow(source, now));
  const found: ParticleInspection[] = [];
  for (let n = firstNumber; n < endNumber; n++) {
    const one = good(inspectParticle(source, n, now));
    if (one.status === 'alive') found.push(one);
  }
  return found;
}

export const total = (all: readonly ParticleInspection[], of: 'massKg' | 'coverM2' | 'emissivePowerW') => all.reduce((sum, p) => sum + p[of], 0);
