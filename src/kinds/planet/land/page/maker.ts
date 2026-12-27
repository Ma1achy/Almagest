import type { Jobs, Reason } from '../../../../engine/jobs';
import { work } from '../../../../engine/jobs/index';
import { mapNote } from '../../living/ground/relief';
import { groundPage, tellMap } from '../../requests';
import type { Page } from './index';
import type { Patch } from '../ground/patch';
import type { PageJob } from './work';

/** Makes a page away from the frame and says so when it is done. `errorPx`: how much the picture lacks without it now. May give what takes the question back: a page that nobody has begun is then not made. */
export interface PageMaker<P = Page> { ask(job: PageJob, done: (page: P, ms: number) => void, failed: (why: string) => void, reason?: Reason, errorPx?: () => number): (() => void) | void; stop(): void }
/** Patches where nothing was put on the ground by hand; else whole pages, which alone have it. */
export function drawnMaker(side: number): PageMaker<Page | Patch> {
  const patch = pageMaker(side), whole = pageMaker();
  return {
    ask: (job, ...rest) => (job.land.place || job.land.made ? whole : patch as PageMaker<Page | Patch>).ask(job, ...rest),
    stop() { patch.stop(); whole.stop(); },
  };
}
/** `side`: patches of so many squares a side, with what the ground holds there, in place of whole pages. */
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
