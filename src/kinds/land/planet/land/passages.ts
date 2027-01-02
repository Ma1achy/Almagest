import { BoundedMap } from '../../../../core/memory/cache';
import { inCell } from '../../../../core/random/chain';
import { len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import { elevation } from './ground/weathering';
import { groundFootprint } from './ground/footprint';
import type { Cave } from '../../../../engine/simulate/solid/space';
import { boundOf } from '../../../../engine/simulate/solid/geometry/shapes';
import type { Ground } from './ground/gives';
import type { Climate } from '../../../../makers/land/climate/gives';
import type { Minerals } from '../../../../makers/land/minerals/gives';
import type { Waters } from '../../../../makers/land/waters/gives';
import { OPENING_M, PASSAGE_REACH_M, boreOf, drainedFlow, passageAt, type Passage, type PlacedPassage } from '../../../../makers/land/terrain/landforms/water/channels/passage';
import type { Answer, Spot } from '../../../../universe/address/faces';
import { groundHeight, type World } from '../../../../makers/land/planet-sites/land/ground/relief';
import { CELLS, finestLevel, texelM } from '../../../../core/math/geometry/cube';

export function hollow(p: Passage): Cave & { passage: Passage } {
  const bore = boreOf(p);
  return { ...boundOf(bore), what: p.kind, stuff: p.lining, passage: p, hollows: [bore] };
}

export type PassageSteps = (...at: Parameters<NonNullable<Ground['passagesNear']>>) => Generator<void, Answer<readonly PlacedPassage[]>>;

export function openings(terrain: World,
  minerals: Minerals, water: Answer<Waters>, climate: Answer<Climate>,
  layerSteps: (d: Vector3, reachM: number, cellM: number) => Generator<void, Answer<Pick<World, 'skins' | 'reliefSites'>>>): PassageSteps {
  const cellM = 2 * PASSAGE_REACH_M;
  const level = finestLevel(terrain.radiusM);
  const finestM = texelM(terrain.radiusM, level);
  // source: OURS, the cells round some hundred visitors, each 48 m wide
  const dug = new BoundedMap<string, Answer<Passage | undefined>>(4096);
  function digAt(dir: Vector3, heightM: (d: Vector3) => number): Answer<Passage | undefined> {
    if (!water.ok) return water;
    if (!climate.ok) return climate;
    const spot: Spot = { direction: [...dir], cellM };
    const wet = water.value.at({ ...spot, mean: true });
    if (!wet.ok) return wet;
    if (wet.value.bodyKind !== 'ground-water') return succeeded(undefined);
    const rock = minerals.at(spot);
    if (!rock.ok) return rock;
    const air = climate.value.at(spot);
    if (!air.ok) return air;
    return succeeded(passageAt(spot.direction, terrain.radiusM, wet.value, rock.value, air.value, heightM));
  }
  return function* (atM, radiusM): Generator<void, Answer<readonly PlacedPassage[]>> {
    if (!water.ok) return water;
    if (!climate.ok) return climate;
    if (!(len(atM) > 0 && Number.isFinite(len(atM)) && radiusM >= 0 && radiusM < cellM * CELLS))
      return failed({ kind: 'outside-law', law: 'cave search', says: 'Use a finite position and a local radius in metres.' });
    const local = yield* layerSteps(unit(atM), radiusM + 2 * cellM, finestM);
    if (!local.ok) return local;
    const heightM = groundHeight({ ...terrain, ...local.value }, level);
    const cells = groundFootprint(terrain.radiusM, unit(atM), radiusM + cellM, cellM);
    const passages: PlacedPassage[] = [];
    function offer(passage: Passage, seed: number) {
      const cave = hollow(passage);
      if (len(sub(atM, cave.c)) <= radiusM + cave.r) passages.push({ ...passage, seed });
    }
    for (const site of local.value.reliefSites ?? []) {
      yield;
      if (len(sub(site.centre, unit(atM))) * terrain.radiusM > radiusM + cellM) continue;
      for (const part of site.parts) {
        if (part.profile !== 'flow') continue;
        const tube = drainedFlow(site.centre, terrain.radiusM, part, heightM);
        if (tube) offer(tube, part.seed);
      }
    }
    for (const { dir, tile } of cells) {
      yield;
      const passage = dug.getOrMake([tile.face, tile.level, tile.i, tile.j].join('/'), () => digAt(dir, heightM));
      if (!passage.ok) return passage;
      if (passage.value) offer(passage.value, inCell(terrain.seed, 'land', tile.face, tile.level, tile.i, tile.j));
    }
    return succeeded(passages);
  };
}

export function* roofSites(terrain: World, mid: Vector3, reachM: number, cellM: number,
  passageSteps: PassageSteps): ReturnType<PassageSteps> {
  if (cellM > OPENING_M / 4) return succeeded([]);
  const { heightM } = elevation(terrain, mid, cellM);
  return yield* passageSteps(scale(mid, terrain.radiusM + heightM), reachM + PASSAGE_REACH_M);
}
