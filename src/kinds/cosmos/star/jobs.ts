import { digestText } from '../../../core/random/mix';
import { recordText, type Job, type JobSource } from '../../../engine/run/jobs/queue';
import { atOnce } from '../../../makers/cosmos/galaxy/slices';
import { arcSteps, makeArc, type ArcAsk, type ArcMade } from '../../../makers/life/star-life/flight/arc';
import { cutFor, matSampleSteps, type MatForm, type MatStar } from '../../../makers/life/star-life/growth/mat';
import { curvesOf, curvesSteps, type CurveAsk } from './corona/curve-asks';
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
export function* matCutSteps({ star, form, coverMean, soft }: MatCutAsk): Generator<void, { readonly cut: number }> {
  const samples = yield* matSampleSteps(star, form, 0, MAT_CUT_SAMPLES, MAT_CUT_SAMPLES);
  yield;
  return { cut: cutFor(samples, coverMean, soft) };
}
export const matCutOf = (ask: MatCutAsk) => atOnce(matCutSteps(ask));

const askKey = (ask: unknown) => digestText(recordText(ask));
const webKey = ({ seed, stretch, density = 1 }: PulsarWebThreadAsk) => JSON.stringify([seed, stretch, Math.min(1, Math.max(0.2, density))]);

// source: MEASURED with node on an M3 under load (1 January 2027): curves 0.06-12.8 s (1.5-13.2 MB), threads 0.8-5.6 s (3.1-12.1 MB), web 4.7 s (4.7 MB), rope 0.3 s (4.6 MB), mat-cut 1.1-1.3 s (58 B), arc 2.9-5.7 s (10.2 MB)
const curves: Job<CurveAsk, Curves> = { estimateMs: 800, keep: 'stellar-curves-1', ofView: true, key: askKey, sliceMs: () => 8, run: curvesOf, steps: curvesSteps };
const threads: Job<ThreadAsk, ThreadsMade> = { estimateMs: 2500, keep: 'stellar-threads-1', key: askKey, sliceMs: () => 8, run: makeThreads, steps: threadSteps };
const web: Job<PulsarWebThreadAsk, PulsarWebThreadsMade> = { estimateMs: 4500, keep: 'stellar-web-1', key: webKey, sliceMs: () => 8, run: makePulsarWebThreads, steps: pulsarWebSteps };
const rope: Job<RopeAsk, { readonly points: Float32Array<ArrayBuffer> }> = { estimateMs: 300, keep: 'stellar-rope-1', ofView: true, sliceMs: () => 8, run: ({ eruption, eye }) => ({ points: ropeThreads(eruption, eye) }),
  *steps({ eruption, eye }) { return { points: yield* ropeSteps(eruption, eye) }; } };
const matCut: Job<MatCutAsk, { readonly cut: number }> = { estimateMs: 1200, keep: 'stellar-mat-cut-1', remember: true, key: askKey, sliceMs: () => 8, run: matCutOf, steps: matCutSteps };
const arc: Job<ArcAsk, ArcMade> = { estimateMs: 5000, keep: 'stellar-arc-1', key: askKey, sliceMs: () => 8, run: makeArc, steps: arcSteps };

export const stellarJobs = { id: 'stellar', jobs: {
  surface: starLight.jobs.surface, follow: lineJobs.jobs.follow, points: shellJobs.jobs.points, heat: crustJobs.jobs.heat,
  'feeding-star': feedingJobs.jobs.star, 'feeding-flow': feedingJobs.jobs.flow,
  curves, threads, rope, web, 'mat-cut': matCut, arc,
} } satisfies JobSource;

type StellarJobs = typeof stellarJobs.jobs;
export type StellarJob = keyof StellarJobs;
export type StellarAsk<K extends StellarJob> = Parameters<StellarJobs[K]['run']>[0];
export type StellarMade<K extends StellarJob> = ReturnType<StellarJobs[K]['run']>;
