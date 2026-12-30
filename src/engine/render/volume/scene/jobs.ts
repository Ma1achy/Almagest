import { BoundedMap } from '../../../../core/memory/cache';
import { failed, succeeded } from '../../../../core/result';
import { catalogueGalaxyLaws } from '../../../../makers/cosmos/galaxy/laws/catalogue';
import type { GalaxyLaws } from '../../../../makers/cosmos/galaxy/laws/face';
import { childrenOf } from '../../../../makers/cosmos/galaxy/physics/nebular/children';
import { families } from '../../../../makers/cosmos/galaxy/physics/nebular/families';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, UniverseAsked } from '../../../../universe/address/faces';
import { read } from '../../../../universe/time/clock';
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

async function runRegions(req: GalaxyRegionsAsk): Promise<GalaxyRegionsResult> {
  const moment = read(req.ticks);
  if (!moment.ok) return { result: failed({ kind: 'outside-law', law: 'interstellar clock', says: moment.error.message }) };
  const laws = await lawsFor(req.seed, req.how, req.address, req.ticks, req.revision);
  if (!laws.ok) return { result: laws };
  return { result: childrenOf(req.address, families(laws.value, moment.value)) };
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
  },
} satisfies JobSource;
