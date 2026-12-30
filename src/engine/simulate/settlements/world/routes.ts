import { occupiedRegion, surveyedRegion } from '../../../../makers/built/settlements/siting/abandonment';
import { nextTurn } from '../../../../core/workers/turn';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Ways } from '../../../../makers/built/ways/gives';
import { regionRouteSearches, type NoWay, type RegionalWay, type WayAsk } from '../../../../makers/built/settlements/routes';
import type { MoverKey } from '../../../../makers/built/settlements/records';
import { gridCellOf, type RegionGrid } from '../../../../makers/built/settlements/siting/terrain';
import type { LocalPoint2, Metres, UnitDir3 } from '../../../../makers/built/settlements/units';
import { localToSphereDir, sphereDirToLocal, withApproaches, type WorldCivilisation, type WorldRegionPatch } from '../../../../makers/built/settlements/world';
import type { Answer, Faces, PlaceAsked, Take } from '../../../../universe/address/faces';
import { atPlace } from '../../../run/fields/addressed';
import { roadbed, waterway } from '../roadbed';
import { answerWords } from '../face-fault';

type Ground = Extract<Awaited<ReturnType<Faces['ground']['of']>>, { readonly ok: true }>['value'];
type Substances = Extract<Awaited<ReturnType<Faces['substances']['of']>>, { readonly ok: true }>['value'];
type Waters = Extract<Awaited<ReturnType<Faces['waters']['of']>>, { readonly ok: true }>['value'];

const moverId: Partial<Record<MoverKey, string>> = {
  foot: 'walker', cart: 'wheeled', lorry: 'wheeled', train: 'wheeled',
  ship: 'boat', sail: 'boat', barge: 'boat',
};

interface RouteContext {
  readonly ways: Answer<Ways>;
  readonly ground: () => Promise<Answer<Ground>>;
  readonly substances: () => Promise<Answer<Substances>>;
  readonly waters: () => Promise<Answer<Waters>>;
  readonly foundWays: Map<string, Awaited<ReturnType<Ways['between']>>>;
}

function gridComponents(grid: RegionGrid): Int32Array {
  const { size, isSea } = grid;
  const total = size * size;
  const comp = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let nextId = 0;
  for (let start = 0; start < total; start++) {
    if (comp[start] !== -1) continue;
    const targetSea = Boolean(isSea[start]);
    const id = nextId++;
    comp[start] = id;
    let head = 0, tail = 0;
    queue[tail++] = start;
    while (head < tail) {
      const idx = queue[head++]!;
      const x = idx % size, y = (idx - x) / size;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= size) continue;
          const nIdx = ny * size + nx;
          if (comp[nIdx] !== -1 || Boolean(isSea[nIdx]) !== targetSea) continue;
          comp[nIdx] = id;
          queue[tail++] = nIdx;
        }
      }
    }
  }
  return comp;
}

