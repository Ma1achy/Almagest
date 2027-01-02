import { failed, succeeded } from '../../core/result';
import { nextTurn } from '../../core/workers/turn';
import { BoundedMap } from '../../core/memory/cache';
import { BARRIER_GRID, barrierRows, type BarrierGraph } from '../../makers/life/biospheres/habitat/barriers';
import { atPlace } from '../../engine/run/fields/addressed';
import { lifeWorldOf } from '../../kinds/land/planet/living/life-of-body';
import { planetOf } from '../deep-field/dated-surface';
import { conditionsDoor, measuredWorldLife, type WorldLife } from '../../makers/life/biospheres';
import type { ConditionsFault } from '../../makers/life/biospheres/habitat/conditions';
import { burialWindows, type BurialWindow } from '../../makers/life/biospheres/habitat/fuels';
import { lifeStageAt, type LifeChange } from '../../makers/life/biospheres/habitat/world';
import { noteFault } from '../../core/workers/spawn';
import { sayFault, type Answer, type Faces, type PlaceAsked, type Take } from '../../universe/address/faces';
import type { Common } from '../../universe/common';
import { worldSeed, type Body, type StarSystem } from '../../universe/systems/record';
import type { Moment } from '../../universe/time/clock';
import { elapsedGyr, momentFromDeltaGyr } from '../../universe/time/now';
import { habitatAt, type DatedHabitat } from './habitat';

// source: OURS, the land of a world at its date holds its planet, and a hand is told of it; only a world without one is worked out here
export async function planetAt(take: Take, asked: PlaceAsked, system: StarSystem, body: Body): Promise<ReturnType<typeof planetOf>> {
  const land = await atPlace(take, 'world-land', asked);
  if (land.ok) return land.value.recipe?.planet ?? planetOf(system, body, asked.moment);
  if (land.error.kind !== 'nothing-there' && land.error.kind !== 'not-in-yet') noteFault('Could not read the land of a world. Its planet is worked out here', sayFault(land.error));
  return planetOf(system, body, asked.moment);
}

export async function datedHabitat(take: Take, asked: PlaceAsked, how: Common, edits: readonly LifeChange[],
  ages?: Faces['ages']): Promise<Answer<DatedHabitat>> {
  const aged = await (ages ? ages.of(asked) : atPlace(take, 'ages', asked));
  if (!aged.ok) return aged;
  const { body, ageGyr, system, phase } = aged.value;
  if (!body || body.kind === 'star' || ageGyr === null || !system || phase === 'gone' || phase === 'not yet') {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a world at this date' });
  }
  const planet = await planetAt(take, asked, system.system, body);
  if (!planet) return failed({ kind: 'part-not-in-yet', what: 'the inside or past of this world' });
  if (planet.giant || planet.pressure <= 0) {
    return failed({ kind: 'part-not-in-yet', what: planet.giant ? 'life in giant atmospheres' : 'life without air' });
  }
  const imagined = body.carries?.imagined === undefined ? 0 : how.imagined;
  return habitatAt(take, asked, chemistry => {
    const datedPlanet = { ...planet, gases: chemistry.gases, pressure: chemistry.pressurePa, warmth: chemistry.temperatureK };
    const world = lifeWorldOf(datedPlanet, body.radius, asked.address, imagined, edits);
    return {
      ...world, worldSeed: worldSeed(system.system, body),
      ageGyr: system.system.spec.age, oxygenAgeGyr: chemistry.ageGyr,
      liquidSea: chemistry.sea !== undefined,
    };
  });
}

// source: OURS, the lands and seas of a world are the same from day to day, and a herd asks for its life of today and of yesterday
const lands = new BoundedMap<string, BarrierGraph>(4);

export async function lifeFromHabitat(habitat: DatedHabitat): Promise<Answer<WorldLife>> {
  const { world, heightsOf } = habitat, key = heightsOf && `${world.liquidSea}${heightsOf}`, known = key ? lands.get(key) : undefined;
  const conditions = conditionsDoor(habitat);
  if (known) return measuredWorldLife(world, conditions, BARRIER_GRID, known);
  const rows = barrierRows(conditions.heightAt, world.radiusM, BARRIER_GRID, world.liquidSea);
  for (;;) {
    const row = rows.next();
    if (row.done) {
      const measured = row.value;
      if (key && measured.ok) lands.set(key, measured.value);
      return measured.ok ? measuredWorldLife(world, conditions, BARRIER_GRID, measured.value) : measured;
    }
    await nextTurn();
  }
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
  const past = new Map<Moment, Answer<WorldLife>>();
  for (const { buriedAt } of windows) {
    const habitat = await datedHabitat(take, { ...asked, moment: buriedAt }, how, edits);
    const opened = habitat.ok ? await lifeFromHabitat(habitat.value) : habitat;
    past.set(buriedAt, opened);
    if (!opened.ok) break;
  }
  return {
    windows,
    at(moment) {
      if (moment === asked.moment) return succeeded(today);
      const open = past.get(moment);
      return open ?? failed({ kind: 'part-not-in-yet', what: 'a dated habitat for this burial interval' });
    },
  };
}

export function lifeFault(error: ConditionsFault, address: string) {
  return error.kind === 'before-the-world'
    ? { kind: 'nothing-there' as const, address, what: 'life before this world formed' }
    : error;
}
