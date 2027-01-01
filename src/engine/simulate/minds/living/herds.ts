import { BoundedMap } from '../../../../core/memory/cache';
import { byName } from '../../../../core/random/chain';
import { failed, succeeded } from '../../../../core/result';
import type { Climate } from '../../../../makers/land/climate/gives';
import type { Waters } from '../../../../makers/land/waters/gives';
import { hourAngleAt } from '../../../../makers/land/weather/sun';
import type { Life } from '../../../../makers/life/biospheres/gives';
import { MindRegion, type BeingId, type PlaceClimate } from '../../../../makers/life/minds';
import { populationFromWeb } from '../../../../makers/life/minds/census';
import type { SpeciesPopulation } from '../../../../makers/life/minds/yield';
import type { MindMovement, MindNow, Wanted } from '../../../../makers/life/minds/gives';
import { memberAddress, type AnimalInventory } from '../../../../makers/life/minds/inventory';
import type { Answer } from '../../../../universe/address/faces';
import { SECOND, type Moment } from '../../../../universe/time/clock';
import { regionRecords } from '../region-records';
import { herdGround, tileFrame, type HerdLand } from './ground';
import { happeningsOf, type Watches } from './told';
import { BLOCK_S, trackOf } from './track';
import { herdWays } from './ways';

export interface HerdPlace { readonly life: Life; readonly ground: HerdLand; readonly waters: Waters; readonly climate: Climate }

// source: ESTIMATE, animals under a hand's breadth, or more than some hundreds of a kind to a tile, are not told one by one
const LEAST_TALL_M = 0.05, MOST_OF_A_KIND = 400;

// source: minds/record.ts gives the rain of a storm for a day of twenty-four hours, however long the world's own day
const DAY_S = 86400;

const steps = (s: number) => BigInt(Math.round(s * 1024)) * SECOND / 1024n;
const within = (at: Moment, of: Moment) => ((at % of) + of) % of;

function calendarAt({ sky }: Climate, direction: AnimalInventory['spot']['direction'], moment: Moment) {
  const dayS = sky.locked ? DAY_S : 1 / Math.abs(1 / sky.spinS - sky.spinWay / sky.yearS);
  const daySteps = steps(dayS), yearSteps = steps(sky.yearS);
  // source: makers/land/weather/sun.ts, the hour angle is nought at noon; the day of a herd begins at midnight
  const turn = hourAngleAt({ sky }, direction, moment) / (2 * Math.PI) + 0.5;
  return { daySteps, yearSteps, shift: steps((turn - Math.floor(turn)) * dayS) - within(moment, daySteps) };
}

export interface Herds {
  near(xM: number, yM: number, radiusM: number, most: number, wanted?: Wanted): Answer<readonly MindNow[]>;
  movement(address: string): Answer<MindMovement>;
}

export function watchedSpan(life: Life, climate: Climate, spot: AnimalInventory['spot'], moment: Moment) {
  const web = life.web(spot);
  if (!web.ok) return web;
  const { daySteps } = calendarAt(climate, spot.direction, moment), parts = Math.min(...[...regionRecords(web.value).values()].map(({ cycle }) => cycle.windowsPerDay));
  const window = Number.isFinite(parts) ? daySteps / BigInt(parts) : 0n, block = BigInt(2 * BLOCK_S) * SECOND;
  // source: makers/life/minds/day/window.ts, a plan begins where the plan before it ended
  return succeeded({ from: moment - block - 2n * window, to: moment + block + window });
}

interface Lived { readonly told: ReturnType<typeof happeningsOf>; readonly region: MindRegion; readonly land: ReturnType<typeof herdGround> }
export type LivedTiles = BoundedMap<string, Lived>;
export const livedTiles = (): LivedTiles => new BoundedMap(4);

