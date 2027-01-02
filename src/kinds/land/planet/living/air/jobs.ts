import { direction, faceOf, levelForCellM, texelM } from '../../../../../core/math/geometry/cube';
import { len, type Vector3 } from '../../../../../core/math/vec';
import { failed, succeeded } from '../../../../../core/result';
import { airExtentKm } from '../../../../../engine/render/volume/air/record';
import { dropPhaseSteps } from '../../../../../engine/render/light/sky/drops';
import { atPlace, worldOf } from '../../../../../engine/run/fields/addressed';
import { Until } from '../../../../../engine/run/jobs/queue';
import { atTheEnd } from '../../../../../core/workers/steps';
import type { AirColumn, AirKept, AirOptics, PhaseAsk, SolveAsk } from '../../../../../universe/systems/air/gives';
import type { Answer, Spot, Take, UniverseAsked } from '../../../../../universe/address/faces';
import { read } from '../../../../../universe/time/clock';
import type { Plan } from '../../../../../engine/run/jobs/queue';
import { solveKey } from './steps';
import { keepAirSteps } from './transport';

export interface AirRequest extends UniverseAsked {
  readonly address: string;
  readonly ticks: string;
  readonly revision: number;
  readonly changes?: string;
  readonly spot: Spot;
  readonly whole?: boolean;
  readonly first?: true;
}

export interface SolvedAir {
  readonly data: Float32Array;
  readonly radiusM: number;
  readonly outerKm: number;
}

export function airSpot(eyeM: Vector3, radiusM: number, focalPx: number): Spot {
  const heightM = Math.max(0, len(eyeM) - radiusM);
  // source: planet-air volume's 250 m near-ground weather cells, coarsened to the pixel footprint.
  const level = levelForCellM(radiusM, Math.max(250, heightM / focalPx));
  const cellM = texelM(radiusM, level);
  const { face, u, v } = faceOf(eyeM);
  const snap = (x: number) => Math.round(x * radiusM / cellM) * cellM / radiusM;
  return { direction: direction(face, snap(u), snap(v)), cellM };
}

// source: OURS, a limb thinner than a pixel: the air that is seen over the Earth's edge is some 25 km, .4 per cent of its radius; the steps of its size hold, so that an eye going to and fro near this size changes the air once and not each time
const WHOLE_PX = 256;
export const isWhole = (stepPx: number) => stepPx < WHOLE_PX;
export const wholeSpot = (radiusM: number): Spot => ({ direction: [1, 0, 0], cellM: radiusM });

// source: OURS, a hand that solves an air is free for the ground after so long
const SLICE_MS = 20;
async function* columnOf(request: AirRequest, take: Take): AsyncGenerator<void | Until, Answer<AirColumn>> {
  const moment = read(request.ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'air clock', says: moment.error.message });
  const opening = atPlace(take, request.whole ? 'mean-air' : 'air', { address: request.address, moment: moment.value });
  yield new Until(opening);
  const field = await opening;
  if (!field.ok) return field;
  return field.value.at(request.spot);
}

export async function* opticsSteps(request: AirRequest, take: Take): AsyncGenerator<void | Until, Answer<AirOptics | undefined>> {
  const column = yield* columnOf(request, take);
  if (!column.ok) return column;
  return column.value.topM > 0 && column.value.optics ? yield* column.value.optics() : succeeded(undefined);
}

export async function* airSteps(request: AirRequest, take: Take, kept?: AirKept): AsyncGenerator<void | Until, Answer<SolvedAir | undefined>> {
  const column = yield* columnOf(request, take);
  if (!column.ok) return column;
  if (column.value.topM === 0) return succeeded(undefined);
  const view = yield* column.value.opening(kept, request.first);
  if (!view.ok) return view;
  if (!view.value.pack) return failed({ kind: 'part-not-in-yet', what: 'Solved air tables at ' + request.address });
  yield;
  const packed = view.value.pack();
  if (!packed.ok) return packed;
  return succeeded({ data: packed.value, radiusM: column.value.radiusM, outerKm: airExtentKm(packed.value) });
}

export const makeAir = (request: AirRequest, take: Take, kept?: AirKept) => atTheEnd(airSteps(request, take, kept));

function* phaseSteps({ sizes, radiusRad }: PhaseAsk): Generator<void, Answer<Float32Array>> {
  return succeeded(yield* dropPhaseSteps(sizes, radiusRad));
}

export interface DressAsk extends AirRequest { readonly kept?: AirKept }

// source: OURS, the hand that has read the weather of a world for its optics dresses its air too
const sameHand = ({ address }: AirRequest) => 'air of ' + address;
const spotKey = ({ seed, how, address, ticks, revision, spot, whole, changes }: AirRequest) => JSON.stringify([seed, how, address, ticks, revision, spot, !!whole, changes]);
// source: OURS, weather.wasm in Node on an M3: 6.4 s to solve an air, 4 s for the light of rain, 0.7 s to dress it with its clouds
export const airJobs = { id: 'planet-air', jobs: {
  optics: { estimateMs: 1500, opens: 15000, sliceMs: () => SLICE_MS, alone: sameHand, keep: 'air-optics-10', key: spotKey, world: worldOf },
  first: { estimateMs: 2000, opens: 15000, sliceMs: () => SLICE_MS, alone: sameHand, keep: 'air-first-11', world: worldOf },
  keep: { estimateMs: 6400, opens: 1500, sliceMs: () => SLICE_MS, keep: 'air-keep-1', remember: true, key: solveKey },
  phase: { estimateMs: 4000, sliceMs: () => SLICE_MS, keep: 'air-phase-1', remember: true },
  solve: { estimateMs: 1500, opens: 0, sliceMs: () => SLICE_MS, alone: sameHand, keep: 'air-dress-11', key: spotKey, world: worldOf },
} } satisfies Plan;

export function openAirJobs(takeFor: (universe: UniverseAsked) => Take) {
  const own = ({ seed, how }: AirRequest) => takeFor({ seed, how });
  return { id: airJobs.id, jobs: {
    optics: { ...airJobs.jobs.optics, run: (request: AirRequest) => atTheEnd(opticsSteps(request, own(request))), steps: (request: AirRequest) => opticsSteps(request, own(request)) },
    first: { ...airJobs.jobs.first, run: (ask: AirRequest) => makeAir(ask, own(ask)), steps: (ask: AirRequest) => airSteps(ask, own(ask)) },
    keep: { ...airJobs.jobs.keep, run: (ask: SolveAsk) => atTheEnd(keepAirSteps(ask)), steps: keepAirSteps },
    phase: { ...airJobs.jobs.phase, run: (ask: PhaseAsk) => atTheEnd(phaseSteps(ask)), steps: phaseSteps },
    solve: { ...airJobs.jobs.solve, run: (ask: DressAsk) => makeAir(ask, own(ask), ask.kept), steps: (ask: DressAsk) => airSteps(ask, own(ask), ask.kept) },
  } };
}
