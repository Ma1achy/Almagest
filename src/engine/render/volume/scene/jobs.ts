import { BoundedMap } from '../../../../core/memory/cache';
import { failed, succeeded } from '../../../../core/result';
import { catalogueGalaxyLaws } from '../../../../makers/cosmos/galaxy/laws/catalogue';
import type { GalaxyLaws } from '../../../../makers/cosmos/galaxy/laws/face';
import { childrenOf } from '../../../../makers/cosmos/galaxy/physics/nebular/children';
import { families } from '../../../../makers/cosmos/galaxy/physics/nebular/families';
import type { Born } from '../../../../makers/cosmos/galaxy/physics/nebular/children';
import { gasAtBirth } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/birth-gas';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { volumeAt } from '../../../../makers/cosmos/galaxy/physics/gas/volume';
import { recordBuild } from '../../../../core/runtime/build';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { channelsOf } from '../../picture/bands';
import { nebulaWatts } from '../nebulae/points';
import { gasAround } from '../nebulae/around';
import type { FrontShape, GasGrid, Mapped } from '../nebulae/contract';
import { makeFilled, makeFront, makeStir, nebulaObjects, type FilledAsk } from '../nebulae/make';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, UniverseAsked } from '../../../../universe/address/faces';
import { read, type Moment } from '../../../../universe/time/clock';
import { galaxyMatter, marchedParts, type GalaxyMatter } from '../galaxies/matter';
import type { JobSource } from '../../../run/jobs/queue';

export const INTERSTELLAR_JOB_ID = 'light-picture';

export interface GalaxyRegionsAsk extends UniverseAsked {
  readonly address: string;
  readonly ticks: string;
  readonly revision: number;
}

export interface GalaxyMatterAsk extends GalaxyRegionsAsk {
  readonly side: number;
  readonly shadowed: boolean;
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

const openedLaws = new BoundedMap<string, Promise<Answer<GalaxyLaws>>>(8);

function galaxyCacheKey(seed: number, how: UniverseAsked['how'], address: string, ticks: string, revision: number): string {
  return JSON.stringify([seed, how, address, ticks, revision]);
}

async function lawsFor(seed: number, how: UniverseAsked['how'], address: string, ticks: string, revision: number): Promise<Answer<GalaxyLaws>> {
  const moment = read(ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'interstellar clock', says: moment.error.message });
  const key = galaxyCacheKey(seed, how, address, ticks, revision);
  const answer = await openedLaws.getOrMake(key, () => catalogueGalaxyLaws({ seed, how }).of({ address, moment: moment.value }));
  if (!answer.ok) openedLaws.delete(key);
  return answer;
}

const runNebulaLight = ({ nebulae, bands }: NebulaLightAsk): NebulaLightResult => {
  const channels = channelsOf(bands);
  return { result: channels.ok ? succeeded(nebulaWatts(nebulae, channels.value)) : channels };
};

interface Census { readonly laws: GalaxyLaws; readonly moment: Moment; readonly children: readonly NebulaNear[]; readonly born: Born }
const openedCensus = new BoundedMap<string, Promise<Answer<Census>>>(2);

function censusOf({ seed, how, address, ticks, revision }: GalaxyRegionsAsk): Promise<Answer<Census>> {
  return openedCensus.getOrMake(galaxyCacheKey(seed, how, address, ticks, revision), async (): Promise<Answer<Census>> => {
    const moment = read(ticks);
    if (!moment.ok) return failed({ kind: 'outside-law', law: 'interstellar clock', says: moment.error.message });
    const laws = await lawsFor(seed, how, address, ticks, revision);
    if (!laws.ok) return laws;
    const born: Born = new Map(), children = childrenOf(address, families(laws.value, moment.value), born);
    return children.ok ? succeeded({ laws: laws.value, moment: moment.value, children: children.value, born }) : children;
  });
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
  const gas = place && child && await gasAtBirth(laws, child, place.atKpc);
  return { result: gas ? succeeded(makeFront(gas, req.side)) : failed({ kind: 'nothing-there', address: req.nebula, what: 'gas round this cluster' }) };
}

async function runShellGas(req: ShellGasAsk): Promise<ShellGasResult> {
  const census = await censusOf(req);
  if (!census.ok) return { result: census };
  const { laws, moment } = census.value;
  return { result: await gasAround({ gas: (atPc, cellPc) => volumeAt(laws, moment, atPc, cellPc) }, req.atPc, req.radiusPc) };
}

export const regionsKey = (req: GalaxyRegionsAsk): string =>
  `${galaxyCacheKey(req.seed, req.how, req.address, req.ticks, req.revision)}|regions`;

async function runMatter(req: GalaxyMatterAsk): Promise<GalaxyMatterResult> {
  const moment = read(req.ticks);
  if (!moment.ok) return { result: failed({ kind: 'outside-law', law: 'interstellar clock', says: moment.error.message }) };
  const laws = await lawsFor(req.seed, req.how, req.address, req.ticks, req.revision);
  if (!laws.ok) return { result: laws };
  return { result: succeeded(marchedParts(laws.value.structure).map(ctx => galaxyMatter(ctx, req.side, { shadowed: req.shadowed, haloMsun: laws.value.record.causes.haloMassMsun }))) };
}

export const matterKey = (req: GalaxyMatterAsk): string =>
  `${galaxyCacheKey(req.seed, req.how, req.address, req.ticks, req.revision)}|matter|${req.side}|${req.shadowed}`;

export const interstellarJobs = {
  id: INTERSTELLAR_JOB_ID,
  jobs: {
    matter: {
      // source: tests/unit/engine/render/galaxies, 512 a side with its shadows on a loaded M3
      estimateMs: 8000,
      keep: 'galaxy-matter-1',
      hungMs: 120000,
      key: matterKey,
      run: runMatter,
    },
    regions: {
      estimateMs: 400,
      keep: 'interstellar-regions-2',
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
      // source: 0.7 ms for the lines of each of 10 280 regions of seed 1, and its shells
      estimateMs: 9000,
      hungMs: 120000,
      keep: 'interstellar-nebulae-1',
      key: (req: GalaxyRegionsAsk): string => `${req.seed}|${req.revision}|nebulae|${req.address}@${req.ticks}`,
      run: runNebulae,
    },
    'nebula-light': {
      // source: measured for the 33 900 nebulae of seed 1
      estimateMs: 5000,
      hungMs: 120000,
      key: (req: NebulaLightAsk): string => `${req.seed}|${req.revision}|nebula-light|${req.address}@${req.ticks}|${req.nebulae.length}|${req.bandsKey}`,
      run: runNebulaLight,
    },
    front: {
      estimateMs: 2500,
      hungMs: 120000,
      key: (req: NebulaFrontAsk): string => `${req.seed}|${req.revision}|front|${req.nebula}@${req.ticks}|${req.side}`,
      run: runFront,
    },
    'shell-gas': {
      estimateMs: 400,
      key: (req: ShellGasAsk): string => `${req.seed}|${req.revision}|shell-gas|${req.address}@${req.ticks}|${req.atPc.join()}|${req.radiusPc}`,
      run: runShellGas,
    },
    filled: { estimateMs: 4000, keep: recordBuild(), key: ({ seed, n }: FilledAsk): string => `filled|${seed}|${n}`, run: makeFilled },
    stir: { estimateMs: 700, keep: recordBuild(), key: () => 'stir', run: makeStir },
  },
} satisfies JobSource;
