import { BoundedMap } from '../../../../core/memory/cache';
import { failed, succeeded } from '../../../../core/result';
import { makeSeenSpectrum } from '../../../../makers/shared/light/adapters/sky/galactic-light';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import type { GalaxySpectrum } from '../../../../makers/cosmos/galaxy/physics/spectrum/galaxy';
import { catalogueGalaxyLaws } from '../../../../makers/cosmos/galaxy/laws/catalogue';
import type { GalaxyLaws } from '../../../../makers/cosmos/galaxy/laws/face';
import { childrenOf } from '../../../../makers/cosmos/galaxy/physics/nebular/children';
import { families } from '../../../../makers/cosmos/galaxy/physics/nebular/families';
import type { Born } from '../../../../makers/cosmos/galaxy/physics/nebular/children';
import { birthReadings, gasAtBirth } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/birth-gas';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { volumeAt } from '../../../../makers/cosmos/galaxy/physics/gas/volume';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { channelsOf } from '../../picture/bands';
import { nebulaWatts } from '../nebulae/points';
import { gasAround } from '../nebulae/around';
import type { FrontShape, GasGrid, Mapped } from '../nebulae/contract';
import { makeFilledGas } from '../nebulae/filled/gas';
import { makeFront, makeStir, nebulaObjects, stirRead } from '../nebulae/make';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, UniverseAsked } from '../../../../universe/address/faces';
import { read, type Moment } from '../../../../universe/time/clock';
import { prepareMatter, type GalaxyMatter } from '../galaxies/matter';
import type { JobSource } from '../../../run/jobs/queue';

export const INTERSTELLAR_JOB_ID = 'light-picture';

export interface GalaxyRegionsAsk extends UniverseAsked {
  readonly address: string;
  readonly ticks: string;
  readonly revision: number;
}

export interface GalaxyMatterAsk extends GalaxyRegionsAsk {
  readonly side: number;
}

export interface GalaxyMatterResult {
  readonly result: Answer<readonly GalaxyMatter[]>;
}

export interface GalaxyRegionsResult {
  readonly result: Answer<readonly NebulaNear[]>;
}

export interface NebulaFrontAsk extends GalaxyRegionsAsk { readonly nebula: string; readonly side: number }
export interface NebulaFrontResult { readonly result: Answer<Mapped<FrontShape>> }
export interface ShellGasAsk extends GalaxyRegionsAsk { readonly atPc: Vec3; readonly radiusPc: number }
export interface ShellGasResult { readonly result: Answer<GasGrid> }

export interface NebulaLightAsk extends GalaxyRegionsAsk { readonly nebulae: readonly NebulaNear[]; readonly bands: Bands; readonly bandsKey: string }
export interface NebulaLightResult { readonly result: Answer<Float32Array> }

export interface GalaxySpectrumAsk { readonly address: string; readonly params: ProceduralGalaxyParams }
export interface GalaxySpectrumResult { readonly spectrum: GalaxySpectrum }

interface Opened {
  readonly laws: GalaxyLaws;
  readonly moment: Moment;
  matter?: ReturnType<typeof prepareMatter>;
}
const openedLaws = new BoundedMap<string, Promise<Answer<Opened>>>(8);

function galaxyCacheKey({ seed, how, address, ticks, revision }: GalaxyRegionsAsk): string {
  return JSON.stringify([seed, how, address, ticks, revision]);
}

const galaxyWorker = ({ address }: GalaxyRegionsAsk) => 'galaxy laws ' + address;

function lawsFor(req: GalaxyRegionsAsk): Promise<Answer<Opened>> {
  const key = galaxyCacheKey(req);
  return openedLaws.getOrMake(key, () => {
    const pending = openLaws(req).then(answer => {
      if (!answer.ok && openedLaws.peek(key) === pending) openedLaws.delete(key);
      return answer;
    });
    return pending;
  });
}

async function openLaws({ seed, how, address, ticks }: GalaxyRegionsAsk): Promise<Answer<Opened>> {
  const moment = read(ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'interstellar clock', says: moment.error.message });
  const laws = await catalogueGalaxyLaws({ seed, how }).of({ address, moment: moment.value });
  return laws.ok ? succeeded({ laws: laws.value, moment: moment.value }) : laws;
}

const runNebulaLight = ({ nebulae, bands }: NebulaLightAsk): NebulaLightResult => {
  const channels = channelsOf(bands);
  return { result: channels.ok ? succeeded(nebulaWatts(nebulae, channels.value)) : channels };
};

interface Census { readonly laws: GalaxyLaws; readonly children: readonly NebulaNear[]; readonly born: Born }
const openedCensus = new BoundedMap<string, Census>(2);

