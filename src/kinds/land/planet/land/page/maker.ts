import { heard } from '../../../../../core/workers/spawn';
import { sayFault } from '../../../../../universe/address/faces';
import type { firstGround, FirstAsk, season } from './first';
import { planetPlan } from '../../requests';
import { siteGridOnly } from '../../../../../makers/land/planet-sites/site-place';
import type { Jobs, Reason } from '../../../../../engine/run/jobs/queue';
import { work } from '../../../../../engine/run/jobs/index';
import { mapNote } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { SOLVED_PLACE, groundPage, tellMap, type SolvedPlace } from '../../requests';
import type { Page } from './index';
import type { Patch } from '../ground/patch';
import type { PageJob } from './work';

export interface Opening {
  source: string; job: string; state: string; short: boolean; about: string;
  waitedMs: number; askedPx: number; askedBy: Reason[];
}
export interface PageMaker<P = Page> {
  first?(ask: FirstAsk, reason: Reason, px: () => number): Promise<ReturnType<typeof firstGround>>;
  season?(ask: Parameters<typeof season>[0], reason: Reason, px: () => number): Promise<ReturnType<typeof season>>;
  /** Solves the whole law of a place whose first pages came in a coarse form, and tells every worker. */
  solve?(ask: FirstAsk, reason: Reason, px: () => number): Promise<void>;
  opening?(): Opening[];
  ask(job: PageJob, done: (page: P, ms: number) => void, failed: (why: string) => void, reason?: Reason, errorPx?: () => number): (() => void) | void;
  stop(): void;
}
export function drawnMaker(side: number, pool?: Jobs): PageMaker<Page | Patch> {
  const patch = pageMaker(side, pool), whole = pageMaker(undefined, pool);
  return {
    first: patch.first, season: patch.season, solve: patch.solve,
    ask: (job, ...rest) => ((job.land.made && job.level > 0 && !siteGridOnly(job.land)) ? whole : patch as PageMaker<Page | Patch>).ask(job, ...rest),
    stop() { patch.stop(); whole.stop(); },
  };
}
export function pageMaker(): PageMaker;
export function pageMaker(side: number, jobs?: Jobs): PageMaker<Patch>;
export function pageMaker(side?: undefined, jobs?: Jobs): PageMaker;
export function pageMaker<P extends Page | Patch = Page>(side?: number, pool?: Jobs): PageMaker<P> {
  const open = new Set<AbortController>();
  return {
    first: (ask, reason, px) => (pool ?? work()).request(planetPlan, 'form', ask, reason, undefined, px),
    season: (ask, reason, px) => (pool ?? work()).request(planetPlan, 'season', ask, reason, undefined, px),
    async solve(ask, reason, px) {
      const jobs = pool ?? work(), solved = await jobs.request<SolvedPlace>(planetPlan, 'solve', ask, reason, undefined, px);
      jobs.know(SOLVED_PLACE, planetPlan.jobs.solve.key(ask), solved);
    },
    ask(job, done, failed, reason = 'screen', errorPx) {
      const jobs = pool ?? work();
      tellMap(jobs, mapNote(job.land, job.radiusM));
      const controller = new AbortController(), { signal } = controller;
      open.add(controller);
      heard(groundPage(jobs, side ? { ...job, side } : job, reason, signal, errorPx).then(answer => {
        open.delete(controller);
        if (signal.aborted) return;
        if (answer.ok) done(answer.value.page as P, answer.value.ms);
        else failed(sayFault(answer.error));
      }, e => {
        open.delete(controller);
        if (!signal.aborted) failed(String(e));
      }), 'Making a ground page');
      return () => controller.abort();
    },
    stop: () => { for (const controller of open) controller.abort(); },
  };
}
