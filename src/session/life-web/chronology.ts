import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { lifeWorldOf } from '../../kinds/land/planet/living/life-of-body';
import { livingPlanet } from '../../makers/land/planet-sites/living/of-body';
import { conditionsDoor, measuredWorldLife, type WorldLife } from '../../makers/life/biospheres';
import type { ConditionsFault } from '../../makers/life/biospheres/habitat/conditions';
import { burialWindows, type BurialWindow } from '../../makers/life/biospheres/habitat/fuels';
import { lifeStageAt, type LifeChange } from '../../makers/life/biospheres/habitat/world';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { Common } from '../../universe/common';
import { worldSeed } from '../../universe/systems/record';
import type { Moment } from '../../universe/time/clock';
import { elapsedGyr, momentFromDeltaGyr } from '../../universe/time/now';
import { habitatAt, type DatedHabitat } from './habitat';

export async function datedHabitat(take: Take, asked: PlaceAsked, how: Common, edits: readonly LifeChange[]): Promise<Answer<DatedHabitat>> {
  const aged = await atPlace(take, 'ages', asked);
  if (!aged.ok) return aged;
  const { body, ageGyr, system, phase } = aged.value;
  if (!body || body.kind === 'star' || ageGyr === null || !system || phase === 'gone' || phase === 'not yet') {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a world at this date' });
  }
  const planet = livingPlanet(system.system, body);
  if (planet.giant || planet.pressure <= 0) {
    return failed({ kind: 'part-not-in-yet', what: planet.giant ? 'life in giant atmospheres' : 'life without air' });
  }
  const imagined = body.carries?.imagined === undefined ? 0 : how.imagined;
  return habitatAt(take, asked, chemistry => {
    const datedPlanet = { ...planet, gases: chemistry.gases, pressure: chemistry.pressurePa, warmth: chemistry.temperatureK };
    const world = lifeWorldOf(datedPlanet, body.radius, asked.address, imagined, edits);
    return {
      ...world, worldSeed: worldSeed(system.system, body),
      ageGyr: ageGyr - elapsedGyr(asked.moment), oxygenAgeGyr: chemistry.ageGyr,
      liquidSea: chemistry.sea !== undefined,
    };
  });
}

interface Chronology {
  readonly windows: BurialWindow[];
  at(moment: Moment): Answer<WorldLife>;
}

export async function lifeChronology(
  take: Take, asked: PlaceAsked, how: Common, today: WorldLife, edits: readonly LifeChange[],
): Promise<Chronology> {
  const ageGyr = today.world.ageGyr + elapsedGyr(asked.moment);
  const { genesisGyr } = lifeStageAt(today.world, ageGyr).timeline;
  const since = asked.moment - momentFromDeltaGyr(ageGyr - genesisGyr);
  const windows = burialWindows(asked.moment, since, edits.map(edit => edit.sinceMoment));
  const past = new Map<Moment, () => Answer<WorldLife>>();
  for (const { buriedAt } of windows) {
    const habitat = await datedHabitat(take, { ...asked, moment: buriedAt }, how, edits);
    let opened: Answer<WorldLife> | undefined;
    past.set(buriedAt, () => opened ??= habitat.ok ? measuredWorldLife(habitat.value.world, conditionsDoor(habitat.value)) : habitat);
  }
  return {
    windows,
    at(moment) {
      if (moment === asked.moment) return succeeded(today);
      const open = past.get(moment);
      return open ? open() : failed({ kind: 'part-not-in-yet', what: 'a dated habitat for this burial interval' });
    },
  };
}

export function lifeFault(error: ConditionsFault, address: string) {
  return error.kind === 'before-the-world'
    ? { kind: 'nothing-there' as const, address, what: 'life before this world formed' }
    : error;
}
