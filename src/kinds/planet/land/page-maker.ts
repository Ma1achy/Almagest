import type { Jobs, Reason } from '../../../engine/jobs';
import { work } from '../../../engine/work';
import { mapNote } from '../living/relief';
import { groundPage, tellMap } from '../requests';
import type { Page } from './page';
import type { Patch } from './patch';
import type { PageJob } from './work';

/** Makes a page away from the frame and says so when it is done. `errorPx`: how much the picture lacks without it. */
export interface PageMaker<P = Page> { ask(job: PageJob, done: (page: P, ms: number) => void, failed: (why: string) => void, reason?: Reason, errorPx?: number): void; stop(): void }
/** `side`: patches of so many squares a side, with what the ground holds there, in place of whole pages. */
export function pageMaker(): PageMaker;
export function pageMaker(side: number, jobs?: Jobs): PageMaker<Patch>;
export function pageMaker(side?: undefined, jobs?: Jobs): PageMaker;
export function pageMaker<P extends Page | Patch = Page>(side?: number, pool?: Jobs): PageMaker<P> {
  const controller = new AbortController();
  return {
    ask(job, done, failed, reason = 'screen', errorPx) {
      const jobs = pool ?? work();
      tellMap(jobs, mapNote(job.land, job.radiusM));
      groundPage(jobs, side ? { ...job, side } : job, reason, controller.signal, errorPx).then(({ page, ms }) => {
        if (!controller.signal.aborted) done(page as P, ms);
      }, e => {
        if (!controller.signal.aborted) failed(String(e));
      });
    },
    stop: () => controller.abort(),
  };
}
