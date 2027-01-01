import { heard } from '../../../../../core/workers/spawn';
import { sayFault } from '../../../../../universe/address/faces';
import type { FirstAsk, FirstGround } from './first';
import { planetPlan } from '../../requests';
import { siteGridOnly } from '../../../../../makers/land/planet-sites/site-place';
import type { Jobs, Reason } from '../../../../../engine/run/jobs/queue';
import { work } from '../../../../../engine/run/jobs/index';
import type { Charter } from '../../../../../makers/land/planet-sites/living/globe';
import { mapNote } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { SOLVED_PLACE, charterOf, charterWithClimate, groundPage, tellMap, type FeetAsk, type SolvedPlace } from '../../requests';
import type { Page } from './index';
import type { Patch } from '../ground/patch';
import type { PageJob } from './work';
import { openChipSheet } from './chip';

export interface Opening {
  source: string; job: string; state: string; short: boolean; about: string;
  waitedMs: number; askedPx: number; askedBy: Reason[];
}
export interface PageMaker<P = Page> {
  first?(ask: FirstAsk, reason: Reason, px: () => number): Promise<FirstGround>;
  climate?(ask: FirstAsk, told: Charter, reason: Reason, px: () => number): Promise<Charter | undefined>;
  feet?(ask: FeetAsk, reason: Reason, px: () => number): Promise<readonly Patch[]>;
  solve?(ask: FirstAsk, reason: Reason, px: () => number): Promise<void>;
  opening?(): Opening[];
  // source: OURS, whether ground can be made with the forms and soils of its districts, which wait for the crust, the climate and the waters of a world
  readonly districted?: boolean;
  ask(job: PageJob, done: (page: P, ms: number) => void, failed: (why: string) => void, reason?: Reason, errorPx?: () => number): (() => void) | void;
  stop(): void;
}
export const drawnWhole = ({ land, level }: PageJob) => !!land.made && level > 0 && !siteGridOnly(land);
export function drawnMaker(side: number, pool?: Jobs): PageMaker<Page | Patch> {
  const patch = pageMaker(side, pool), whole = pageMaker(undefined, pool);
  return {
    first: patch.first, climate: patch.climate, feet: patch.feet, solve: patch.solve,
    ask: (job, ...rest) => (drawnWhole(job) ? whole : patch as PageMaker<Page | Patch>).ask(job, ...rest),
    stop() { patch.stop(); whole.stop(); },
  };
}
export function pageMaker(): PageMaker;
export function pageMaker(side: number, jobs?: Jobs): PageMaker<Patch>;
export function pageMaker(side?: undefined, jobs?: Jobs): PageMaker;
export function pageMaker<P extends Page | Patch = Page>(side?: number, pool?: Jobs): PageMaker<P> {
  const open = new Set<AbortController>();
  const untilStopped = <T>(make: (signal: AbortSignal) => Promise<T>) => {
    const controller = new AbortController();
    open.add(controller);
    return make(controller.signal).finally(() => { open.delete(controller); });
  };
  return {
    async first(ask, reason, px) {
      const jobs = pool ?? work(), { planet } = ask.land;
      const site = siteGridOnly(ask.land);
      if (site) openChipSheet(ask.land);
      if (site || !planet) return untilStopped(signal => jobs.request<FirstGround>(planetPlan, 'form', ask, reason, signal, px));
      return { map: await untilStopped(signal => charterOf(jobs, planet, ask.radiusM, reason, signal, px)), coarse: false, pages: [] };
    },
    async climate({ land: { planet }, radiusM }, told, reason, px) {
      if (!planet) return undefined;
      // source: OURS, a page is made from the climate alone; the ground that was settled with it stays with the globe's maker, for a map would go along with every page
      const { air } = await untilStopped(signal => charterWithClimate(pool ?? work(), planet, radiusM, reason, signal, px, told));
      return { ...told, air };
    },
    feet: (ask, reason, px) => untilStopped(signal => (pool ?? work()).request<readonly Patch[]>(planetPlan, 'feet', ask, reason, signal, px)),
    async solve(ask, reason, px) {
      const jobs = pool ?? work(), solved = await untilStopped(signal => jobs.request<SolvedPlace>(planetPlan, 'solve', ask, reason, signal, px));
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
