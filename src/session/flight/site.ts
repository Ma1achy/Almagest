import { figureRiseM } from '../../makers/land/planet-sites/land/ground/datum-radius';
import { failed, succeeded } from '../../core/result';
import { unit } from '../../core/math/vec';
import { atPlace } from '../../engine/run/fields/addressed';
import { localToSphereDir } from '../../makers/built/settlements/world';
import { texelM, finestLevel } from '../../core/math/geometry/cube';
import { tileSpot } from '../../universe/address/tile-spot';
import { spotRead } from '../surface/spots';
import type { Answer, PlaceAsked, Spot, Take, UniverseAsked } from '../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../universe/address/place-key';

export interface AddressSite {
  readonly spot: Spot;
  readonly sizeM: number;
  readonly reliefM: number;
  readonly figureRiseM: number;
}

async function spotAt(take: Take, asked: PlaceAsked, parts: PlaceParts, radiusM: number): Promise<Answer<{ spot: Spot; sizeM: number }>> {
  const { ground, thing } = parts;
  const onBody = { ...asked, address: placeKey({ ...parts, ground: undefined, thing: undefined }) };
  const at = (spot: Spot, sizeM = spot.cellM) => succeeded({ spot, sizeM });
  const direction = (where: Readonly<Spot['direction']>, cellM: number) => at({ direction: [...where], cellM });
  const absent = (): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what: thing ?? 'ground tile' });
  if (thing?.includes('/bldg/')) {
    const building = await atPlace(take, 'buildings', asked);
    if (!building.ok) return building;
    const { plot, site } = building.value;
    if (!site) return failed({ kind: 'part-not-in-yet', what: 'the position of ' + asked.address });
    return direction(localToSphereDir(site.centreDir, ...plot.centre, radiusM), Math.sqrt(plot.areaM2));
  }
  if (thing?.includes('/work/')) {
    const work = await atPlace(take, 'town-works', asked);
    if (!work.ok) return work;
    const { site } = work.value;
    return direction(site.centreDir, site.radiusM);
  }
  if (thing?.startsWith('region/') || thing?.startsWith('town:')) {
    const peoples = await atPlace(take, 'peoples', onBody);
    if (!peoples.ok) return peoples;
    if (thing.includes('/settlement/') && peoples.value.town) {
      const survey = await peoples.value.town(asked.address);
      if (!survey.ok) return survey;
      const { centreDir, town, directionAt } = survey.value;
      return direction(directionAt(centreDir, ...town.centre, radiusM), town.radiusM);
    }
    const world = await peoples.value.world?.();
    if (!world) return failed({ kind: 'part-not-in-yet', what: 'regions and settlements on ' + onBody.address });
    if (!world.ok) return world;
    for (const region of world.value.regions) {
      if (region.regionAddress === asked.address) return direction(region.centreDir, region.angularRadiusRad * radiusM);
      const town = region.settlements.sites.find(site => `town:${site.siteSeed}` === thing);
      if (town) return direction(localToSphereDir(region.centreDir, ...town.centre, radiusM), town.urbanRadiusM);
    }
    return absent();
  }
  if (!ground) return absent();
  const tile = tileSpot(ground, radiusM);
  if (!tile.ok) return tile;
  if (!thing) return at(tile.value);
  if (thing.startsWith('storm:')) {
    const weather = await atPlace(take, 'weather', onBody);
    if (!weather.ok) return weather;
    const storm = weather.value.storms?.find(storm => `storm:${storm.id}` === thing);
    return storm ? direction(storm.centerDir, storm.radiusM) : absent();
  }
  const facts = await atPlace(take, 'facts', asked);
  if (facts.ok) return at(tile.value);
  if (facts.error.kind !== 'part-not-in-yet') return facts;
  const things = await atPlace(take, 'things', asked);
  if (!things.ok) return things;
  const local = things.value.near(tile.value, tile.value.cellM, 1);
  if (!local.ok) return local;
  const found = local.value.find(item => item.address === asked.address);
  return found ? direction(unit(found.atM), found.heightM) : absent();
}

export async function addressSite(take: Take, asked: PlaceAsked, parts: PlaceParts, radiusM: number, direction?: Readonly<Spot['direction']>): Promise<Answer<AddressSite>> {
  const found = direction ? spotUnder(direction, radiusM) : await spotAt(take, asked, parts, radiusM);
  return found.ok ? siteHigh(take, asked, parts, radiusM, found.value) : found;
}

export interface SiteSoon extends Omit<AddressSite, 'reliefM' | 'figureRiseM'> { readonly exact: () => Promise<Answer<AddressSite>> }
export async function siteSoon(take: Take, universe: UniverseAsked, asked: PlaceAsked, parts: PlaceParts, radiusM: number, direction?: Readonly<Spot['direction']>): Promise<Answer<SiteSoon>> {
  const found = direction ? spotUnder(direction, radiusM) : await spotAt(take, asked, parts, radiusM);
  return found.ok ? succeeded({ ...found.value, exact: () => siteHigh(take, asked, parts, radiusM, found.value, universe) }) : found;
}

const spotUnder = (direction: Readonly<Spot['direction']>, radiusM: number) =>
  succeeded({ spot: { direction: [...direction] as Spot['direction'], cellM: texelM(radiusM, finestLevel(radiusM)) }, sizeM: 0 });

async function siteHigh(take: Take, asked: PlaceAsked, parts: PlaceParts, radiusM: number, found: Omit<AddressSite, 'reliefM' | 'figureRiseM'>, universe?: UniverseAsked): Promise<Answer<AddressSite>> {
  const high = await spotRead('high', take, universe, { ...asked, address: placeKey({ ...parts, ground: undefined, thing: undefined }) }, found.spot);
  return high.ok ? succeeded({ ...found, reliefM: high.value.reliefM, figureRiseM: figureRiseM(high.value.datum, radiusM, found.spot.direction) }) : high;
}
