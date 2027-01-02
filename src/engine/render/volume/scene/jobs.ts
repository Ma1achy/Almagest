import { ledger } from '../../../../core/memory/ledger';
import { failed, succeeded } from '../../../../core/result';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import type { GalaxySpectrum } from '../../../../makers/cosmos/galaxy/physics/spectrum/galaxy';
import { catalogueGalaxyLaws, lawsOfRecord } from '../../../../makers/cosmos/galaxy/laws/catalogue';
import type { GalaxyLaws } from '../../../../makers/cosmos/galaxy/laws/face';
import { brightSteps, censusAtSteps, letCensusGo, regionShareSteps, type Bright, type Regions } from '../../../../makers/cosmos/galaxy/laws/nebulae';
import { packedShare, type PackedShare } from '../../../../makers/cosmos/galaxy/laws/region-shares';
import { childrenOf } from '../../../../makers/cosmos/galaxy/physics/nebular/children';
import { families, type Family } from '../../../../makers/cosmos/galaxy/physics/nebular/families';
import { reading } from '../../../../makers/cosmos/galaxy/physics/reading';
import { birthReadings, gasAtBirth } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/birth-gas';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { volumeAt } from '../../../../makers/cosmos/galaxy/physics/gas/volume';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { channelsOf } from '../../picture/bands';
import { nebulaWattsSteps } from '../nebulae/points';
import { gasAround } from '../nebulae/around';
import type { FrontShape, GasGrid, Mapped } from '../nebulae/contract';
import { makeFilledGas } from '../nebulae/filled/gas';
import { makeFront, makeStir, nebulaObjects, stirRead } from '../nebulae/make';
import { nebulaLocation } from '../../../../makers/cosmos/galaxy/physics/nebular/location';
import type { NebulaNear, NebulaPlace } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, UniverseAsked } from '../../../../universe/address/faces';
import { read, type Moment } from '../../../../universe/time/clock';
import { prepareMatterSteps, type GalaxyMatter, type PreparedMatter } from '../galaxies/matter';
import type { JobSource } from '../../../run/jobs/queue';
import { THROUGH_MS } from '../../../run/jobs/crew';
import type { GalaxyRecord } from '../../../../universe/interface';
import type { Share } from '../../../../makers/cosmos/galaxy/physics/nebular/census';

// source: an arrival at the Moon on the chip (2 January 2027), the matter of nine galaxies held the hands for 4 s in slices of a tenth of a second while the land of the world waited
const SLICE_MS = THROUGH_MS;
export const INTERSTELLAR_JOB_ID = 'light-picture';

export interface GalaxyRegionsAsk extends UniverseAsked {
  readonly address: string;
  readonly ticks: string;
  readonly revision: number;
}

export interface NebulaLocationAsk extends GalaxyRegionsAsk { readonly nebulaAddress: string }
export interface NebulaLocationResult { readonly result: Answer<NebulaPlace> }
export interface NebulaeAsk extends GalaxyRegionsAsk { readonly leastShare: number }

export interface GalaxyMatterAsk extends GalaxyRegionsAsk {
  readonly side: number;
  readonly older?: readonly (readonly Float32Array[])[];
}

export interface OlderStarsAsk extends GalaxyRegionsAsk { readonly side: number; readonly from: number; readonly to: number }
export interface OlderStarsResult { readonly result: Answer<readonly Float32Array[]> }

export interface GalaxyMatterResult {
  readonly result: Answer<readonly GalaxyMatter[]>;
}

export interface GalaxyRegionsResult {
  readonly result: Answer<readonly NebulaNear[]>;
}

export interface RegionShareAsk extends GalaxyRegionsAsk { readonly share: Share; readonly record?: GalaxyRecord }
export interface RegionShareResult { readonly result: Answer<readonly (PackedShare | null)[]> }

export interface NebulaFrontAsk extends GalaxyRegionsAsk { readonly nebula: NebulaNear; readonly side: number }
export interface NebulaFrontResult { readonly result: Answer<Mapped<FrontShape>> }
export interface ShellGasAsk extends GalaxyRegionsAsk { readonly atPc: Vec3; readonly radiusPc: number }
export interface ShellGasResult { readonly result: Answer<GasGrid> }

export interface NebulaLightAsk extends GalaxyRegionsAsk { readonly from: number; readonly nebulae: readonly NebulaNear[]; readonly bands: Bands; readonly bandsKey: string }
export interface NebulaLightResult { readonly result: Answer<Float32Array> }

