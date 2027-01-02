import { BoundedMap } from '../../core/memory/cache';
import { failed, succeeded } from '../../core/result';
import { nextTurn } from '../../core/workers/turn';
import { PATCH_M, type LifeChange, type LifeWorld } from '../../makers/life/biospheres';
import { RADIATION_GYR } from '../../makers/life/biospheres/era-list';
import type { LifeEvolution } from '../../makers/life/biospheres/gives';
import { toolOrigins } from '../../makers/life/biospheres/tools';
import type { PlaceAsked, Take } from '../../universe/address/faces';
import type { Common } from '../../universe/common';
import type { Moment } from '../../universe/time/clock';
import { momentFromDeltaGyr } from '../../universe/time/now';
import { datedHabitat, lifeFromHabitat, lifeFault } from './chronology';

type Origins = LifeEvolution['toolUsers'];

async function survey(take: Take, at: PlaceAsked, how: Common, edits: readonly LifeChange[]): Promise<Origins> {
  const habitat = await datedHabitat(take, at, how, edits);
  if (!habitat.ok) return habitat;
  const made = await lifeFromHabitat(habitat.value);
  if (!made.ok) return made;
  const life = made.value;
  const spots = life.barriers.landRegions.map(region => ({ direction: [...region.centerDir] as [number, number, number], cellM: PATCH_M }));
  return toolOrigins(life.world.ageGyr, at.moment, undefined, spots, spot => {
    const web = life.webAt(spot.direction, at.moment, spot.cellM);
    return web.ok ? web : failed(lifeFault(web.error, at.address));
  });
}

export function lineageHistory(take: Take, how: Common) {
  const known = new BoundedMap<string, Promise<Origins>>(64);
  return async (asked: PlaceAsked, world: LifeWorld, complex: Moment, edits: readonly LifeChange[], version: number): Promise<Origins> => {
    const moment = complex + momentFromDeltaGyr(RADIATION_GYR);
    if (moment > asked.moment) return succeeded([]);
    const key = `${asked.address}@${moment}/${version}`;
    const all = await known.getOrMake(key, async () => {
      await nextTurn();
      return survey(take, { ...asked, moment }, how, edits);
    });
    if (!all.ok) {
      known.delete(key);
      return all;
    }
    return succeeded(all.value.filter(origin => origin.since <= asked.moment && !world.changes?.some(change =>
      change.kind === 'extinct' && change.speciesId === origin.speciesId && change.sinceMoment <= origin.since)));
  };
}
