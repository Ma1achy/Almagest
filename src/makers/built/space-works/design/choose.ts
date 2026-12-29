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
import { peopleSmallFaceFromBase, type PeopleSmallFace } from './people-face';

const isBody = (x: unknown): x is SpaceDesignBase['body'] => typeof x === 'object' && x !== null && !Array.isArray(x);
export function compatibleBodies(designed: PeopleSmallFace, builders: PeopleSmallFace) {
  return designed.medium === builders.medium && designed.fliesInAir === builders.fliesInAir &&
    designed.symmetry === builders.symmetry &&
    designed.comfortTempRangeK[0] <= builders.comfortTempRangeK[1] && builders.comfortTempRangeK[0] <= designed.comfortTempRangeK[1];
}

// source: OURS, how much more a people takes to what its like would build
const LIKE = 2.4, SAME_JOINTS = 1.8, KEEPS = 3;

function suits(base: SpaceDesignBase, want: SpaceWantTag, crew: number, people: PeopleSmallFace, designed: PeopleSmallFace): number {
  const like = compatibleBodies(designed, people) ? LIKE : 1;
  const joints = readBodyPath(base.body, 'craft.join') === people.joinStyle ? SAME_JOINTS : 1;
  const [least, most] = base.causes.crew ?? [], sized = typeof least === 'number' && typeof most === 'number' && (crew < least || crew > most) ? 0.05 : 1;
  return like * joints * sized * (base.wants.includes(want) ? 4 : 1);
}
function grownBase(from: SpaceDesignBase, record: DesignRecord, seed: number, want: SpaceWantTag): Result<SpaceDesignBase, SpaceWorkFault> {
  const { id, body, recipe, mended } = record;
  if (!isBody(body)) return failed({ kind: 'no-suitable-base', want, reason: 'Give ' + id + ' a record of parts.' });
  return succeeded({ ...from, id, name: id, author: 'grown', seed, body, recipe, mended });
}

export function chooseDesign(family: SpaceWorkFamily, want: SpaceWantTag, crew: number, people: PeopleSmallFace, seed: number, allowImagined: boolean): Result<SpaceDesignBase, SpaceWorkFault> {
  const able: { base: SpaceDesignBase; score: number }[] = [];
  for (const base of listSpaceBasesByFamily(family)) {
    if (base.provisions.support !== 'orbit' || base.imagined && !allowImagined ||
      Number(base.causes.techLevel?.[0] ?? 0) > people.techLevel) continue;
    const designed = peopleSmallFaceFromBase(base.peopleId);
    if (!designed.ok) return designed;
    able.push({ base, score: suits(base, want, crew, people, designed.value) });
  }
  able.sort((a, b) => b.score - a.score || (a.base.id < b.base.id ? -1 : 1));
  const own = byName(people.seed, 'species', `${family} ${want}`), first = able[Math.floor(draw(own, 'works.kin') * Math.min(KEEPS, able.length))]?.base;
  if (!first) return failed({ kind: 'no-suitable-base', want, reason: `no ${family} is within their craft (${people.techLevel.toFixed(2)})` });
  const bases = designs(), idOf = (b: SpaceDesignBase) => `${b.sourceGroup}:${b.id}`, friend = able.slice(0, KEEPS).find(x => x.base !== first && x.base.sourceGroup === first.sourceGroup)?.base;
  const mixed = friend && draw(own, 'works.blends') < 0.5 ? blend(idOf(first), idOf(friend), 0.15 + 0.35 * draw(own, 'works.share'), own, bases) : bases.original(idOf(first));
  if (!mixed.ok) return failed({ kind: 'no-suitable-base', want, reason: sayFault(mixed.error) });
  const made = vary(mixed.value, seed, 0.3, bases);
  if (!made.ok) return failed({ kind: 'no-suitable-base', want, reason: sayFault(made.error) });
  return grownBase(first, made.value, seed, want);
}
