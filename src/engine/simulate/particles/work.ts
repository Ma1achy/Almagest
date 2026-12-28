import { failed, succeeded, type Result } from '../../../core/result';
import type { ParticleFault } from '../../../makers/shared/particles/faults';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import { activeParticleWindow, type ParticleWindow } from '../../../makers/shared/particles/window';
import type { Moment } from '../../../universe/time/clock';
import { gatheringsAt, gatheringsLeaving, groupFor, type ParticleGroup } from './levels';

export const MARK_STRIDE_BYTES = 48;
export const WAY_LINE_STRIDE_BYTES = 64;
export const WORKGROUP_THREADS = 64;
export const MOST_PARTICLES = 100_000;

const ENDING_ROUNDS = 24;
const COARSER_BY = 0.25;

export interface ParticleAsk {
  readonly source: ParticleSourceRecord;
  readonly distanceToCameraM: number;
}

export interface SourceWorkPlan extends ParticleAsk {
  readonly group: ParticleGroup;
  readonly pxPerM: number;
  readonly window: ParticleWindow;
  readonly evaluatedSlots: number;
  readonly mostStepsPerSlot: number;
}

export interface ParticleFrameWork {
  readonly plans: readonly SourceWorkPlan[];
  readonly evaluatedSlots: number;
  readonly mostSolverSteps: number;
  readonly markBytes: number;
  readonly wayLineBytes: number;
  readonly coarserByGatherings: number;
}

export function solverStepBoundForSource(source: ParticleSourceRecord): number {
  const { body, forces, termination } = source.parts;
  const closed = termination.endsAtGround || termination.endsAtWater ? ENDING_ROUNDS + 1 : 1;
  if (Math.abs(forces.orbitRadPerS) > 1e-8 || body.terminalSpeedMps <= 1e-6 || source.fluidDensityKgM3 <= 1e-6 || forces.gridSteps === 0) return closed;
  const steadyWind = source.wind.gustAmplitudeMps <= 1e-5
    && source.wind.roughnessLengthM <= 1e-5
    && forces.vortexCoreRadiusM <= 1e-4
    && Math.abs(forces.thermalLiftMps) <= 1e-5;
  return steadyWind && !body.quadraticDrag ? closed : forces.gridSteps + 1;
}

export function planParticleWork(
  asks: readonly ParticleAsk[],
  now: Moment,
  focalPx: number,
  mostSlots = MOST_PARTICLES,
): Result<ParticleFrameWork, ParticleFault> {
  for (let coarser = 0; coarser <= 6; coarser += COARSER_BY) {
    const plans: SourceWorkPlan[] = [];
    let evaluatedSlots = 0, mostSolverSteps = 0;
    for (const { source, distanceToCameraM } of asks) {
      const longestS = source.parts.emission.maxLifeS * (1 + source.parts.emission.lifeJitter);
      const group = groupFor(Math.min(gatheringsLeaving(source.peakRatePerS * longestS), gatheringsAt(source, distanceToCameraM, focalPx) + coarser));
      const window = activeParticleWindow(source, now, group.stride);
      if (!window.ok) return window;
      const mostStepsPerSlot = solverStepBoundForSource(source), slots = window.value.candidateCount;
      plans.push({ source, distanceToCameraM, group, pxPerM: focalPx / Math.max(0.05, distanceToCameraM), window: window.value, evaluatedSlots: slots, mostStepsPerSlot });
      evaluatedSlots += slots;
      mostSolverSteps += slots * mostStepsPerSlot;
    }
    if (evaluatedSlots <= mostSlots) {
      return succeeded({
        plans,
        evaluatedSlots,
        mostSolverSteps,
        markBytes: evaluatedSlots * MARK_STRIDE_BYTES,
        wayLineBytes: evaluatedSlots * WAY_LINE_STRIDE_BYTES,
        coarserByGatherings: coarser,
      });
    }
  }
  return failed({ kind: 'too-many-sources', sources: asks.length, maxSlots: mostSlots });
}
