import { sayFault, type Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { measureMotionScenario, motionFaultText, PROOF_SCENARIOS } from './bench';

export interface MotionDoctorAsk {
  readonly seed: number;
  readonly moment: Moment;
}

export interface MotionDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

export async function motionRenderDoctor(ask: MotionDoctorAsk, take?: Take): Promise<MotionDoctorLine> {
  if (take) {
    const light = await take('light');
    if (!light.ok) return { of: 'motion-render', state: 'fails', says: sayFault(light.error), next: 'doctor' };
  }

  let worstErrPx = 0;
  let totalMovingPx = 0;
  let totalSources = 0;

  for (const name of PROOF_SCENARIOS) {
    const measured = measureMotionScenario(name, {
      seed: ask.seed,
      moment: ask.moment,
      width: 96,
      height: 64,
      shutterS: 1 / 30,
    });
    if (!measured.ok) {
      return {
        of: 'motion-render',
        state: 'fails',
        says: `${name} failed (${measured.error.kind}: ${motionFaultText(measured.error)})`,
        next: `motion proof ${name}`,
      };
    }
    if (!measured.value.deterministic) {
      return {
        of: 'motion-render',
        state: 'fails',
        says: `${name} clock jump changed surface hit bits`,
        next: `motion why ${name}`,
      };
    }
    worstErrPx = Math.max(worstErrPx, measured.value.maxMotionErrorPx);
    totalMovingPx += measured.value.vectors.movingPixels;
    totalSources += measured.value.particleSourceCount;
  }

  const healthy = worstErrPx < 0.1 && totalMovingPx > 0;
  return {
    of: 'motion-render',
    state: healthy ? 'healthy' : 'fails',
    says: `4 proof scenes deterministic, max motion error ${worstErrPx.toFixed(4)} px (< 0.1 px), ${totalMovingPx} moving px, ${totalSources} world-born particle sources`,
    next: 'motion proof herd',
  };
}