async function readWay(ctx: RouteContext, { from, to, by, on, widthM, kind }: WayAsk, grid: RegionGrid, components: Int32Array, centre: UnitDir3, radiusM: Metres):
Promise<Result<RegionalWay, NoWay>> {
  if (!ctx.ways.ok) return failed({ kind: 'no-way', why: answerWords(ctx.ways.error), fault: ctx.ways.error });
  const mover = moverId[by];
  if (!mover) return failed({ kind: 'no-way', why: 'Finding a way for ' + by + ' is not in yet' });
  if (on === 'land' || kind === 'ship-lane') {
    const wantSea = kind === 'ship-lane';
    const fromCell = gridCellOf(grid, from[0], from[1]);
    const toCell = gridCellOf(grid, to[0], to[1]);
    if (Boolean(grid.isSea[fromCell]) !== wantSea || Boolean(grid.isSea[toCell]) !== wantSea || components[fromCell] !== components[toCell]) {
      return failed({ kind: 'no-way', why: wantSea ? 'no continuous sea between these harbours' : 'no continuous land between these settlements' });
    }
  }
  const direction = ([eastM, northM]: LocalPoint2): [number, number, number] =>
    [...localToSphereDir(centre, eastM, northM, radiusM)];
  const layer = on === 'water' ? 'water' : 'ground';
  const fromDir = direction(from), toDir = direction(to);
  const routeKey = `${mover}/${layer}/${fromDir.join(',')}>${toDir.join(',')}`;
  let route = ctx.foundWays.get(routeKey);
  if (!route) {
    route = await ctx.ways.value.between({ from: fromDir, to: toDir, mover, layer });
    ctx.foundWays.set(routeKey, route);
  }
  if (!route.ok) return failed({ kind: 'no-way', why: answerWords(route.error), fault: route.error });
  const points = route.value.knots.map(({ dir }): LocalPoint2 => {
    const [eastM, northM] = sphereDirToLocal(centre, dir, radiusM);
    return [eastM, northM];
  });
  const measured = { points, waySurvey: route.value };
  if (on === 'water') {
    const water = await ctx.waters();
    if (!water.ok) return succeeded(measured);
    const limits = waterway(water.value, route.value);
    return limits.ok ? succeeded({ ...measured, vehicleSurvey: limits.value })
      : failed({ kind: 'no-way', why: answerWords(limits.error), fault: limits.error });
  }
  if (by === 'foot') return succeeded(measured);
  const ground = await ctx.ground();
  if (!ground.ok) return failed({ kind: 'no-way', why: answerWords(ground.error), fault: ground.error });
  const matter = await ctx.substances();
  const limits = roadbed(ground.value, route.value, {
    substances: matter.ok ? matter.value : undefined,
    widthM,
    rail: kind === 'rail',
  });
  if (!limits.ok) return failed({ kind: 'no-way', why: answerWords(limits.error), fault: limits.error });
  return succeeded({ ...measured, vehicleSurvey: limits.value });
}

export function routedRegions(take: Take, place: PlaceAsked, world: WorldCivilisation) {
  const before = world.regions.find(region => region.settlements.beforeAbandonment)?.settlements.beforeAbandonment;
  const snapshot = before ?? world.snapshot;
  const asked = { ...place, moment: snapshot.moment };
  let context: Promise<RouteContext> | undefined;
  async function openContext(): Promise<RouteContext> {
    const ways = await atPlace(take, 'ways', asked);
    let ground: Promise<Answer<Ground>> | undefined;
    let substances: Promise<Answer<Substances>> | undefined;
    let waters: Promise<Answer<Waters>> | undefined;
    return {
      ways,
      ground: () => ground ??= atPlace(take, 'ground', asked),
      substances: () => substances ??= atPlace(take, 'substances', asked),
      waters: () => waters ??= atPlace(take, 'waters', asked),
      foundWays: new Map(),
    };
  }

  async function route(region: WorldRegionPatch): Promise<WorldRegionPatch> {
    const { settlements } = region;
    const occupied = occupiedRegion(settlements);
    if (!snapshot.alive || occupied.sites.length < 2) return region;
    const ctx = await (context ??= openContext());
    const components = gridComponents(region.grid);
    const searches = regionRouteSearches(region.grid, occupied, snapshot);
    let next = searches.next();
    while (!next.done) {
      await nextTurn();
      next = searches.next(await readWay(ctx, next.value, region.grid, components, region.centreDir, world.causes.radiusM));
    }
    const routed = withApproaches(occupied, next.value);
    const routes = before ? { formerRoutes: next.value } : { routes: next.value };
    return { ...region, ...routes, settlements: surveyedRegion(settlements, routed.sites) };
  }

  const pending = new Map<WorldRegionPatch, Promise<WorldRegionPatch>>();
  const read = (region: WorldRegionPatch) => {
    const known = pending.get(region);
    if (known) return known;
    const started = route(region);
    pending.set(region, started);
    return started;
  };

  return async (only?: WorldRegionPatch): Promise<WorldCivilisation> => {
    if (only) {
      const surveyed = await read(only);
      return { ...world, regions: world.regions.map(region => region === only ? surveyed : region) };
    }
    const regions: WorldRegionPatch[] = [];
    for (const region of world.regions) regions.push(await read(region));
    return { ...world, regions };
  };
}

export function worldRoutes(take: Take, place: PlaceAsked, world: WorldCivilisation): Promise<WorldCivilisation> {
  return routedRegions(take, place, world)();
}
