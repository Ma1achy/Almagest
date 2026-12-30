import { failed, succeeded, type Result } from '../../../core/result';
import type { EconomyFault } from '../../../makers/built/goods/economy';
import type { Economy, Town } from '../../../makers/built/goods/shape';
import { ABILITIES, type AbilityId } from '../../../makers/built/settlements/development/abilities';
import type { WorldPeopleRecord } from '../../../makers/built/settlements/people';
import { evaluateCivilisationAt } from '../../../makers/built/settlements/people/evaluate';
import { MOVER_SPECS, type MoverKey } from '../../../makers/built/settlements/records';
import type { Moment } from '../../../universe/time/clock';
import { groundOf, rankedTowns, type Endowment } from './towns';
import { workedEconomy, type Carriers } from './works';

export type Peopled = WorldPeopleRecord;
export type EconomyAtFault = EconomyFault | { readonly kind: 'nobody' };

// source: OURS, a people's towns lie within a few days of carriage of one another
const REACH_KM = 120, MOST_TOWNS = 24;

export function endowmentOf({ causes, baseRecord }: Peopled): Endowment {
  const gives = causes.gives, fossil = gives?.fossilFuelJ;
  return { oreRichness: causes.oreRichness, woodShare: causes.woodShare, fossilJ: typeof fossil === 'number' ? fossil : 0, nativeMetalKg: gives?.workableNativeMetalKg ?? 0,
    ventMetalKg: gives?.ventMetalKg ?? 0, waterShare: causes.waterShare, inWater: baseRecord.environment.medium === 'water' };
}

export function carriersOf(movers: readonly MoverKey[], inWater: boolean): Carriers {
  const usable = movers.map(m => MOVER_SPECS[m]).filter(m => inWater ? m.medium === 'water' : m.medium === 'land');
  const best = usable.sort((a, b) => a.costPerTonneKm - b.costPerTonneKm)[0] ?? MOVER_SPECS[inWater ? 'swim' : 'foot'];
  return { costPerTonneKm: best.costPerTonneKm, speedMs: best.speedMs };
}

export function economyAt(people: Peopled, moment: Moment, sites?: readonly Town[]): Result<Economy, EconomyAtFault> {
  const snapshot = evaluateCivilisationAt(people, moment);
  if (!snapshot.alive || snapshot.populationCount < 1) return failed({ kind: 'nobody' });
  const endowment = endowmentOf(people), heads = snapshot.populationCount, { development } = snapshot;
  const able: ReadonlySet<AbilityId> = development.able;
  const towns = sites?.map(t => ({ ...t, ground: { ...groundOf(people.peopleSeed + t.region + Math.round(t.atM[0]), endowment), ...t.ground.ore && { ore: true }, ...t.ground.salt && { salt: true } } }))
    ?? rankedTowns(people.peopleSeed, people.bodyAddress, heads, snapshot.rankExponent, MOST_TOWNS, REACH_KM, endowment);
  const { fossilW, waterW, windW, sunW, groundHeatW, atomW } = development.energy;
  const community = { towns, able, inWater: endowment.inWater, powerPerHeadW: (fossilW + waterW + windW + sunW + groundHeatW + atomW) / heads, carriers: carriersOf(snapshot.movers, endowment.inWater) };
  const worked = workedEconomy(community);
  if (!worked.ok) return worked;
  const cannotNext = ABILITIES.flatMap(({ id, opens }) => {
    if (able.has(id)) return [];
    const standing = people.plan.web[id], opened = people.plan.opened[id];
    if (!standing.reached) return [{ ability: id, why: standing.why }];
    if (opened !== undefined && opened <= development.elapsedYears && !development.lost.has(id)) return [{ ability: id, why: `they had it and can ${opens} no longer: their fuel is spent` }];
    if (development.lost.has(id)) return [{ ability: id, why: `too few heads are left to ${opens}` }];
    return [{ ability: id, why: opened === undefined ? `not yet: ${opens}` : `not before ${Math.round(opened)} years, ${Math.round(opened - development.elapsedYears)} from now` }];
  });
  return succeeded({ elapsedYears: development.elapsedYears, heads: towns.reduce((s, t) => s + t.heads, 0), able, ...worked.value, cannotNext, placement: sites ? 'sites' : 'ranked' });
}
