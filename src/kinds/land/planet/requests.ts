import type { Jobs, Plan, Reason } from '../../../engine/run/jobs/queue';
import { work } from '../../../engine/run/jobs/index';
import { GROUND_MAP } from '../../../engine/run/fields/near';
import type { StandJob } from './stand-job';
import type { Stand } from '../../../makers/land/planet-sites/standing';
import type { PageJob, pageOf } from './land/page/work';
import type { Land } from '../../../makers/land/planet-sites/land/ground/relief';
import { inWorker } from '../../../makers/land/planet-sites/made';
import type { LifeJob } from './living/jobs';
import type { Planet } from '../../../makers/land/planet-sites/living/record';
import type { Globe } from '../../../makers/land/planet-sites/living/globe';
import { held, hold, keyOf, mapNote, type MapNote } from '../../../makers/land/planet-sites/living/ground/relief';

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
    held: { estimateMs: 0 },
  page: { estimateMs: 50, keep: 'page-1', remember: true },
  patch: { estimateMs: 2, remember: true },
  deep: { estimateMs: 60000, keep: 'deep-1', alone: heavy, remember: true },
  globe: { estimateMs: 1000, key: fixed, keep: 'globe-1', remember: true },
  weather: { estimateMs: 80, keep: 'weather-1', key: fixed, remember: true },
  pages: { estimateMs: 250, keep: 'pages-1', remember: true, key: columnKey },
  sea: { estimateMs: 75, keep: 'sea-1', alone: water, remember: true },
  lumps: { estimateMs: 1500, remember: true, keep: 'billows-1' },
  sheet: { estimateMs: 1500, keep: 'sheet-1', alone: water, remember: true },
  light: { estimateMs: 75, alone: water },
  river: { estimateMs: 1000, alone: () => 'deep ground' },
  ground: { estimateMs: 1000, keep: 'ground-1', alone: heavy, remember: true },
  marks: { estimateMs: 1000, keep: 'marks-1', alone: heavy, remember: true },
  stand: { estimateMs: 1000, alone: (j: StandJob) => j.land && inWorker(j.land) ? 'deep ground' : undefined },
} } satisfies Plan;

const maps = new WeakMap<Globe, Climate['weather']>();
export const weatherOf = (g: Globe) => maps.get(g);
export const seaOf = (p: Planet) => ({ gravity: p.gravity, wind: 9, fetchM: 5e5, hours: 48, depthM: 1e9, seed: p.seed });

export function tellMap(jobs: Jobs, note: MapNote | null): void {
  if (note) jobs.know(GROUND_MAP, note.map, note);
}

export async function climateOf(jobs: Jobs, planet: Planet, radiusM: number, reason: Reason, signal?: AbortSignal, errorPx?: () => number): Promise<Climate> {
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
  const made = ready ?? await jobs.request<Climate>(planetPlan, 'globe', job, reason, signal, errorPx);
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

export function groundPage(jobs: Jobs, job: PageJob, reason: Reason, signal?: AbortSignal, errorPx?: () => number) {
  return jobs.request<ReturnType<typeof pageOf>>(planetPlan, heavy(job) ? 'deep' : job.side ? 'patch' : 'page', job, reason, signal, errorPx);
}

export function stands(job: StandJob): Promise<Stand[]> {
  const jobs = work();
  if (job.land) tellMap(jobs, mapNote(job.land, job.radiusM));
  return jobs.request(planetPlan, 'stand', job, 'going');
}
