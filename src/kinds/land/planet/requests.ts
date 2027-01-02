import { THROUGH_MS } from '../../../engine/run/jobs/crew';
import { climateSector, preparation } from './living/prepare';
import type { PageName } from './land/page/table';
import type { Solved } from '../../../makers/land/terrain/landforms/store';
import { latticePage } from '../../../core/random/lattice.twin';
import { siteOf } from '../../../makers/land/planet-sites/site-place';
import { isFire } from '../../../makers/land/terrain/landforms/fire/place';
import { isWater } from '../../../makers/land/terrain/landforms/water/place';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { SHORT_MS, reasonOf, type Errand } from '../../../engine/run/jobs/priority';
import type { Jobs, Plan, Reason } from '../../../engine/run/jobs/queue';
import { noteFault } from '../../../core/workers/spawn';
import { chipSheetOf, chipSheets } from './land/page/chip';
import { GROUND_MAP } from '../../../engine/run/fields/near';
import { holdPlaceTerrain } from '../../../engine/run/fields/terrain';
import type { PageJob, pageOf } from './land/page/work';
import type { Land } from '../../../makers/land/planet-sites/land/ground/relief';
import { inWorker } from '../../../makers/land/planet-sites/made';
import type { ShoreJob } from './land/page/shore';
import type { ShoreMap } from '../../../makers/land/waters/shore/solve';
import type { Planet } from '../../../makers/land/planet-sites/living/record';
import { keyOf, routesWater, type Charter, type ClimateCharter, type Globe, type GroundClimate } from '../../../makers/land/planet-sites/living/globe';
import type { Crust } from '../../../makers/land/planet-sites/living/crust';
import type { Age, HistoryAsk } from '../../../makers/land/planet-sites/living/crust-fields';
import type { WorldClimate } from '../../../makers/land/climate';
import { held, hold, mapNote, type MapNote } from '../../../makers/land/planet-sites/living/ground/relief';

export interface LifeAsk { readonly planet: Planet; readonly radiusM: number; readonly told?: Charter & Partial<GroundClimate> }
type Surface = { land: Land; radiusM: number };
export interface DryClimateAsk extends Surface { planet: Planet }
export interface SolvedPlace { fields: readonly Solved[] }
export interface FeetAsk extends Surface { names: readonly PageName[]; preview?: Charter; plain?: true }
export const SOLVED_PLACE = 'solved place';
interface MadeGlobe { readonly globe: Globe }
const surfaceKey = ({ land, radiusM }: Surface) => JSON.stringify([land, radiusM]);
// source: region.ts retains eight planes of at least 1024 squared floats per water region, before cover and the pyramid.
function regionOwner({ land }: { land: Land | null }) {
  const site = siteOf(land?.made)?.site;
  // source: fire/place.ts solves a whole place at once, 14 planes of up to 1,536 squared floats; fire-strato-air held 273 MB.
  // source: faults/faults.wasm, 55 to 200 s a place on a loaded Mac.
  return site && (isWater(site) ? 'water region' : isFire(site) ? 'fire place' : site.startsWith('fault-') ? 'fault place' : undefined);
}
// source: water-meander-air, 35.4 s cold in Node to migrate the channel and solve its floodplain; fire-strato-air, 67 s on a loaded Mac.
const openingMs = (data: { land: Land | null }) => regionOwner(data) ? 35400 : undefined;
const sector = ({ face, level, i, j }: PageJob) => latticePage(face, i >> 1, j >> 1, level) / 2 ** 32;
const on = ({ land }: { land: Land }) => land;
const water = () => 'sea core';
const stageKey = ({ preview, chip, ...job }: PageJob) => JSON.stringify([preview ? preview.air ? 'climate' : 'form' : false, job]);
// source: OURS, a hand asks the queue after each slice, and two milliseconds, the budget of the page, sent a charter of .6 s to ask some 300 times
const crustSliceMs = () => THROUGH_MS;
const fixed = (j: LifeAsk) => keyOf(j.planet, j.radiusM);

