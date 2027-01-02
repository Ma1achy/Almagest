import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded } from '../../../core/result';
import { populationFromWeb } from '../../../makers/life/minds/census';
import type { Life } from '../../../makers/life/biospheres/gives';
import type { Happenings } from '../../../makers/shared/happenings/gives';
import type { MindsSummary } from '../../../makers/life/biospheres/minds';
import type { SpeciesPopulation } from '../../../makers/life/minds/yield';
import type { LiveHerds, MindNow, Minds } from '../../../makers/life/minds/gives';
import { dot, scale, sub } from '../../../core/math/vec';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { Answer, Face, PlaceAsked, Spot, Take, UniverseAsked } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { inventoryAt } from './inventory';
import { tileFrame } from './living/ground';
import { herdsAt, livedTiles, watchedSpan, type LivedTiles } from './living/herds';
import { watchOver, type Watches } from './living/told';
import { regionRecords } from './region-records';

type Calendars = BoundedMap<string, Promise<Answer<Happenings>>>;
// source: OURS, a herd looks over five watches of six hours and the tiles of a world look over the same ones; each is a reading of the whole world at another date
const KEPT_WATCHES = 8;

export function openMinds(take: Take, { seed }: UniverseAsked): Face<Minds> {
  const lived = livedTiles(), watches = new BoundedMap<string, Watches>(4), calendars: Calendars = new BoundedMap(KEPT_WATCHES);
  // source: OURS, the herds of a tile at a moment are asked for by the job, by the way of each animal and by its feet
  const sown = new BoundedMap<string, { readonly life: Life; readonly herds: Promise<Answer<LiveHerds>> }>(4);
  return { async of(asked): Promise<Answer<Minds>> {
    const life = await atPlace(take, 'life', asked);
    if (!life.ok) return life;
    const numbers = (spot: Spot, areaM2: number): Answer<MindsSummary> => Number.isFinite(areaM2) && areaM2 > 0
      ? life.value.numbers(spot, areaM2)
      : failed({ kind: 'outside-law', law: 'mind population area', says: 'Give a positive area in square metres.' });
    return succeeded({
      numbers,
      async herds() {
        const key = asked.address + '@' + asked.moment, known = sown.get(key);
        if (known?.life === life.value) return known.herds;
        const herds = tileHerds(take, seed, asked, life.value, lived, watches.getOrMake(asked.address, () => new Map()), calendars);
        sown.set(key, { life: life.value, herds });
        const made = await herds;
        if (!made.ok) sown.delete(key);
        return made;
      },
      inventory: where => inventoryAt(take, asked, life.value, where),
      census(spot, areaM2, species): Answer<readonly SpeciesPopulation[]> {
        const numbersHere = numbers(spot, areaM2);
        if (!numbersHere.ok) return numbersHere;
        const populations = numbersHere.value.populations.filter(row => row.speciesId === species);
        if (!populations.length) {
          return failed({ kind: 'nothing-there', address: asked.address, what: `population of ${species} at this place and date` });
        }
        const web = life.value.web(spot);
        return web.ok ? populationFromWeb({ ...numbersHere.value, populations }, regionRecords(web.value)) : web;
      },
      near: (): Answer<readonly MindNow[]> => failed({ kind: 'part-not-in-yet', what: 'herds without the address of a census tile' }),
    });
  } };
}

async function tileHerds(take: Take, seed: number, asked: PlaceAsked, life: Life, lived: LivedTiles, watches: Watches, calendars: Calendars): Promise<Answer<LiveHerds>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.ground) return failed({ kind: 'outside-law', law: 'live herds', says: 'Give the address of an animal census tile.' });
  const inventory = await inventoryAt(take, asked, life, parts.value.ground);
  if (!inventory.ok) return inventory;
  const [ground, waters, climate] = await Promise.all([atPlace(take, 'ground', asked), atPlace(take, 'waters', asked), atPlace(take, 'climate', asked)]);
  if (!ground.ok) return ground;
  if (!waters.ok) return waters;
  if (!climate.ok) return climate;
  const { spot, areaM2 } = inventory.value, span = watchedSpan(life, climate.value, spot, asked.moment);
  if (!span.ok) return span;
  const { galaxy, star, body } = parts.value, world = placeKey({ galaxy, star, body }), frame = tileFrame(spot.direction, ground.value.radiusM);
  const calendarAt = async (before: PlaceAsked['moment']) => {
    const key = world + '@' + before, calendar = await calendars.getOrMake(key, () => atPlace(take, 'happenings', { address: world, moment: before }));
    if (!calendar.ok) calendars.delete(key);
    return calendar;
  };
  const watched = await watchOver(calendarAt, frame, ground.value.radiusM, Math.sqrt(areaM2), span.value, watches);
  if (!watched.ok) return watched;
  const herds = herdsAt(seed, inventory.value, { life, ground: ground.value, waters: waters.value, climate: climate.value }, asked.moment, watches, lived);
  if (!herds.ok) return herds;
  const { radiusM } = ground.value, { originM, axes: [east, north] } = frame;
  return succeeded({
    movement: herds.value.movement,
    near({ direction, heightM }, reachM, most, wanted): Answer<readonly MindNow[]> {
      const by = sub(scale([...direction], radiusM + (heightM ?? 0)), originM);
      return herds.value.near(dot(by, east), dot(by, north), reachM, most, wanted);
    },
  });
}