export interface GalaxySpectrumAsk { readonly address: string; readonly params: ProceduralGalaxyParams }
export interface GalaxySpectrumResult { readonly spectrum: GalaxySpectrum }

interface Opened {
  readonly laws: GalaxyLaws;
  readonly moment: Moment;
  matter?: PreparedMatter;
}
// source: MEASURED, two galaxies of seed 1 in Node (1 January 2027), the heap after a collection: up to 1.1 MB for the laws and 2.0 to 5.1 MB for what their matter is made from
const OPENED_BYTES = 5e6;
const openedLaws = ledger.map<string, Promise<Answer<Opened>>>('opened galaxies', () => OPENED_BYTES);

function galaxyCacheKey({ seed, how, address, ticks, revision }: GalaxyRegionsAsk): string {
  return JSON.stringify([seed, how, address, ticks, revision]);
}

const galaxyWorker = ({ address }: GalaxyRegionsAsk) => 'galaxy laws ' + address;

function lawsFor(req: GalaxyRegionsAsk, record?: GalaxyRecord): Promise<Answer<Opened>> {
  const key = galaxyCacheKey(req);
  const had = openedLaws.get(key);
  if (had) return had;
  const pending = openLaws(req, record).then(answer => {
    if (!answer.ok && openedLaws.get(key) === pending) openedLaws.delete(key);
    return answer;
  });
  return openedLaws.set(key, pending);
}

async function openLaws({ seed, how, address, ticks }: GalaxyRegionsAsk, record?: GalaxyRecord): Promise<Answer<Opened>> {
  const moment = read(ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'interstellar clock', says: moment.error.message });
  if (record) return succeeded({ laws: lawsOfRecord(seed, record, moment.value), moment: moment.value });
  const laws = await catalogueGalaxyLaws({ seed, how }).of({ address, moment: moment.value });
  return laws.ok ? succeeded({ laws: laws.value, moment: moment.value }) : laws;
}

function* nebulaLightSteps({ nebulae, bands }: NebulaLightAsk): Generator<void, NebulaLightResult> {
  const channels = channelsOf(bands);
  return { result: channels.ok ? succeeded(yield* nebulaWattsSteps(nebulae, channels.value)) : channels };
}

function* drawnParts({ laws, moment }: Opened): Generator<void, Answer<readonly (Regions | null)[]>> {
  const all: (Regions | null)[] = [];
  for (const part of families(laws, moment)) {
    const drawn = reading(yield* censusAtSteps(part.laws, part.moment));
    if (!drawn.ok) return drawn;
    all.push(drawn.value);
  }
  return succeeded(all);
}

async function* shareSteps(req: RegionShareAsk): AsyncGenerator<void, RegionShareResult> {
  const opened = await lawsFor(req, req.record);
  if (!opened.ok) return { result: opened };
  const { laws, moment } = opened.value, all: (PackedShare | null)[] = [];
  yield;
  for (const part of families(laws, moment)) {
    const drawn = reading(yield* regionShareSteps(part.laws, part.moment, req.share));
    if (!drawn.ok) return { result: drawn };
    all.push(drawn.value && packedShare(drawn.value));
  }
  return { result: succeeded(all) };
}

async function* censusOf(req: GalaxyRegionsAsk): AsyncGenerator<void, Answer<readonly NebulaNear[]>> {
  const opened = await lawsFor(req);
  if (!opened.ok) return opened;
  const parts = families(opened.value.laws, opened.value.moment), drawn = yield* drawnParts(opened.value);
  if (!drawn.ok) return drawn;
  yield;
  const children = childrenOf(req.address, parts);
  // source: OURS, the regions of the young stars come from shares of their own, so nothing else asks for this census
  for (const part of parts) letCensusGo(part.laws, part.moment);
  return children;
}

async function* locationSteps(req: NebulaLocationAsk): AsyncGenerator<void, NebulaLocationResult> {
  const opened = await lawsFor(req);
  if (!opened.ok) return { result: opened };
  return { result: yield* nebulaLocation(opened.value.laws, opened.value.moment, req.nebulaAddress, req.address) };
}

async function* brightOnes(req: NebulaeAsk): AsyncGenerator<void, Answer<readonly NebulaNear[]>> {
  const opened = await lawsFor(req);
  if (!opened.ok) return opened;
  const parts = families(opened.value.laws, opened.value.moment), bright = new Map<Family, Bright>();
  for (const part of parts) {
    const drawn = reading(yield* brightSteps(part.laws, part.moment, req.leastShare));
    if (!drawn.ok) return drawn;
    bright.set(part, drawn.value);
  }
  yield;
  return childrenOf(req.address, parts, undefined, bright);
}