// source: tools/perf/arrivals.test.ts, land/store.ts for geology, maps/ground.ts and living/clouds.ts
const pageSlices = { inPieces: true, sliceMs: () => THROUGH_MS } as const;
export const planetPlan = { id: 'planet', ground: true, jobs: {
  held: { estimateMs: 0 },
  // source: ESTIMATE, six faces of a designed place on its own grid
  // source: the arrival at the meadow in the twin (31 December 2026), ms of the longest way behind each: the true pages, the air's own light and its dress; ESTIMATE, before them the charter, the climate and the globe by their own times
  form: { first: true, estimateMs: 45, opens: 1000, keep: 'first-form-1', openingMs, alone: regionOwner, remember: true, key: surfaceKey },
  // source: dunes-transverse-air, 50 s in Node on a loaded Mac for 800 steps of wind and sand; slide-earth 26 s.
  solve: { estimateMs: 50000, hungMs: 600000, keep: 'solved-1', key: ({ land }: Surface) => siteOf(land.made)!.site },
  // source: worlds of seeds 1, 16 and 22 in Node on a loaded Mac, 950 to 1400 ms with moving plates
  // source: OURS, the first ground of a world needs its charter and its widest pages and no more; the climate brings colours and plants after it
  charter: { first: true, estimateMs: 1100, opens: 4800, key: fixed, sliceMs: crustSliceMs, keep: 'charter-6', remember: true },
  // source: worlds of seeds 1, 52 and 58 in Node on a loaded Mac, 1400 to 2900 ms of processor time
  [preparation.job]: preparation.plan,
  climate: { sector: climateSector, estimateMs: 1900, opens: 2900, key: fixed, keep: 'climate-3', remember: true },
  // source: a visit to the meadow of a design in the twin, 321 ms for the crust and 219 ms for the climate of a world without a globe
  crust: { estimateMs: 320, key: fixed, sliceMs: crustSliceMs, keep: 'crust-1', remember: true },
  // source: ESTIMATE, MEASURED some half a second in Node for world A2 of seed 1, the whole way of the plates once more with a picture every ten steps
  'plate-history': { estimateMs: 500, key: (ask: HistoryAsk) => JSON.stringify(ask), sliceMs: crustSliceMs, keep: 'plate-history-1', remember: true },
  'dry-climate': { estimateMs: 220, key: ({ planet, ...ground }: DryClimateAsk) => JSON.stringify([surfaceKey(ground), planet]), keep: 'dry-climate-1', remember: true },
  // source: the 6 widest pages and some 20 that lead down to one place, 3 to 5 ms each in Node
  feet: { on, first: true, estimateMs: 90, opens: 1000, keep: 'feet-1', remember: true, key: ({ preview, ...ask }: FeetAsk) => JSON.stringify([preview ? preview.air ? 'climate' : 'form' : false, ask]) },
  preview: { on, first: true, sector, shared: 'preview', estimateMs: 2, remember: true, sliceMs: () => SHORT_MS, key: stageKey },
  // source: seed 1 A1 in Node, .5 to .9 s for each hand's own opening once the star and the map are known, then 2 to 290 ms a page and 60 to 750 ms with its heights and soils.
  district: { ...pageSlices, on, estimateMs: 150, keep: 'district-2', remember: true, sector, world: ({ district }: PageJob) => district },
  page: { ...pageSlices, on, estimateMs: 50, keep: 'page-1', remember: true },
  patch: { on, estimateMs: 2, remember: true, sector, openingMs, alone: regionOwner, isFirst: ({ level }: PageJob) => !level,
    // source: seed 1 A1 twin, 0.9 to 4.1 ms per open planet patch, including every row.
    sliceMs: ({ land, radiusM }: PageJob) => inWorker(land) || land.planet && held(land.planet, radiusM) ? SHORT_MS : 0 },
  // source: Europa ridges in Node on a loaded Mac, 12 ms a page over 2,278 pages of an arrival and 60 ms over 214 near ones. Made in one piece, for a hand that asks after
  // each slice waits for the frame worker; and longer than SHORT_MS, for shorter work has one hand alone while tiles of the far web wait.
  relief: { on, sector, shared: 'preview', estimateMs: 12, openingMs, alone: regionOwner, remember: true, key: stageKey },
  deep: { ...pageSlices, estimateMs: 60000, keep: 'deep-1', openingMs, alone: regionOwner, remember: true, sector },
  // source: the same worlds, 590 to 860 ms once their charter and climate are told
  globe: { estimateMs: 900, opens: 2000, key: fixed, keep: 'globe-8', remember: true },
  // source: seed 1 A3 in Node on a loaded Mac, 1.3 s for the ground of a square of 400 m and its waves.
  shore: { estimateMs: 1300, keep: 'shore-1', alone: water, remember: true },
} } satisfies Plan;

