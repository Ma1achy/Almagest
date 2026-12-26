import type { Jobs, Plan, Reason } from '../../engine/jobs';
import { work } from '../../engine/work';
import { GROUND_MAP } from '../../engine/fields/near';
import type { StandJob } from '../../engine/body/arrive-work';
import type { Stand } from '../../engine/body/arrive';
import type { Page } from './land/page';
import type { Patch } from './land/patch';
import type { PageMaker } from './land/store';
import type { PageJob, pageOf } from './land/work';
import type { Land } from './land/relief';
import { inWorker } from './land/made';
import type { LifeJob } from './living/work';
import type { Planet } from './living/record';
import type { Globe } from './living/globe';
import { held, hold, keyOf, mapNote, type MapNote } from './living/relief';

export type LifeAsk = Omit<LifeJob, 'id'>;
type Surface = { land: Land; radiusM: number };
export interface Climate { globe: Globe; weather: Uint8Array<ArrayBuffer> }
const heavy = (j: Surface) => inWorker(j.land) ? 'deep ground' : undefined;
const water = () => 'sea core';
function columnKey({ pages, planet, radiusM }: LifeAsk) {
  const { at, cells, finest, side, way } = pages!;
  return JSON.stringify([planet, radiusM, finest, side, way, cells.map(({ page, step }) => [page, step, at[page]])]);
}
const fixed = (j: LifeAsk) => keyOf(j.planet, j.radiusM);

// source: tools/perf/arrivals.test.ts, land/store.ts for geology, maps/ground.ts and living/clouds.ts
export const planetPlan = { id: 'planet', jobs: {
  page: { estimateMs: 50, remember: true },
  deep: { estimateMs: 60000, alone: heavy, remember: true },
  globe: { estimateMs: 1000, key: fixed, keep: 'globe-1', remember: true },
  weather: { estimateMs: 80, key: fixed, remember: true },
  pages: { estimateMs: 250, remember: true, key: columnKey },
  sea: { estimateMs: 75, alone: water, remember: true },
  lumps: { estimateMs: 1500, remember: true, keep: 'billows-1' },
  sheet: { estimateMs: 1500, alone: water, remember: true },
  light: { estimateMs: 75, alone: water },
  river: { estimateMs: 1000, alone: () => 'deep ground' },
  ground: { estimateMs: 1000, alone: heavy, remember: true },
  marks: { estimateMs: 1000, alone: heavy, remember: true },
  stand: { estimateMs: 1000, alone: (j: StandJob) => j.land && inWorker(j.land) ? 'deep ground' : undefined },
} } satisfies Plan;

const maps = new WeakMap<Globe, Climate['weather']>();
export const weatherOf = (g: Globe) => maps.get(g);
export const seaOf = (p: Planet) => ({ gravity: p.gravity, wind: 9, fetchM: 5e5, hours: 48, depthM: 1e9, seed: p.seed });

export function tellMap(jobs: Jobs, note: MapNote | null): void {
  if (note) jobs.know(GROUND_MAP, note.map, note);
}

export async function climateOf(jobs: Jobs, planet: Planet, radiusM: number, reason: Reason, signal?: AbortSignal): Promise<Climate> {
  const job = { planet, radiusM }, k = keyOf(planet, radiusM);
  const ready = jobs.peek<Climate>(planetPlan, 'globe', job);
  const have = held(planet, radiusM);
  if (!ready && have) {
    let weather = maps.get(have);
    if (!weather) {
      tellMap(jobs, mapNote(job, radiusM));
      weather = (await jobs.request<Pick<Climate, 'weather'>>(planetPlan, 'weather', job, reason, signal)).weather;
      maps.set(have, weather);
    }
    return { globe: have, weather };
  }
  const made = ready ?? await jobs.request<Climate>(planetPlan, 'globe', job, reason, signal);
  maps.set(made.globe, made.weather);
  if (reason === 'screen' || reason === 'standing' || reason === 'sheet') hold(k, made.globe);
  return made;
}

export function askLife<T>(jobs: Jobs, job: LifeAsk, reason: Reason, signal?: AbortSignal): Promise<T> {
  const { pages, planet, radiusM } = job;
  if (pages) {
    tellMap(jobs, mapNote(job, radiusM));
    const all = pages.cells.map(cell => jobs.request<{ pages: unknown[] }>(planetPlan, 'pages',
      { planet, radiusM, pages: { ...pages, cells: [cell] } }, reason, signal));
    return Promise.all(all).then(made => ({ pages: made.map(x => x.pages[0]) }) as T);
  }
  for (const name of ['lumps', 'sea', 'sheet', 'light', 'river'] as const) {
    if (job[name]) return jobs.request(planetPlan, name, job[name], reason, signal) as Promise<T>;
  }
  return climateOf(jobs, planet, radiusM, reason, signal) as Promise<T>;
}

export function groundPage(jobs: Jobs, job: PageJob, reason: Reason, signal?: AbortSignal) {
  return jobs.request<ReturnType<typeof pageOf>>(planetPlan, heavy(job) ? 'deep' : 'page', job, reason, signal);
}

export function pageMaker(): PageMaker;
export function pageMaker(side: number, jobs?: Jobs): PageMaker<Patch>;
export function pageMaker<P extends Page | Patch = Page>(side?: number, pool?: Jobs): PageMaker<P> {
  const controller = new AbortController();
  return {
    ask(job, done, failed, reason = 'screen') {
      const jobs = pool ?? work();
      tellMap(jobs, mapNote(job.land, job.radiusM));
      groundPage(jobs, side ? { ...job, side } : job, reason, controller.signal).then(({ page, ms }) => {
        if (!controller.signal.aborted) done(page as P, ms);
      }, e => {
        if (!controller.signal.aborted) failed(String(e));
      });
    },
    stop: () => controller.abort(),
  };
}

export function stands(job: StandJob): Promise<Stand[]> {
  const jobs = work();
  if (job.land) tellMap(jobs, mapNote(job.land, job.radiusM));
  return jobs.request(planetPlan, 'stand', job, 'going');
}