async function censusOf(req: GalaxyRegionsAsk): Promise<Answer<Census>> {
  const opened = await lawsFor(req);
  if (!opened.ok) return opened;
  const { laws, moment } = opened.value;
  const key = galaxyCacheKey(req), kept = openedCensus.get(key);
  if (kept) return succeeded(kept);
  const born: Born = new Map(), children = childrenOf(req.address, families(laws, moment), born);
  if (!children.ok) return children;
  const census = { laws, children: children.value, born };
  openedCensus.set(key, census);
  return succeeded(census);
}

async function runRegions(req: GalaxyRegionsAsk): Promise<GalaxyRegionsResult> {
  const census = await censusOf(req);
  return { result: census.ok ? succeeded(census.value.children) : census };
}

async function runNebulae(req: GalaxyRegionsAsk): Promise<GalaxyRegionsResult> {
  const census = await censusOf(req);
  return { result: census.ok ? succeeded(nebulaObjects(census.value.children)) : census };
}

async function runFront(req: NebulaFrontAsk): Promise<NebulaFrontResult> {
  const census = await censusOf(req);
  if (!census.ok) return { result: census };
  const { laws, children, born } = census.value, place = born.get(req.nebula), child = children.find(near => near.address === req.nebula);
  const gas = place && child && await gasAtBirth(laws, child, place.atKpc, birthReadings(req.side));
  return { result: gas ? succeeded(makeFront(gas, req.side, stirRead)) : failed({ kind: 'nothing-there', address: req.nebula, what: 'gas round this cluster' }) };
}

async function runShellGas(req: ShellGasAsk): Promise<ShellGasResult> {
  const opened = await lawsFor(req);
  if (!opened.ok) return { result: opened };
  const { laws, moment } = opened.value;
  return { result: await gasAround({ gas: (atPc, cellPc) => volumeAt(laws, moment, atPc, cellPc) }, req.atPc, req.radiusPc) };
}

export const regionsKey = (req: GalaxyRegionsAsk): string =>
  `${galaxyCacheKey(req)}|regions`;

async function runMatter(req: GalaxyMatterAsk): Promise<GalaxyMatterResult> {
  const opened = await lawsFor(req);
  if (!opened.ok) return { result: opened };
  const { laws } = opened.value;
  const matter = opened.value.matter ??= prepareMatter(laws.structure, laws.record.causes.haloMassMsun);
  return { result: succeeded(matter(req.side)) };
}

export const matterKey = (req: GalaxyMatterAsk): string =>
  `${galaxyCacheKey(req)}|matter|${req.side}`;

export const interstellarJobs = {
  id: INTERSTELLAR_JOB_ID,
  jobs: {
    matter: {
      alone: galaxyWorker,
      // source: tests/unit/engine/render/galaxies, 512 a side with its shadows on a loaded M3
      estimateMs: 8000,
      keep: 'galaxy-matter-8',
      hungMs: 120000,
      key: matterKey,
      run: runMatter,
    },
    regions: {
      alone: galaxyWorker,
      estimateMs: 400,
      keep: 'interstellar-regions-4',
      remember: true,
      key: regionsKey,
      piece: (req: GalaxyRegionsAsk) => ({
        level: 0,
        span: `${req.address}@${req.ticks}`,
        inputs: [req.address, req.ticks],
      }),
      run: runRegions,
    },
    nebulae: {
      alone: galaxyWorker,
      // source: 0.7 ms for the lines of each of 10 280 regions of seed 1, and its shells
      estimateMs: 9000,
      hungMs: 120000,
      keep: 'interstellar-nebulae-3',
      key: (req: GalaxyRegionsAsk): string => `${req.seed}|${req.revision}|nebulae|${req.address}@${req.ticks}`,
      run: runNebulae,
    },
    spectrum: {
      // source: 180 ms for a galaxy of seed 1 on a loaded M3
      estimateMs: 200,
      keep: 'galaxy-spectrum-2',
      key: ({ params }: GalaxySpectrumAsk): string => JSON.stringify(params),
      run: ({ params }: GalaxySpectrumAsk): GalaxySpectrumResult => ({ spectrum: makeSeenSpectrum(params) }),
    },
    'nebula-light': {
      // source: measured for the 33 900 nebulae of seed 1
      estimateMs: 5000,
      hungMs: 120000,
      keep: 'interstellar-nebula-light-1',
      key: (req: NebulaLightAsk): string => `${req.seed}|${req.revision}|nebula-light|${req.address}@${req.ticks}|${req.nebulae.length}|${req.bandsKey}`,
      run: runNebulaLight,
    },
    front: {
      alone: galaxyWorker,
      estimateMs: 9000,
      hungMs: 120000,
      keep: 'interstellar-front-4',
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