export function tellMap(jobs: Jobs, note: MapNote | null): void {
  if (note) jobs.know(GROUND_MAP, note.map, note);
}

export const charterOf = (jobs: Jobs, planet: Planet, radiusM: number, reason: Errand, signal?: AbortSignal, errorPx?: () => number) =>
  jobs.request<Charter>(planetPlan, 'charter', { planet, radiusM }, reason, signal, errorPx);

export const crustAsked = (jobs: Jobs, planet: Planet, radiusM: number, reason: Errand) =>
  jobs.request<Crust>(planetPlan, 'crust', { planet, radiusM }, reason);
export const historyAsked = (jobs: Jobs, ask: HistoryAsk, reason: Errand) => jobs.request<Age[]>(planetPlan, 'plate-history', ask, reason);
export const dryClimateOf = (jobs: Jobs, ask: DryClimateAsk, reason: Errand) => jobs.request<WorldClimate>(planetPlan, 'dry-climate', ask, reason);

export async function charterWithClimate(jobs: Jobs, planet: Planet, radiusM: number, reason: Errand, signal?: AbortSignal, errorPx?: () => number, known?: Charter, terrainReady?: () => void): Promise<ClimateCharter> {
  const told = known ?? await charterOf(jobs, planet, radiusM, reason, signal, errorPx);
  if (terrainReady && !routesWater(planet) && holdPlaceTerrain(planet, radiusM, { ...told, settled: true })) terrainReady();
  const climate = await jobs.request<GroundClimate>(planetPlan, 'climate', { planet, radiusM, told }, reason, signal, errorPx);
  if (terrainReady && climate.groundMap && holdPlaceTerrain(planet, radiusM, climate.groundMap)) terrainReady();
  return { ...told, ...climate };
}

export async function terrainOf(jobs: Jobs, planet: Planet, radiusM: number, errand: Errand, signal?: AbortSignal, errorPx?: () => number, terrainReady?: (map?: MapNote) => void): Promise<Globe> {
  const reason = reasonOf(errand);
  const job = { planet, radiusM };
  const have = held(planet, radiusM);
  const ready = jobs.peek<MadeGlobe>(planetPlan, 'globe', job);
  const globe = have ?? (ready ?? await jobs.request<MadeGlobe>(planetPlan, 'globe',
    { ...job, told: await charterWithClimate(jobs, planet, radiusM, errand, signal, errorPx, undefined, terrainReady) }, errand, signal, errorPx)).globe;
  if (have !== globe && (reason === 'screen' || reason === 'standing' || reason === 'sheet')) {
    hold(keyOf(planet, radiusM), globe);
    terrainReady?.(mapNote(job, radiusM) ?? undefined);
  }
  return globe;
}

export function groundPage(jobs: Jobs, job: PageJob, reason: Reason, signal?: AbortSignal, errorPx?: () => number) {
  if (job.district) return jobs.request<Answer<ReturnType<typeof pageOf>>>(planetPlan, 'district', job, reason, signal, errorPx);
  const ask = chipSheetOf(job);
  if (ask) return jobs.request<Awaited<ReturnType<typeof chipSheets.run>>>(chipSheets, 'sheet', ask, reason, signal, errorPx).then(async made => {
    if (!made.ok) noteFault('A sheet of ground came from its maker and not from the chip.', made.error.why);
    return succeeded(await jobs.request<ReturnType<typeof pageOf>>(planetPlan, 'relief', made.ok ? { ...job, chip: made.value.texels } : job, reason, signal, errorPx));
  });
  return jobs.request<ReturnType<typeof pageOf>>(planetPlan, job.relief ? 'relief' : job.preview ? 'preview' : job.side ? 'patch' : inWorker(job.land) ? 'deep' : 'page', job, reason, signal, errorPx).then(succeeded);
}

export function askShore(jobs: Jobs, job: ShoreJob): Promise<ShoreMap> {
  tellMap(jobs, mapNote(job.land, job.radiusM));
  return jobs.request(planetPlan, 'shore', job, 'standing');
}
