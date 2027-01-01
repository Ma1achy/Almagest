import type { Job, JobSource } from '../../../engine/run/jobs/queue';
import { makeArc, type ArcAsk, type ArcMade } from '../../../makers/life/star-life/flight/arc';
import { cutFor, matSample, type MatForm, type MatStar } from '../../../makers/life/star-life/growth/mat';
import { curvesOf, type CurveAsk } from './corona/curve-asks';
import type { Curves } from './corona/curves';
import { makePulsarWebThreads, pulsarWebSteps, type PulsarWebThreadAsk, type PulsarWebThreadsMade } from './corona/pulsar-web-threads';
import { shellJobs } from './corona/shell-points';
import { makeThreads, threadSteps, type ThreadAsk, type ThreadsMade } from './corona/threads/lines';
import { lineJobs, ropeSteps, ropeThreads, type RopeAsk } from './corona/white';
import { feedingJobs } from './feeding/index';
import { crustJobs } from './neutron/crust';
import { starLight } from './sun/light';

export interface MatCutAsk { readonly star: MatStar; readonly form: MatForm; readonly coverMean: number; readonly soft: number }
const MAT_CUT_SAMPLES = 4000;
export const matCutOf = ({ star, form, coverMean, soft }: MatCutAsk) => ({ cut: cutFor(matSample(star, form, 0, MAT_CUT_SAMPLES, MAT_CUT_SAMPLES), coverMean, soft) });

// source: ESTIMATE, the queue measures each of these after its first run
const curves: Job<CurveAsk, Curves> = { estimateMs: 600, keep: 'star-curves-1', run: curvesOf };
const threads: Job<ThreadAsk, ThreadsMade> = { estimateMs: 900, keep: 'star-threads-1', sliceMs: () => 8, run: makeThreads, steps: threadSteps };
const web: Job<PulsarWebThreadAsk, PulsarWebThreadsMade> = { estimateMs: 2000, keep: 'star-web-1', sliceMs: () => 8, run: makePulsarWebThreads, steps: pulsarWebSteps };
const rope: Job<RopeAsk, { readonly points: Float32Array<ArrayBuffer> }> = { estimateMs: 900, keep: 'star-rope-1', sliceMs: () => 8, run: ({ eruption, eye }) => ({ points: ropeThreads(eruption, eye) }),
  *steps({ eruption, eye }) { return { points: yield* ropeSteps(eruption, eye) }; } };
const matCut: Job<MatCutAsk, { readonly cut: number }> = { estimateMs: 300, keep: 'star-mat-cut-1', run: matCutOf };
const arc: Job<ArcAsk, ArcMade> = { estimateMs: 2000, keep: 'star-arc-1', run: makeArc };

export const stellarJobs = { id: 'stellar', jobs: {
  surface: starLight.jobs.surface, follow: { ...lineJobs.jobs.follow, keep: 'star-follow-1' }, points: { ...shellJobs.jobs.points, keep: 'star-points-1' }, heat: crustJobs.jobs.heat,
  'feeding-star': feedingJobs.jobs.star, 'feeding-flow': feedingJobs.jobs.flow,
  curves, threads, rope, web, 'mat-cut': matCut, arc,
} } satisfies JobSource;

type StellarJobs = typeof stellarJobs.jobs;
export type StellarJob = keyof StellarJobs;
export type StellarAsk<K extends StellarJob> = Parameters<StellarJobs[K]['run']>[0];
export type StellarMade<K extends StellarJob> = ReturnType<StellarJobs[K]['run']>;
