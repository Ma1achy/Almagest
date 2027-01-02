import { dryClimateSoon, globeSoon } from '../../deep-field/globe';
import { failed, succeeded } from '../../../core/result';
import { len, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { worldFor } from '../../../engine/run/fields/near';
import { climateFromGlobe, climateOverDryGround } from '../../../kinds/land/planet/living/air/weather-climate';
import { broadGroundM } from '../../../kinds/land/planet/living/ground/broad';
import { MONTHS, gridOf, sampleClimateAt, sampleClimateMonth, type ClimateSample, type WorldClimate } from '../../../makers/land/climate';
import { groundRelief } from '../../../makers/land/planet-sites/land/ground/relief';
import { finerClimate, type Globe } from '../../../makers/land/planet-sites/living/globe';
import type { Climate } from '../../../makers/land/climate/gives';
import type { ClimateMean } from '../../../makers/land/weather';
import type { Answer, Face, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { climateUnderWorks } from './shade';
import type { StarSystem } from '../../../universe/systems/record';

const forcings = new WeakMap<WorldClimate, ClimateMean>();

export interface SeasonalClimate extends Climate {
  yearAt(spot: Spot): Answer<readonly ClimateSample[]>;
  groundM(spot: Spot): Answer<number>;
}

export type WorkedClimate = Pick<SeasonalClimate, 'sky' | 'at' | 'yearAt' | 'groundM'>;

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'worked-climate': Face<WorkedClimate> }
}

function forcingOf(climate: WorldClimate, build: () => ClimateMean): ClimateMean {
  const found = forcings.get(climate);
  if (found) return found;
  const forcing = build();
  forcings.set(climate, forcing);
  return forcing;
}

async function localClimate(take: Take, asked: PlaceAsked): Promise<Answer<{
  readonly climate: WorldClimate;
  readonly heightM: (direction: Vec3) => number;
  readonly system: StarSystem;
  readonly bodyId: string;
  readonly globe?: Globe;
  readonly forcing: () => ClimateMean;
}>> {
  const planets = await take('planet');
  if (!planets.ok) return planets;
  const found = await planets.value.of(asked);
  if (!found.ok) return found;
  const { system, body } = found.value;
  if (body.make === 'giant' || body.make === 'neptune') return failed({ kind: 'part-not-in-yet', what: 'seasonal climate of a gas giant' });
  const crust = await take('crust');
  if (!crust.ok) return crust;
  const opened = await crust.value.of(asked);
  if (!opened.ok) return opened;
  const surface = opened.value.surface;
  if (!surface?.planet) return failed({ kind: 'part-not-in-yet', what: 'the surface and atmospheric inputs to the climate' });
  const { planet, land, radiusM } = surface;
  if (land.planet) {
    const held = await globeSoon(planet, radiusM, asked.address);
    if (!held.ok) return held;
    const globe = held.value;
    const heightM = (direction: Vec3) => broadGroundM(planet, globe, direction);
    return succeeded({ climate: globe.seasonal, heightM, system, bodyId: body.id, globe,
      forcing: () => forcingOf(globe.seasonal, () => climateFromGlobe(planet, globe)) });
  }
  const world = worldFor(land, radiusM);
  const solved = await dryClimateSoon(land, radiusM, planet, asked.address);
  if (!solved.ok) return solved;
  const climate = solved.value;
  const heightM = groundRelief(world, 0);
  return succeeded({ climate, heightM, system, bodyId: body.id,
    forcing: () => forcingOf(climate, () => climateOverDryGround(climate, heightM)) });
}

export function climateFrom(take: Take): Face<SeasonalClimate> {
  return { of: async (asked): Promise<Answer<SeasonalClimate>> => {
    const at = await localClimate(take, asked);
    if (!at.ok) return at;
    const { climate, heightM, forcing, globe } = at.value;
    return succeeded(climateAtDate(climate, forcing(), heightM, asked.moment, globe));
  } };
}

export function workedClimateFrom(take: Take): Face<WorkedClimate> {
  return { of: async (asked): Promise<Answer<WorkedClimate>> => {
    const at = await localClimate(take, asked);
    if (!at.ok) return at;
    const works = await take('works');
    if (!works.ok) return works;
    const built = await works.value.of(asked);
    if (!built.ok) return built;
    const { climate, heightM, system, bodyId, globe } = at.value;
    const changed = climateUnderWorks(climate, heightM, system, bodyId, built.value.light);
    if (!changed.ok) return changed;
    return succeeded(seasonAtDate(changed.value, heightM, asked.moment, changed.value === climate ? globe : undefined));
  } };
}

export function climateAtDate(climate: WorldClimate, forcing: ClimateMean, groundM: (direction: Vec3) => number, moment: Moment, globe?: Globe): SeasonalClimate {
  const { warmth } = climate.record;
  const solution = climate.solution;
  return { ...seasonAtDate(climate, groundM, moment, globe), forcing,
    ...'meanSeaLevelK' in warmth && { referenceWarmthK: warmth.meanSeaLevelK },
    meanSeaLevelK: gridOf(solution.cellsAFace).mean(solution.meanSeaLevelK),
  };
}

function seasonAtDate(climate: WorldClimate, groundM: (direction: Vec3) => number, moment: Moment, globe?: Globe): WorkedClimate {
  function atSpot<T>({ direction, cellM }: Spot, sample: (direction: Vec3) => T): Answer<T> {
    const length = len(direction);
    if (!(length > 0 && Number.isFinite(length) && cellM > 0 && Number.isFinite(cellM))) {
      return failed({ kind: 'outside-law', law: 'climate', says: 'Give a non-zero direction and a positive cell size in metres' });
    }
    return succeeded(sample(unit(direction, length)));
  }
  return {
    sky: climate.record.sky,
    groundM: spot => atSpot(spot, groundM),
    at(spot) {
      return atSpot(spot, direction => sampleClimateAt(climate, direction, groundM(direction), moment, globe && finerClimate(globe, direction)));
    },
    yearAt(spot): Answer<readonly ClimateSample[]> {
      if (spot.heightM !== undefined && !Number.isFinite(spot.heightM)) {
        return failed({ kind: 'outside-law', law: 'climate', says: 'Give a finite height in metres' });
      }
      return atSpot(spot, direction => {
        const finer = globe && finerClimate(globe, direction);
        const heightM = spot.heightM ?? groundM(direction);
        return Array.from({ length: MONTHS }, (_, month) => sampleClimateMonth(climate, direction, heightM, month, finer));
      });
    },
  };
}
