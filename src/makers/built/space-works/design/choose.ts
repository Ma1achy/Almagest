import { byName, draw } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import { blend } from '../../../shared/records/design/blend';
import { designs } from '../../../shared/records/design/designs';
import { sayFault } from '../../../shared/records/faults';
import type { DesignRecord } from '../../../shared/records/form';
import { vary } from '../../../shared/records/design/vary';
import { listSpaceBasesByFamily, type SpaceDesignBase, type SpaceWantTag, type SpaceWorkFamily } from './bases';
import { readBodyPath } from './body-path';
import type { SpaceWorkFault } from '../faults';
import type { PeopleSmallFace } from './people-face';

const isBody = (x: unknown): x is SpaceDesignBase['body'] => typeof x === 'object' && x !== null && !Array.isArray(x);
const PEOPLES_LIKE: Readonly<Record<string, (p: PeopleSmallFace) => boolean>> = {
  'water-ring': p => p.medium === 'water', weft: p => p.medium === 'water', 'reef-mind': p => p.medium === 'water', 'wing-folk': p => p.fliesInAir, pend: p => p.fliesInAir,
  'five-hands': p => p.symmetry === 'five', toll: p => p.symmetry === 'five', 'cold-spinner': p => p.comfortTempRangeK[0] < 235, 'harbour-city-now': p => p.medium === 'air' && !p.fliesInAir, 'people-2130': p => p.medium === 'air' && !p.fliesInAir,
};
// source: OURS, how much more a people takes to what its like would build
const LIKE = 2.4, SAME_JOINTS = 1.8, KEEPS = 3;

const ON_GROUND: ReadonlySet<unknown> = new Set(['moonbase', 'seabase', 'raft', 'vault']);
const orbits = ({ id, body }: SpaceDesignBase) => id !== 'thrower' && !ON_GROUND.has(body.kind) && !ON_GROUND.has(body.whole);

function suits(base: SpaceDesignBase, want: SpaceWantTag, crew: number, people: PeopleSmallFace): number {
  const like = PEOPLES_LIKE[String(readBodyPath(base.body, 'people'))]?.(people) ? LIKE : 1, joints = readBodyPath(base.body, 'craft.join') === people.joinStyle ? SAME_JOINTS : 1;
  const [least, most] = base.causes.crew ?? [], sized = typeof least === 'number' && typeof most === 'number' && (crew < least || crew > most) ? 0.05 : 1;
  return like * joints * sized * (base.wants.includes(want) ? 4 : 1);
}
const grownBase = (from: SpaceDesignBase, { id, body, recipe, mended }: DesignRecord, seed: number): SpaceDesignBase => ({ ...from, id, name: id, author: 'grown', seed, body: isBody(body) ? body : from.body, recipe, mended });

export function chooseDesign(family: SpaceWorkFamily, want: SpaceWantTag, crew: number, people: PeopleSmallFace, seed: number, allowImagined: boolean): Result<SpaceDesignBase, SpaceWorkFault> {
  const able = listSpaceBasesByFamily(family).filter(b => orbits(b) && (allowImagined || !b.imagined) && Number(b.causes.techLevel?.[0] ?? 0) <= people.techLevel)
    .map(base => ({ base, score: suits(base, want, crew, people) })).sort((a, b) => b.score - a.score || (a.base.id < b.base.id ? -1 : 1));
  const own = byName(people.seed, 'species', `${family} ${want}`), first = able[Math.floor(draw(own, 'works.kin') * Math.min(KEEPS, able.length))]?.base;
  if (!first) return failed({ kind: 'no-suitable-base', want, reason: `no ${family} is within their craft (${people.techLevel.toFixed(2)})` });
  const bases = designs(), idOf = (b: SpaceDesignBase) => `${b.sourceGroup}:${b.id}`, friend = able.slice(0, KEEPS).find(x => x.base !== first && x.base.sourceGroup === first.sourceGroup)?.base;
  const mixed = friend && draw(own, 'works.blends') < 0.5 ? blend(idOf(first), idOf(friend), 0.15 + 0.35 * draw(own, 'works.share'), own, bases) : bases.original(idOf(first));
  const made = mixed.ok ? vary(mixed.value, seed, 0.3, bases) : mixed, kept = made.ok ? made : mixed.ok ? mixed : bases.original(idOf(first));
  return kept.ok ? succeeded(grownBase(first, kept.value, seed)) : failed({ kind: 'no-suitable-base', want, reason: sayFault(kept.error) });
}
