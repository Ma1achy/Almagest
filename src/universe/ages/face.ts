import { failed, succeeded, type Result } from '../../core/result';
import type { Sky } from '../catalogue';
import { FURTHEST_GYR } from '../time/limit';
import type { Moment } from '../time/clock';
import { NONE, type Common } from '../common';
import type { Address } from '../interface';
import { bodyOf, stars, type Body, type Spec } from '../systems/record';
import { momentAtCosmicGyr, type CosmicInstant } from './cosmic-time';
import { galaxyAtMoment, type GalaxyAgeFault, type GalaxyAgeState } from './galaxy';
import type { StellarPoint } from './stellar-track';
import { lifeOfSystem, type SystemAgeFault, type SystemAgeState, type SystemChange } from './system';

export type LifePhase = 'not yet' | 'being born' | 'living' | 'dying' | 'what is left' | 'gone';
export type AgeAddress = { readonly spec: Spec; readonly body?: string; readonly referenceMoment?: Moment } | { readonly sky: Sky; readonly address: Address; readonly how?: Common };
export type AgeFault = GalaxyAgeFault | SystemAgeFault | { readonly kind: 'body-not-found'; readonly body: string };
export interface Dated { readonly what: string; readonly moment: Moment; readonly why: string }
export interface AgeState {
  readonly catalogue?: import('./gives').CatalogueStar;
  readonly phase: LifePhase; readonly stage: string; readonly ageGyr: number | null; readonly born: Moment | null; readonly changes: readonly Dated[];
  readonly star?: StellarPoint; readonly body?: Body; readonly system?: SystemAgeState; readonly galaxy?: GalaxyAgeState;
  readonly bodyId?: string;
  readonly cosmic?: CosmicInstant;
}
const PHASES: Record<StellarPoint['kind'], LifePhase> = { 'not-yet': 'not yet', 'being-born': 'being born', living: 'living', dying: 'dying', 'what-is-left': 'what is left' };
const dated = ({ kind, moment, why }: SystemChange, referenceMoment: Moment): Dated =>
  ({ what: kind, moment: referenceMoment + moment, why });

function inSystem(spec: Spec, wanted: string | undefined, moment: Moment, referenceMoment: Moment): Result<AgeState, AgeFault> {
  const life = lifeOfSystem(spec), today = life.today, first = stars(today)[0]!, own = bodyOf(today, wanted ?? first.id);
  if (!own) return failed({ kind: 'body-not-found', body: wanted! });
  const sinceReference = moment - referenceMoment;
  const found = life.at(sinceReference);
  if (!found.ok) return found;
  const system = found.value, { ageGyr } = system, star = life.trackAt(own.kind === 'star' ? own : first, sinceReference), end = system.gone.get(own.id), body = bodyOf(system.system, own.id);
  const sun = own.kind === 'star', phase: LifePhase = ageGyr < 0 ? 'not yet' : end ? 'gone' : sun ? PHASES[star.kind] : body ? 'living' : 'being born';
  const born = referenceMoment + life.momentOf(0);
  const changes = life.changes.filter(c => !wanted || c.body === own.id).map(change => dated(change, referenceMoment));
  return succeeded({
    phase, stage: end?.kind ?? (!wanted && system.formation ? system.formation.stage : sun ? star.stage : body?.make ?? 'gas and dust'), ageGyr, born, system: { ...system, moment },
    changes: [{ what: 'born', moment: born, why: 'a cloud fell together under its own weight' }, ...changes],
    ...wanted && { bodyId: wanted }, ...body && { body }, ...sun && { star },
  });
}

function inUniverse(sky: Sky, address: Address, how: Common, moment: Moment): Result<AgeState, AgeFault> {
  const found = galaxyAtMoment(sky, address, moment, how);
  if (!found.ok) return found;
  const galaxy = found.value, { record, bornGyr, joinsGyr, cosmicGyr } = galaxy, g = record?.galaxy, at = (gyr: number) => momentAtCosmicGyr(gyr, how);
  const born = bornGyr === null ? null : at(bornGyr), changes: Dated[] = [];
  if (born !== null) changes.push({ what: 'born', moment: born, why: 'its halo grew heavy enough for gas to cool in it' });
  if (g?.quietSince) changes.push({ what: 'falls quiet', moment: at(g.t - g.quietSince), why: g.satellite ? 'the halo it fell into took its gas' : 'its halo grew too heavy for its gas to cool' });
  if (g?.last) changes.push({ what: 'last joining', moment: at(g.last.t), why: `a galaxy of ${g.last.ratio.toPrecision(2)} of its stars fell in` });
  if (joinsGyr !== null) changes.push({ what: 'joins its host', moment: at(joinsGyr), why: 'it sinks to the middle of the halo it fell into' });
  changes.push({ what: 'end of the laws', moment: at(FURTHEST_GYR), why: 'nothing is known here of what comes after' });
  const phase: LifePhase = galaxy.joined ? 'gone' : !g ? 'not yet' : g.quietSince ? 'dying' : 'living';
  return succeeded({ phase, stage: g?.kind ?? (galaxy.joined ? 'joined its host' : 'gas falling together'), ageGyr: bornGyr === null ? null : cosmicGyr - bornGyr, born, galaxy, changes: changes.sort((a, b) => a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : 0) });
}

export const stateAt = (of: AgeAddress, moment: Moment): Result<AgeState, AgeFault> =>
  'spec' in of ? inSystem(of.spec, of.body, moment, of.referenceMoment ?? 0n) : inUniverse(of.sky, of.address, of.how ?? NONE, moment);