async function* regionsSteps(req: NebulaeAsk): AsyncGenerator<void, GalaxyRegionsResult> {
  const census = yield* req.leastShare ? brightOnes(req) : censusOf(req);
  return { result: census.ok ? succeeded(census.value) : census };
}

async function* nebulaeSteps(req: GalaxyRegionsAsk): AsyncGenerator<void, GalaxyRegionsResult> {
  const census = yield* censusOf(req);
  yield;
  return { result: census.ok ? succeeded(yield* nebulaObjects(census.value)) : census };
}

async function whole<T>(work: AsyncGenerator<void, T>): Promise<T> { for (;;) { const step = await work.next(); if (step.done) return step.value; } }

async function runFront(req: NebulaFrontAsk): Promise<NebulaFrontResult> {
  const opened = await lawsFor(req);
  if (!opened.ok) return { result: opened };
  const { nebula, side } = req, gas = nebula.bornKpc && await gasAtBirth(opened.value.laws, nebula, nebula.bornKpc, birthReadings(side));
  return { result: gas ? succeeded(makeFront(gas, side, stirRead)) : failed({ kind: 'nothing-there', address: nebula.address, what: 'gas round this cluster' }) };
}

async function runShellGas(req: ShellGasAsk): Promise<ShellGasResult> {
  const opened = await lawsFor(req);
  if (!opened.ok) return { result: opened };
  const { laws, moment } = opened.value;
  return { result: await gasAround({ gas: (atPc, cellPc) => volumeAt(laws, moment, atPc, cellPc) }, req.atPc, req.radiusPc) };
}

export const regionsKey = (req: NebulaeAsk): string =>
  `${galaxyCacheKey(req)}|regions|${req.leastShare}`;

async function* matterSteps(req: GalaxyMatterAsk): AsyncGenerator<void, GalaxyMatterResult> {
  const opened = await lawsFor(req);
  if (!opened.ok) return { result: opened };
  yield;
  const matter = yield* matterOf(opened.value);
  yield;
  return { result: succeeded(yield* matter.at(req.side, req.older)) };
}

function* matterOf(opened: Opened): Generator<void, PreparedMatter> {
  return opened.matter ??= yield* prepareMatterSteps(opened.laws.structure, opened.laws.record.causes.haloMassMsun);
}

async function* olderStarsSteps(req: OlderStarsAsk): AsyncGenerator<void, OlderStarsResult> {
  const opened = await lawsFor(req);
  if (!opened.ok) return { result: opened };
  yield;
  const matter = yield* matterOf(opened.value);
  yield;
  return { result: succeeded(yield* matter.older(req.side, req.from, req.to)) };
}

export const matterKey = (req: GalaxyMatterAsk): string =>
  `${galaxyCacheKey(req)}|matter|${req.side}`;

// source: tests/unit/session/workers/first-light.test.ts, a galaxy is lit by this coarse matter before its star population is made
export const FIRST_SIDE = 64;

