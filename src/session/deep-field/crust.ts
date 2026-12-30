import { eastNorth } from '../../core/physics/frames/stand';
import { add, len, scale, sub, unit, type Vector3 } from '../../core/math/vec';
import { BoundedMap } from '../../core/memory/cache';
import { failed, succeeded, type Result } from '../../core/result';
import type { InsideProfile } from '../../makers/cosmos/interiors/records';
import { pastRefusal } from '../../makers/cosmos/interiors/past/face';
import type { WorldState } from '../../makers/cosmos/interiors/past/record';
import { surfacePast } from '../../makers/cosmos/interiors/past/surface';
import { isSmallBody } from '../../makers/cosmos/small-bodies/population';
import { crustOf, plateNode, plateVelocityMmYr, VENT_ROW, type Crust as CrustGrid } from '../../makers/land/planet-sites/living/crust';
import type { Crust, CrustPlace, PlateEdge } from '../../makers/land/planet-sites/living/gives';
import { livingPlanet } from '../../makers/land/planet-sites/living/of-body';
import { held } from '../../makers/land/planet-sites/living/ground/relief';
import { geologySoon } from '../../makers/land/terrain/geology';
import type { Answer, AnswerFault, Faces, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../universe/address/place-key';
import type { Body, StarSystem } from '../../universe/systems/record';
import { YEAR_S } from '../../universe/time/clock';
import { landAtDate } from '../star-systems/terrain';
import { bodyAsked } from './body';
import { crustSurface } from './surface';
import { globeSoon } from './globe';

export async function groundFromInterior(address: PlaceKey, system: StarSystem, body: Body, inside: InsideProfile, dated?: WorldState): Promise<Result<CrustGrid, AnswerFault>> {
  if (inside.bodyClass !== 'rocky' && inside.bodyClass !== 'icy') {
    return failed({ kind: 'nothing-there', address, what: 'solid crust' });
  }
  if (isSmallBody(body)) return failed({ kind: 'nothing-there', address, what: 'a planetary crust on this small body' });
  const planet = livingPlanet(system, body, inside, dated);
  if (!planet.tectonics) return failed({ kind: 'part-not-in-yet', what: 'interior-driven geology for this design' });
  const crust = held(planet, inside.shape.meanRadiusM)?.crust;
  if (crust) return succeeded(crust);
  const ready = await geologySoon();
  if (!ready.ok) return failed({ kind: 'not-loaded', face: 'crust', why: ready.error.message });
  return succeeded(crustOf(planet, inside.shape.meanRadiusM));
}

const edges: readonly PlateEdge[] = ['none', 'spreading', 'meeting', 'sliding'];
const millimetresPerYearToMetresPerSecond = 1e-3 / YEAR_S;

function crustSampler(crust: CrustGrid, radiusM: number): Crust {
  return { at: ({ direction, cellM }): Result<CrustPlace, AnswerFault> => {
    const length = len(direction);
    if (!(length > 0 && Number.isFinite(length) && cellM > 0 && Number.isFinite(cellM))) {
      return failed({ kind: 'outside-law', law: 'crust', says: 'Use a finite direction and a positive cell size in metres' });
    }
    const up = unit(direction, length);
    const center = plateNode(crust.n, up);
    const [east, north] = eastNorth(up);
    // source: two-point Gauss–Legendre quadrature for the mean over a square cell in the tangent plane.
    const offset = cellM / (2 * Math.sqrt(3) * radiusM);
    const probes = [-offset, offset].flatMap(x => [-offset, offset].map(y => unit(add(add(up, east, x), north, y))));
    const nodes = probes.map(probe => plateNode(crust.n, probe));
    const heatWm2 = nodes.reduce((sum, node) => sum + crust.heat[node]!, 0) / nodes.length;
    const drift = probes.reduce<Vector3>((sum, probe) => add(sum, plateVelocityMmYr(crust, radiusM, probe)), [0, 0, 0]);
    let nearVent = false;
    for (let row = 0; row < crust.vents.length; row += VENT_ROW) {
      const radius = crust.vents[row + 6]!;
      if (crust.vents[row + 5] === 3 || radius < cellM / 2) continue;
      const vent = [crust.vents[row]!, crust.vents[row + 1]!, crust.vents[row + 2]!] as const;
      if (len(sub(up, vent)) * radiusM <= radius + cellM / 2) {
        nearVent = true;
        break;
      }
    }
    const floorAge = crust.floorAge[center]!;
    return succeeded({
      edge: edges[crust.edge[center]!]!, edgeM: crust.edgeKm[center]! * 1000, heatWm2,
      crustMyr: floorAge < 0 ? crust.built[center]! : floorAge, continental: floorAge < 0,
      driftMS: scale(drift, millimetresPerYearToMetresPerSecond / probes.length), nearVent,
    });
  } };
}

export function crustFrom(take: Take): Faces['crust'] {
  // source: globeOf keeps two world maps in makers/land/planet-sites/living/ground/relief.ts
  const kept = new BoundedMap<string, Promise<Answer<Crust>>>(2);
  function of(asked: PlaceAsked) {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.star || !parts.value.body) {
      return Promise.resolve(failed({ kind: 'nothing-there', address: asked.address, what: 'body with a crust' }));
    }
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body });
    const key = `${address}@${asked.moment}`;
    const pending = kept.getOrMake(key, () => open({ ...asked, address }).then(answer => {
      if (!answer.ok && kept.peek(key) === pending) kept.delete(key);
      return answer;
    }));
    return pending;
  }
  async function open(asked: PlaceAsked): Promise<Answer<Crust>> {
    const at = await bodyAsked(take, asked);
    if (!at.ok) return at;
    const { system, body } = at.value;
    const interior = await take('interior');
    if (!interior.ok) return interior;
    const inside = await interior.value.of(asked);
    if (!inside.ok) return inside;
    if (isSmallBody(body)) {
      const recipe = crustSurface(system, body, inside.value);
      const surface = recipe && { ...recipe, land: landAtDate(recipe.land, asked.moment) };
      const absent = failed({ kind: 'nothing-there', address: asked.address, what: 'a planetary crust on this small body' });
      return succeeded({ surface, at: () => absent });
    }
    if (inside.value.bodyClass !== 'rocky' && inside.value.bodyClass !== 'icy') {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'solid crust' });
    }
    const history = await take('worldPast');
    if (!history.ok) return history;
    const world = await history.value.of(asked);
    if (!world.ok) return world;
    const dated = surfacePast(world.value, asked.moment);
    if (!dated.ok) return failed(pastRefusal(dated.error, asked.address));
    const recipe = crustSurface(system, body, inside.value, dated.value);
    const surface = recipe && { ...recipe, land: landAtDate(recipe.land, asked.moment) };
    const planet = surface?.planet;
    if (planet && !planet.tectonics) {
      const absent = failed({ kind: 'part-not-in-yet', what: 'interior-driven geology for this design' });
      return succeeded({ surface, at: () => absent });
    }
    if (surface?.land.planet && planet?.tectonics) {
      const globe = await globeSoon(planet, surface.radiusM);
      if (!globe.ok) return globe;
      const grid = globe.value.crust;
      if (!grid) return failed({ kind: 'part-not-in-yet', what: 'a plate grid for this surface' });
      return succeeded({ ...crustSampler(grid, surface.radiusM), surface, grid });
    }
    const crust = await groundFromInterior(asked.address, system, body, inside.value, dated.value.now);
    if (!crust.ok) return crust;
    return succeeded({ ...crustSampler(crust.value, inside.value.shape.meanRadiusM), surface, grid: crust.value });
  }
  return { of };
}
