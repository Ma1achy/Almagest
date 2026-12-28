import { succeeded, type Result } from '../../../core/result';
import type { ParticleFault } from '../../../makers/shared/particles/faults';
import type { Moment } from '../../../universe/time/clock';
import { packSourceConfigInto, packWindowTimingInto, SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS, SOURCE_TIMING_WORDS } from '../../simulate/particles/pack';
import { planParticleWork, type ParticleAsk, type ParticleFrameWork } from '../../simulate/particles/work';

export interface PackedParticleBatch {
  readonly work: ParticleFrameWork;
  readonly header: Uint32Array<ArrayBuffer>;
  readonly sourcesCfg: Float32Array<ArrayBuffer>;
  readonly sourcesWords: Uint32Array<ArrayBuffer>;
  readonly sourcesTiming: Uint32Array<ArrayBuffer>;
  readonly sourceSpans: Uint32Array<ArrayBuffer>;
}

export function packParticleBatch(asks: readonly ParticleAsk[], now: Moment, focalPx: number, mostSlots?: number): Result<PackedParticleBatch, ParticleFault> {
  const planned = planParticleWork(asks, now, focalPx, mostSlots);
  if (!planned.ok) return planned;
  const work = planned.value, plans = work.plans.filter(plan => plan.evaluatedSlots > 0), count = Math.max(1, plans.length);
  const sourcesCfg = new Float32Array(count * SOURCE_CFG_FLOATS), sourcesWords = new Uint32Array(count * SOURCE_HEADER_WORDS);
  const sourcesTiming = new Uint32Array(count * SOURCE_TIMING_WORDS), sourceSpans = new Uint32Array(count * 4);
  let start = 0;
  plans.forEach(({ source, group, pxPerM, window, evaluatedSlots }, i) => {
    packSourceConfigInto(source, sourcesCfg, i * SOURCE_CFG_FLOATS, sourcesWords, i * SOURCE_HEADER_WORDS, group, pxPerM);
    packWindowTimingInto(window, sourcesTiming, i * SOURCE_TIMING_WORDS);
    sourceSpans.set([start, evaluatedSlots, ...window.firstNumberWords], i * 4);
    start += evaluatedSlots;
  });
  return succeeded({ work, header: Uint32Array.of(start, start, plans.length, 0), sourcesCfg, sourcesWords, sourcesTiming, sourceSpans });
}
