import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { cellSideM, baseLevel, placer, type Grounds } from '../../engine/simulate/life/census/placer';
import { censusOfWeb } from '../../engine/simulate/life/census/index';
import { airOf, aloftCensus } from '../../engine/simulate/life/census/aloft';
import { rockCensus } from '../../engine/simulate/life/census/rock';
import { crowdsOf, onesOf, type CrowdedCell, type One, type Taken } from '../../engine/simulate/life/census/ones';
import type { CensusAt } from '../../engine/simulate/life/census/form';
import { cellLevel } from '../../engine/run/things/ground/strewn';
import { faceOf } from '../../core/math/geometry/cube';
import type { SphereCell } from '../../makers/life/biospheres/fields';
import { seasonAt } from '../../makers/life/biospheres/habitat/world';
import { planetOf } from '../deep-field/dated-surface';
import type { Changes } from '../../names/change/gives';
import type { Answer, AnswerFault, Face, Spot, Take, UniverseAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { worldSeed } from '../../universe/systems/record';
import { read, YEAR_S, type Moment } from '../../universe/time/clock';
import type { Vec3 } from '../../core/physics/frames/coordinates';

export const TAKEN = '@life-web.taken';

export interface Crowds {
  readonly radiusM: number;
  readonly baseLevel: number;
  cellAt(spot: Spot): SphereCell;
  census(spot: Spot): Answer<CensusAt>;
  cell(cell: SphereCell): Answer<CrowdedCell>;
  ones(cell: SphereCell, leastHeightM: number, most: number): Answer<{ readonly ones: readonly One[]; readonly left: number }>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly crowds: Face<Crowds> }
}

export function takenOf({ records }: Changes): Answer<readonly Taken[]> {
  const taken: Taken[] = [];
  for (const record of records) {
    if (record.field !== TAKEN) continue;
    const since = read(record.since);
    if (!since.ok) return failed({ kind: 'outside-law', law: TAKEN, says: since.error.message });
    if (typeof record.value !== 'string' || !record.value.includes('@')) return failed({ kind: 'outside-law', law: TAKEN, says: 'Give the id of one thing from life ones' });
    taken.push({ id: record.value, since: since.value });
  }
  return succeeded(taken);
}

export function crowdsOver(grounds: Grounds, date: Moment, taken: readonly Taken[]): Crowds {
  const place = placer(grounds);
  return {
    radiusM: grounds.radiusM,
    baseLevel: baseLevel(grounds.radiusM),
    cellAt({ direction, cellM }) {
      const level = cellLevel(grounds.radiusM, cellM), { face, u, v } = faceOf([...direction]), side = 2 ** level;
      return { face, level, i: Math.min(side - 1, Math.floor((u + 1) / 2 * side)), j: Math.min(side - 1, Math.floor((v + 1) / 2 * side)) };
    },
    census: ({ direction }) => grounds.census(direction, date),
    cell: cell => crowdsOf(grounds, place, cell, date, taken),
    ones: (cell, leastHeightM, most) => onesOf(grounds, place, cell, date, leastHeightM, most, taken),
  };
}

export function openCrowds(take: Take, { how }: UniverseAsked): Face<Crowds> {
  return {
    async of(asked): Promise<Answer<Crowds>> {
      const parts = placeParts(asked.address);
      if (!parts.ok || !parts.value.star || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for crowds of life' });
      const address = placeKey({ galaxy: parts.value.galaxy, star: parts.value.star, body: parts.value.body }), on = { ...asked, address };
      const aged = await atPlace(take, 'ages', on);
      if (!aged.ok) return aged;
      const { body, system, phase } = aged.value;
      if (!body || body.kind === 'star' || !system || phase === 'gone' || phase === 'not yet') return failed({ kind: 'nothing-there', address, what: 'a world at this date' });
      const kept = await atPlace(take, 'changes', on);
      if (!kept.ok) return kept;
      const taken = takenOf(kept.value);
      if (!taken.ok) return taken;
      const planet = planetOf(system.system, body, asked.moment);
      if (!planet) return failed({ kind: 'part-not-in-yet', what: 'the inside or past of this world' });
      const radiusM = body.radius, seed = worldSeed(system.system, body);
      const imagined = how.imagined > 0 && body.carries?.imagined !== undefined;
      const same = (census: CensusAt): Grounds => ({ seed, radiusM, census: () => succeeded(census) });
      if (planet.giant) return succeeded(crowdsOver(same(aloftCensus(airOf(planet, body.id), how.imagined > 0)), asked.moment, taken.value));
      if (planet.pressure <= 0) {
        const ground = await atPlace(take, 'ground', on);
        if (!ground.ok) return ground;
        const heat = (ground.value as { heatAt?(spot: Spot): Answer<number> }).heatAt;
        if (!heat) return failed({ kind: 'part-not-in-yet', what: 'heat from the ground for life in rock' });
        const within = heat({ direction: [1, 0, 0], cellM: 1e5 });
        if (!within.ok) return within;
        const census = rockCensus({ surfaceK: planet.warmth, heatWm2: within.value, radiusM, icy: planet.warmth < 200 }, imagined);
        return succeeded(crowdsOver(same(census), asked.moment, taken.value));
      }
      const living = await atPlace(take, 'life', on);
      if (!living.ok) return living;
      const year = planet.sky?.yearS ?? YEAR_S, { yearPhase } = seasonAt(asked.moment, year), cellM = cellSideM(radiusM, baseLevel(radiusM));
      const grounds: Grounds = {
        seed, radiusM,
        census(dir: Vec3): Answer<CensusAt> {
          const web = living.value.web({ direction: dir, cellM });
          return web.ok ? succeeded(censusOfWeb(web.value, yearPhase)) : web as { ok: false; error: AnswerFault };
        },
      };
      return succeeded(crowdsOver(grounds, asked.moment, taken.value));
    },
  };
}
