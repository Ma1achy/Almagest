import { YEAR_S, type Moment } from '../../../universe/time/clock';
import type { Common } from '../../../universe/common';
import { momentAtCosmicGyr } from '../../../universe/ages/cosmic-time';
import { clockGyrOf, joiningIn, type Kin } from '../../../universe/ages/galaxy';
import { lifeOfSystem } from '../../../universe/ages/system';
import { keyOf } from '../../../universe/rows';
import { bodyOf, type Spec } from '../../../universe/systems/record';
import { overlaps, type Happening, type HappeningLaw } from './record';

const RARE_S = 1e9 * YEAR_S;
const once = (at: Moment) => ({ start: at, peak: at, end: at });
const lawOf = (kind: string, all: readonly Happening[]): HappeningLaw => ({ kind, everyS: RARE_S, between: span => ({ happenings: all.filter(h => overlaps(h, span)), tooMany: [] }) });

export function lives(address: string, spec: Spec): HappeningLaw[] {
  const life = lifeOfSystem(spec), all = life.changes.map(({ kind, moment, body, by, why }): Happening => {
    const own = bodyOf(life.today, body)!, named = kind.replaceAll(' ', '-');
    return { id: `${address}/${body}/${named}`, kind: named, label: `${own.name}: ${kind}`, ...once(moment), strength: own.mass, unit: 'kg', why, ...by && kind === 'swallowed' && { parent: `${address}/${by}/leaves-the-main-sequence` } };
  });
  return [...new Set(all.map(h => h.kind))].map(kind => lawOf(kind, all.filter(h => h.kind === kind)));
}

export function joinings(kin: Kin, how?: Common): HappeningLaw {
  const one = (path: readonly number[], merges: number, ratio: number): Happening => ({
    id: `${keyOf({ ...kin.address, path: [...path] })}/joins`, kind: 'joining', label: 'One galaxy joins another', ...once(momentAtCosmicGyr(clockGyrOf(merges), how)), strength: ratio, unit: 'halo over its host\'s',
    why: 'it has sunk to the middle of the halo it fell into',
  });
  const { path } = kin.address, own = kin.from ? [one(path, kin.from.merges, kin.from.ratio)] : [];
  return lawOf('joining', [...own, ...joiningIn(kin).map(a => one([...path, a.slot], a.merges, a.ratio))]);
}
