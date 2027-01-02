import { WEATHER_LAW } from '../../../../makers/land/weather/law';
import { succeeded } from '../../../../core/result';
import { atTheEnd } from '../../../../core/workers/steps';
import type { Clouds, SkyAirStrip, SkyAssembly, SkySeen } from '../../../../engine/render/volume/clouds/gives';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import { worldOf } from '../../../../engine/run/fields/addressed';
import type { Answer, UniverseAsked } from '../../../../universe/address/faces';
import { arraysOf } from '../../../../engine/run/memory/buffers';
import { skyPieces, type Air } from './pieces';
import { readyLayer } from './layer';
import type { SkyInputs } from './inputs';
import { SKETCH_WIDE } from './globe';

interface SkyAsked extends UniverseAsked {
  readonly address: string;
  readonly ticks: string;
  readonly revision: number;
}
// source: names/change/updates.ts stateAt, a visit counts its edits from nothing, so what is kept on disk bears their name
export interface EditedSky extends SkyAsked { readonly changes: string }
export interface SkyRequest extends EditedSky { readonly seen: SkySeen; readonly air?: readonly SkyAirStrip[]; readonly assembly?: SkyAssembly; readonly share?: number }
export interface AirRequest extends EditedSky { readonly strip: number }

export type ReadyRequest = SkyAsked;
export type MadeInputs = { readonly hand?: false; readonly result: Answer<SkyInputs | undefined> } | ({ readonly hand: true } & MadeSky);
export interface MadeSky { readonly result: Answer<VolumeBoundRecord | undefined> }
export interface MadeAir { readonly result: Answer<Air | undefined> }

const SLICE_MS = 8;
// source: measured in node on a shared 2.1 GHz server, 7 s for the first sky and some 90 s for the whole one
// source: OURS, the block of noise of all clouds is made ahead in one hand, so every sky is laid in that one
export const LAYER = { job: 'sky-layer', estimateMs: 320, sector: 0.99, alone: 'cloud noise' } as const;
const sector = () => LAYER.sector;
const firstSketch = ({ seen, air }: SkyRequest) => seen.sharp === 0 && !air;
const skyPlan = { world: worldOf, estimateMs: 15000, keep: 'laid-sky-5 ' + WEATHER_LAW, hungMs: 600000, sliceMs: () => SLICE_MS, sector,
  // source: Earth on the chip (2 January 2027), 1.4 s opening, 7.5 s for the full air of which the sketch samples a fourth in one hand, and .2 s laying
  isFirst: firstSketch, openingMs: (request: SkyRequest) => firstSketch(request) ? 2400 : undefined,
  move: ({ assembly }: SkyRequest) => arraysOf(assembly),
  key: (request: SkyRequest) => {
    const { air: omitted, assembly: rows, ...asked } = request;
    return JSON.stringify(firstSketch(request) ? { ...asked, airWide: SKETCH_WIDE } : asked);
  } };
// source: seed 1 A2 in Node on an M3, 768 of the 4608 places of a globe, .27 ms each, in a hand that was told of its world
const airPlan = { world: worldOf, estimateMs: 250, keep: 'sky-air-2 ' + WEATHER_LAW, sliceMs: () => SLICE_MS };
const layerPlan = { estimateMs: LAYER.estimateMs, sector, alone: () => LAYER.alone, readies: true as const };
// source: the same, .25 to .6 s to open the weather and the light of a world
const readyPlan = { world: worldOf, estimateMs: 400, readies: true as const, sliceMs: () => SLICE_MS, sector, remember: true, key: ({ seed, how, address }: ReadyRequest) => JSON.stringify([seed, how, address]) };
const inputsPlan = { world: worldOf, estimateMs: skyPlan.estimateMs, sector, sliceMs: skyPlan.sliceMs, isFirst: firstSketch, key: skyPlan.key };
export const skyJobs = { id: 'cloud-volumes', jobs: { ...skyPieces, 'sky-inputs': inputsPlan, sky: skyPlan, 'sky-air': airPlan, 'sky-ready': readyPlan, 'sky-layer': layerPlan } };

type CloudsFor = (request: SkyAsked) => Promise<Answer<Clouds>>;
export function openSkyJobs(cloudsFor: CloudsFor) {
  async function* sky(request: SkyRequest): AsyncGenerator<void, MadeSky> {
    const clouds = await cloudsFor(request);
    if (!clouds.ok) return { result: clouds };
    return { result: clouds.value.sky ? yield* clouds.value.sky(request.seen, request.air, request.assembly) : succeeded(undefined) };
  }
  async function* inputs(request: SkyRequest): AsyncGenerator<void, MadeInputs> {
    const clouds = await cloudsFor(request);
    if (!clouds.ok) return { result: clouds };
    if (!clouds.value.skyInputs && clouds.value.sky) return { hand: true, result: yield* clouds.value.sky(request.seen, request.air) };
    return { result: clouds.value.skyInputs ? yield* clouds.value.skyInputs(request.seen, request.air) : succeeded(undefined) };
  }
  async function* air(request: AirRequest): AsyncGenerator<void, MadeAir> {
    const clouds = await cloudsFor(request);
    if (!clouds.ok) return { result: clouds };
    return { result: clouds.value.skyAir ? yield* clouds.value.skyAir(request.strip) : succeeded(undefined) };
  }
  async function* ready(request: ReadyRequest): AsyncGenerator<void, Answer<void>> {
    const clouds = await cloudsFor(request);
    if (!clouds.ok) return clouds;
    return clouds.value.skyReady ? yield* clouds.value.skyReady() : succeeded(undefined);
  }
  return { ...skyPieces, 'sky-layer': { ...layerPlan, run: async () => ({ isReady: await readyLayer() }) },
    'sky-ready': { ...readyPlan, steps: ready, run: (request: ReadyRequest) => atTheEnd(ready(request)) },
    'sky-inputs': { ...inputsPlan, steps: inputs, run: (request: SkyRequest) => atTheEnd(inputs(request)) },
    sky: { ...skyPlan, steps: sky, run: (request: SkyRequest) => atTheEnd(sky(request)) },
    'sky-air': { ...airPlan, steps: air, run: (request: AirRequest) => atTheEnd(air(request)) } };
}
