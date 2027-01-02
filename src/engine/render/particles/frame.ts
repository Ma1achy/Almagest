import { len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { succeeded, type Result } from '../../../core/result';
import type { ParticleFault } from '../../../makers/shared/particles/faults';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import type { Moment } from '../../../universe/time/clock';
import { Shape, type FlatScene, type MarkShape } from '../debug-picture/scene';
import { particleEvaluate, particleSlotTiming, particleTint } from '../../simulate/particles/law.twin';
import { packSourceConfigInto, packWindowTimingInto, SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS, SOURCE_TIMING_WORDS } from '../../simulate/particles/pack';
import { planParticleWork, type ParticleAsk, type ParticleFrameWork } from '../../simulate/particles/work';
import type { Glint } from './glint';

export interface ParticleDrawReport {
  readonly work: ParticleFrameWork;
  readonly marksDrawn: number;
  readonly wayLinesDrawn: number;
  readonly solverStepsRun: number;
}

export interface ParticleLightReport {
  readonly work: ParticleFrameWork;
  readonly lit: number;
  readonly points: number;
}

interface Living {
  readonly source: ParticleSourceRecord;
  readonly frame: number;
  readonly atM: Vector3;
  readonly wayM: Vector3;
  readonly acrossM: number;
  readonly wayPx: number;
}

const SHAPE_BY_CODE: readonly MarkShape[] = [Shape.disc, Shape.square, Shape.diamond, Shape.cross, Shape.pin];
const LEAST_WAY_PX = 0.75;
// source: ESTIMATE, drops worked out in one picture and points along one streak
const MOST_LIT = 4000, MOST_ALONG = 24;

export class ParticleFrameWriter {
  private readonly cfg = new Array<number>(SOURCE_CFG_FLOATS).fill(0);
  private readonly words = new Array<number>(SOURCE_HEADER_WORDS).fill(0);
  private readonly timing = new Array<number>(SOURCE_TIMING_WORDS).fill(0);

  private *living(work: ParticleFrameWork, space: number): Generator<Living, number> {
    let solverStepsRun = 0;
    for (const { source, pxPerM, group, window, evaluatedSlots } of work.plans) {
      const frame = source.frameIndex ?? space;
      packSourceConfigInto(source, this.cfg, 0, this.words, 0, group, pxPerM);
      packWindowTimingInto(window, this.timing, 0);
      const seed = this.words[0]!, [firstLow, firstHigh] = window.firstNumberWords;
      const { wayShutterS } = source.parts.optical;
      for (let slot = 0; slot < evaluatedSlots; slot++) {
        const index = slot * group.stride;
        const timed = particleSlotTiming(seed, firstLow, firstHigh, index, this.timing, window.gridStepS), ageS = timed[0]!;
        if (ageS < 0) continue;
        const low = (firstLow + index) >>> 0, high = (firstHigh + (low < firstLow ? 1 : 0)) >>> 0;
        const state = particleEvaluate(this.cfg, this.words, low, high, ageS, timed[1]!, window.gridStepS, timed[2]!, timed[3]!);
        solverStepsRun += state[13]!;
        if (state[0]! < 0.5) continue;
        const wayM: Vector3 = [state[6]! * wayShutterS, state[7]! * wayShutterS, state[8]! * wayShutterS];
        yield { source, frame, atM: [state[3]!, state[4]!, state[5]!], acrossM: state[9]!, wayM, wayPx: len(wayM) * pxPerM };
      }
    }
    return solverStepsRun;
  }

  drawIntoScene(scene: FlatScene, space: number, asks: readonly ParticleAsk[], now: Moment, focalPx: number, mostSlots?: number): Result<ParticleDrawReport, ParticleFault> {
    const planned = planParticleWork(asks, now, focalPx, mostSlots);
    if (!planned.ok) return planned;
    let marksDrawn = 0, wayLinesDrawn = 0;
    const living = this.living(planned.value, space);
    let next = living.next();
    for (; !next.done; next = living.next()) {
      const { frame, atM: [x, y, z], wayM: [dx, dy, dz], acrossM, wayPx } = next.value;
      const colour = particleTint(this.words[4]!, Math.fround(acrossM * this.cfg[45]!));
      scene.mark(frame, x, y, z, colour, 0, 1, SHAPE_BY_CODE[this.words[5]!]!, acrossM);
      marksDrawn++;
      if (wayPx >= LEAST_WAY_PX) {
        scene.line(frame, [x, y, z], [x - dx, y - dy, z - dz], colour);
        wayLinesDrawn++;
      }
    }
    return succeeded({ work: planned.value, marksDrawn, wayLinesDrawn, solverStepsRun: next.value });
  }

  lightIntoScene(scene: FlatScene, space: number, asks: readonly ParticleAsk[], now: Moment, focalPx: number, glint: (source: ParticleSourceRecord) => Glint | undefined): Result<ParticleLightReport, ParticleFault> {
    const planned = planParticleWork(asks, now, focalPx, MOST_LIT);
    if (!planned.ok) return planned;
    let lit = 0, points = 0;
    for (const { source, frame, atM, wayM, acrossM, wayPx } of this.living(planned.value, space)) {
      const seen = glint(source);
      if (!seen) continue;
      const along = Math.min(MOST_ALONG, Math.max(1, Math.ceil(wayPx)));
      const radiusM = acrossM / 2 * seen.radiusShare / Math.sqrt(along);
      for (let k = 0; k < along; k++)
        scene.spectra.put(frame, sub(atM, scale(wayM, (k + 0.5) / along)), 0xffffffff, 1, undefined, 0, seen.temperatureK, radiusM);
      lit++;
      points += along;
    }
    return succeeded({ work: planned.value, lit, points });
  }
}