export function herdsAt(seed: number, inventory: AnimalInventory, { life, ground, waters, climate }: HerdPlace, moment: Moment, watches: Watches, lived: LivedTiles = livedTiles()): Answer<Herds> {
  const { spot, areaM2 } = inventory, web = life.web(spot);
  if (!web.ok) return web;
  const { dry } = web.value.place, records = regionRecords(web.value);
  if (!dry) return failed({ kind: 'nothing-there', address: inventory.address, what: 'dry land for herds' });
  const populations = inventory.populations.filter(({ speciesId, count }) => {
    const record = records.get(speciesId);
    return count > 0 && record && record.body.shoulderM >= LEAST_TALL_M && count <= MOST_OF_A_KIND;
  });
  const counted = populationFromWeb({ moment, areaM2, populations }, records);
  if (!counted.ok) return counted;

  const { daySteps, yearSteps, shift } = calendarAt(climate, spot.direction, moment), local = (at: Moment) => at + shift;
  const open = (): Answer<Lived> => {
    const monthly = (list: readonly number[], at: Moment) => list[Math.min(list.length - 1, Math.floor(Number(within(at - shift, yearSteps)) / Number(yearSteps) * list.length))]!;
    const weather: PlaceClimate = { daySteps, yearSteps, at: (_x, _y, at) => ({
      kelvin: 273.15 + monthly(dry.monthlyWarmthC, at), rainMmPerDay: monthly(dry.monthlyRainMm, at) * 12 * DAY_S / climate.sky.yearS,
      daylightShare: 0.5, yieldKgCm2Yr: web.value.matter.fixed.C / 1000,
    }) };
    const land = herdGround(ground, waters, tileFrame(spot.direction, ground.radiusM), Math.sqrt(areaM2));
    const told = happeningsOf(watches, shift), opened = MindRegion.open({ universeSeed: seed, regionAddress: inventory.address, populations: counted.value,
      faces: { climate: weather, ground: land.place, ways: herdWays(land.place), happenings: told.face } });
    return opened.ok ? succeeded({ region: opened.value, land, told })
      : failed({ kind: 'outside-law', law: 'days of herds', says: `A year of ${opened.error.days} days is too short to plan herds in.` });
  };
  const key = [inventory.address, web.value.stage, ...counted.value.map(({ record, groupCount, capacityTotal }) => `${record.id}:${groupCount}:${capacityTotal}`)].join(' '), known = lived.get(key), made = known ? succeeded(known) : open();
  if (!made.ok) return made;
  const { region, land, told } = made.value;

  const living = new Map<string, BeingId>();
  const placesOf = (population: SpeciesPopulation) => region.plannedPlacesAt(local(moment), [population]).map(({ id, positionM: [xM, yM], shoulderHeightM }) => {
    const address = memberAddress(inventory.address, id, id.groupIndex, id.slotIndex);
    living.set(address, id);
    return { address, id, xM, yM, tallM: shoulderHeightM };
  });
  // source: OURS, a day is planned only for the kinds that are asked about; most kinds of a tile have no body yet
  const planned = new Map<string, ReturnType<typeof placesOf>>();
  const placesWith = (of: (species: string) => boolean) => counted.value.filter(({ record }) => of(record.id)).flatMap(population => {
    const places = planned.get(population.record.id) ?? placesOf(population);
    planned.set(population.record.id, places);
    return places;
  });
  lived.set(key, made.value);
  const numberOf = (id: BeingId) => byName(seed, 'individual', id.key) >>> 0, now = (id: BeingId) => region.beingAt(id, local(moment));
  return succeeded({
    near(x, y, radiusM, most, wanted) {
      const found: MindNow[] = [], nearest = placesWith(wanted?.of ?? (() => true)).map(({ address, id, xM, yM, tallM }) => ({ address, id, tallM, awayM: Math.hypot(xM - x, yM - y) }))
      .filter(({ awayM }) => awayM <= radiusM).sort((a, b) => a.awayM / a.tallM - b.awayM / b.tallM || (a.address < b.address ? -1 : 1));
      for (const { address, id } of nearest) {
        if (found.length === most) break;
        const being = now(id);
        if (being) found.push({ address, individual: numberOf(id), species: being.record.id, atM: [...being.positionM] as const, doing: being.activity, why: being.reason });
      }
      const fault = land.fault ?? told.fault;
      return fault ? failed(fault) : succeeded(found);
    },
    movement(address): Answer<MindMovement> {
      if (!living.has(address)) placesWith(() => true);
      const id = living.get(address), being = id && now(id);
      if (!being) return failed({ kind: 'nothing-there', address, what: 'an animal alive at this date' });
      const way = trackOf(being, moment, numberOf(id), at => region.beingAt(id, local(at)));
      if (land.fault ?? told.fault) return failed((land.fault ?? told.fault)!);
      return succeeded({ way, individual: { species: being.record.id, individual: numberOf(id), ageShare: Math.min(1, being.ageYears / being.record.cycle.maxAgeYears), spot } });
    },
  });
}
