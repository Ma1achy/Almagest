import { failed, succeeded, type Result } from '../../core/result';
import type { Sky } from '../catalogue';
import { FURTHEST_GYR } from '../census/cosmos';
import type { Moment } from '../clock';
import { NONE, type Common } from '../common';
import type { Address } from '../interface';
import { bodyOf, stars, type Body, type Spec } from '../systems/record';
import { momentAtCosmicGyr } from './cosmic-time';
import { clockGyrOf, galaxyAtMoment, type GalaxyAgeFault, type GalaxyAgeState } from './galaxy-ages';
import type { StellarPoint } from './stellar-track';
import { lifeOfSystem, type SystemAgeFault, type SystemAgeState, type SystemChange } from './system-ages';

export type LifePhase = 'not yet' | 'being born' | 'living' | 'dying' | 'what is left' | 'gone';
export type AgeAddress = { readonly spec: Spec; readonly body?: string } | { readonly sky: Sky; readonly address: Address; readonly how?: Common };
export type AgeFault = GalaxyAgeFault | SystemAgeFault | { readonly kind: 'body-not-found'; readonly body: string };
export interface Dated { readonly what: string; readonly moment: Moment; readonly why: string }
export interface AgeState {
  readonly phase: LifePhase; readonly stage: string; readonly ageGyr: number; readonly born: Moment; readonly changes: readonly Dated[];
  readonly star?: StellarPoint; readonly body?: Body; readonly system?: SystemAgeState; readonly galaxy?: GalaxyAgeState;
}
const PHASES: Record<StellarPoint['kind'], LifePhase> = { 'not-yet': 'not yet', 'being-born': 'being born', living: 'living', dying: 'dying', 'what-is-left': 'what is left' };
const dated = ({ kind, moment, why }: SystemChange): Dated => ({ what: kind, moment, why });

function inSystem(spec: Spec, wanted: string | undefined, moment: Moment): Result<AgeState, AgeFault> {
  const life = lifeOfSystem(spec), today = life.today, first = stars(today)[0]!, own = bodyOf(today, wanted ?? first.id);
  if (!own) return failed({ kind: 'body-not-found', body: wanted! });
  const found = life.at(moment);
  if (!found.ok) return found;
  const system = found.value, { ageGyr } = system, star = life.trackAt(own.kind === 'star' ? own : first, moment), end = system.gone.get(own.id), body = bodyOf(system.system, own.id);
  const sun = own.kind === 'star', phase: LifePhase = ageGyr < 0 ? 'not yet' : end ? 'gone' : sun ? PHASES[star.kind] : body ? 'living' : 'being born';
  return succeeded({
    phase, stage: end?.kind ?? (sun ? star.stage : body?.make ?? 'gas and dust'), ageGyr, born: life.momentOf(0), system,
    changes: [{ what: 'born', moment: life.momentOf(0), why: 'a cloud fell together under its own weight' }, ...life.changes.filter(c => !wanted || c.body === own.id).map(dated)],
    ...body && { body }, ...sun && { star },
  });
}

function inUniverse(sky: Sky, address: Address, how: Common, moment: Moment): Result<AgeState, AgeFault> {
  const found = galaxyAtMoment(sky, address, moment, how);
  if (!found.ok) return found;
  const galaxy = found.value, { record, bornGyr, joinsGyr, cosmicGyr } = galaxy, g = record?.galaxy, at = (gyr: number) => momentAtCosmicGyr(gyr, how), changes: Dated[] = [{ what: 'born', moment: at(bornGyr), why: 'its halo grew heavy enough for gas to cool in it' }];
  if (g?.quietSince) changes.push({ what: 'falls quiet', moment: at(clockGyrOf(g.t - g.quietSince)), why: g.satellite ? 'the halo it fell into took its gas' : 'its halo grew too heavy for its gas to cool' });
  if (g?.last) changes.push({ what: 'last joining', moment: at(clockGyrOf(g.last.t)), why: `a galaxy of ${g.last.ratio.toPrecision(2)} of its stars fell in` });
  if (joinsGyr !== null) changes.push({ what: 'joins its host', moment: at(clockGyrOf(joinsGyr)), why: 'it sinks to the middle of the halo it fell into' });
  changes.push({ what: 'end of the laws', moment: at(FURTHEST_GYR), why: 'nothing is known here of what comes after' });
  const phase: LifePhase = galaxy.joined ? 'gone' : !g ? 'not yet' : g.quietSince ? 'dying' : 'living';
  return succeeded({ phase, stage: g?.kind ?? (galaxy.joined ? 'joined its host' : 'gas falling together'), ageGyr: cosmicGyr - bornGyr, born: at(bornGyr), galaxy, changes: changes.sort((a, b) => a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : 0) });
}

export const stateAt = (of: AgeAddress, moment: Moment): Result<AgeState, AgeFault> =>
  'spec' in of ? inSystem(of.spec, of.body, moment) : inUniverse(of.sky, of.address, of.how ?? NONE, moment);
