import { failed, succeeded, type Result } from '../../../core/result';
import type { Ways } from '../../../makers/built/ways/gives';
import { regionRouteSearches, type NoWay, type RegionalWay, type WayAsk } from '../../../makers/built/settlements/routes';
import type { MoverKey } from '../../../makers/built/settlements/records';
import type { LocalPoint2, Metres, UnitDir3 } from '../../../makers/built/settlements/units';
import { localToSphereDir, sphereDirToLocal, type WorldCivilisation } from '../../../makers/built/settlements/world';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { answerWords } from './face-fault';

const moverId: Partial<Record<MoverKey, string>> = { foot: 'walker', cart: 'wheeled', lorry: 'wheeled', ship: 'ship' };

async function readWay(ways: Answer<Ways>, { from, to, by, on }: WayAsk, centre: UnitDir3, radiusM: Metres):
Promise<Result<RegionalWay, NoWay>> {
  if (!ways.ok) return failed({ kind: 'no-way', why: answerWords(ways.error), fault: ways.error });
  const mover = moverId[by];
  if (!mover) return failed({ kind: 'no-way', why: 'Finding a way for ' + by + ' is not in yet' });
  const direction = ([eastM, northM]: LocalPoint2): [number, number, number] =>
    [...localToSphereDir(centre, eastM, northM, radiusM)];
  const route = await ways.value.between({ from: direction(from), to: direction(to), mover, layer: on === 'water' ? 'water' : 'ground' });
  if (!route.ok) return failed({ kind: 'no-way', why: answerWords(route.error), fault: route.error });
  const points = route.value.knots.map(({ dir }): LocalPoint2 => {
    const [eastM, northM] = sphereDirToLocal(centre, dir, radiusM);
    return [eastM, northM];
  });
  return succeeded({ points, waySurvey: route.value });
}

export async function worldRoutes(take: Take, asked: PlaceAsked, world: WorldCivilisation): Promise<WorldCivilisation> {
  if (!world.snapshot.alive || !world.regions.some(region => region.settlements.sites.length > 1)) return world;
  const ways = await atPlace(take, 'ways', asked);
  const regions = await Promise.all(world.regions.map(async region => {
    const searches = regionRouteSearches(region.grid, region.settlements, world.snapshot);
    let next = searches.next();
    while (!next.done) next = searches.next(await readWay(ways, next.value, region.centreDir, world.causes.radiusM));
    return { ...region, routes: next.value };
  }));
  return { ...world, regions };
}