export const interstellarJobs = {
  id: INTERSTELLAR_JOB_ID,
  jobs: {
    matter: {
      // source: measured in one worker for a galaxy of seed 1: 13 s of processor for the census, 7 for its lines, 5 and 17 for the matter, 1 and 3 for each front; so matter has a worker of its own and fronts take any
      alone: ({ address }: GalaxyMatterAsk) => 'galaxy matter ' + address,
      // source: tests/unit/engine/render/galaxies, 512 a side with its shadows on a loaded M3
      estimateMs: 8000,
      keep: 'galaxy-matter-9',
      isFirst: ({ side }: GalaxyMatterAsk) => side === FIRST_SIDE,
      hungMs: 20000,
      key: matterKey,
      move: ({ older }: GalaxyMatterAsk) => older?.flat().map(({ buffer }) => buffer as ArrayBuffer) ?? [],
      sliceMs: () => SLICE_MS,
      run: (req: GalaxyMatterAsk) => whole(matterSteps(req)),
      steps: matterSteps,
    },
    'older-stars': {
      // source: 10/273/448/247/0 of seed 1 in Node, 512 of the 2048 rows of its finest map and the opening of the galaxy on another hand
      estimateMs: 4500,
      hungMs: 120000,
      into: 'matter',
      key: (req: OlderStarsAsk): string => `${galaxyCacheKey(req)}|older-stars|${req.side}|${req.from}`,
      sliceMs: () => SLICE_MS,
      run: (req: OlderStarsAsk) => whole(olderStarsSteps(req)),
      steps: olderStarsSteps,
    },
    'nebula-location': {
      // source: processor probes of generated nebulae at seeds 1 and 12, under 110 ms for sampled young fronts, planetary shells, clouds and Wolf–Rayet bubbles, with larger costs for legacy superbubble IDs
      estimateMs: 1000,
      keep: 'nebula-location-1',
      first: true,
      sliceMs: () => SLICE_MS,
      run: (req: NebulaLocationAsk) => whole(locationSteps(req)),
      steps: locationSteps,
    },
    regions: {
      alone: galaxyWorker,
      // source: census of the galaxies of seed 1 at 10/273/448/247/0 and 10/232/90/104/0 in Node, 12 and 18 s of processor
      estimateMs: 12000,
      hungMs: 20000,
      sliceMs: () => SLICE_MS,
      keep: 'interstellar-regions-6',
      key: regionsKey,
      piece: (req: NebulaeAsk) => ({
        level: 0,
        span: `${req.address}@${req.ticks}`,
        inputs: [req.address, req.ticks, String(req.leastShare)],
      }),
      run: (req: NebulaeAsk) => whole(regionsSteps(req)),
      steps: regionsSteps,
    },
    'region-share': {
      // source: 10/273/448/247/0 of seed 1 in Node, 5.2 s of processor for all shares together
      estimateMs: 1500,
      opens: 3500,
      hungMs: 20000,
      sliceMs: () => SLICE_MS,
      keep: 'interstellar-region-share-2',
      key: ({ share, ...req }: RegionShareAsk): string => `${galaxyCacheKey(req)}|region-share|${share.part}/${share.of}`,
      run: (req: RegionShareAsk) => whole(shareSteps(req)),
      steps: shareSteps,
    },
    nebulae: {
      alone: galaxyWorker,
      // source: 0.7 ms for the lines of each of 10 280 regions of seed 1, and its shells
      estimateMs: 9000,
      hungMs: 20000,
      keep: 'interstellar-nebulae-5',
      key: (req: GalaxyRegionsAsk): string => `${req.seed}|${req.revision}|nebulae|${req.address}@${req.ticks}`,
      run: (req: GalaxyRegionsAsk) => whole(nebulaeSteps(req)),
      steps: nebulaeSteps,
      sliceMs: () => SLICE_MS,
    },
    spectrum: {
      // source: 180 ms for a galaxy of seed 1 on a loaded M3; MEASURED on three cold jumps to the meadow on the twin (1 January 2027, load 55 to 110), .75 to 1.07 s
      estimateMs: 800,
      keep: 'galaxy-spectrum-2',
      key: ({ params }: GalaxySpectrumAsk): string => JSON.stringify(params),
      run: async ({ params }: GalaxySpectrumAsk): Promise<GalaxySpectrumResult> =>
        ({ spectrum: (await import('../../../../makers/shared/light/adapters/sky/galactic-light')).makeSeenSpectrum(params) }),
    },
    'nebula-light': {
      // source: measured for the 33 900 nebulae of seed 1
      estimateMs: 5000,
      hungMs: 20000,
      keep: 'interstellar-nebula-light-2',
      key: (req: NebulaLightAsk): string => `${req.seed}|${req.revision}|nebula-light|${req.address}@${req.ticks}|${req.from}|${req.nebulae.length}|${req.bandsKey}`,
      sliceMs: () => SLICE_MS,
      run: (req: NebulaLightAsk) => atOnce(nebulaLightSteps(req)),
      steps: nebulaLightSteps,
    },
    front: {
      estimateMs: 9000,
      hungMs: 120000,
      keep: 'interstellar-front-4',
      key: (req: NebulaFrontAsk): string => `${galaxyCacheKey(req)}|front|${req.nebula.address}|${req.side}`,
      run: runFront,
    },
    'shell-gas': {
      alone: galaxyWorker,
      estimateMs: 400,
      keep: 'interstellar-shell-gas-2',
      run: runShellGas,
    },
    filled: { estimateMs: 60, keep: 'interstellar-filled-4', run: makeFilledGas },
    stir: { estimateMs: 700, keep: 'interstellar-stir-1', key: () => 'stir', run: makeStir },
  },
} satisfies JobSource;
