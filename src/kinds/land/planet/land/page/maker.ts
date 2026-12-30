import { cragSite } from './crag';
import type { Jobs, Reason } from '../../../../../engine/run/jobs/queue';
import { work } from '../../../../../engine/run/jobs/index';
import { mapNote } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { groundPage, tellMap } from '../../requests';
import type { Page } from './index';
import type { Patch } from '../ground/patch';
import type { PageJob } from './work';

export interface PageMaker<P = Page> { ask(job: PageJob, done: (page: P, ms: number) => void, failed: (why: string) => void, reason?: Reason, errorPx?: () => number): (() => void) | void; stop(): void }
export function drawnMaker(side: number, pool?: Jobs): PageMaker<Page | Patch> {
  const patch = pageMaker(side, pool), whole = pageMaker(undefined, pool);
  return {
    ask: (job, ...rest) => (((job.land.place || (job.land.made && job.level > 0)) && !cragSite(job.land.made)) ? whole : patch as PageMaker<Page | Patch>).ask(job, ...rest),
    stop() { patch.stop(); whole.stop(); },
  };
}
export function pageMaker(): PageMaker;
export function pageMaker(side: number, jobs?: Jobs): PageMaker<Patch>;
export function pageMaker(side?: undefined, jobs?: Jobs): PageMaker;
export function pageMaker<P extends Page | Patch = Page>(side?: number, pool?: Jobs): PageMaker<P> {
  const open = new Set<AbortController>();
  return {
    ask(job, done, failed, reason = 'screen', errorPx) {
      const jobs = pool ?? work();
      tellMap(jobs, mapNote(job.land, job.radiusM));
      const controller = new AbortController(), { signal } = controller;
      open.add(controller);
      groundPage(jobs, side ? { ...job, side } : job, reason, signal, errorPx).then(({ page, ms }) => {
        open.delete(controller);
        if (!signal.aborted) done(page as P, ms);
      }, e => {
        open.delete(controller);
        if (!signal.aborted) failed(String(e));
      });
      return () => controller.abort();
    },
    stop: () => { for (const controller of open) controller.abort(); },
  };
}
