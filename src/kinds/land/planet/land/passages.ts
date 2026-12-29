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
import { OPENING_M, PASSAGE_REACH_M, boreOf, passageAt, type Passage, type PlacedPassage } from '../../../../makers/land/terrain/landforms/water/channels/passage';
import type { Answer, Spot } from '../../../../universe/address/faces';
import { groundHeight, type World } from '../../../../makers/land/planet-sites/land/ground/relief';
import { CELLS, finestLevel } from '../../../../core/math/geometry/cube';

export function hollow(p: Passage): Cave {
  const bore = boreOf(p);
  return { ...boundOf(bore), what: p.kind, hollows: [bore] };
}

export function openings(terrain: World,
  minerals: Minerals, water: Answer<Waters>, climate: Answer<Climate>): NonNullable<Ground['passagesNear']> {
  const cellM = 2 * PASSAGE_REACH_M;
  const heightM = groundHeight(terrain, finestLevel(terrain.radiusM));
  return (atM, radiusM): Answer<readonly PlacedPassage[]> => {
    if (!water.ok) return water;
    if (!climate.ok) return climate;
    if (!(len(atM) > 0 && Number.isFinite(len(atM)) && radiusM >= 0 && radiusM < cellM * CELLS))
      return failed({ kind: 'outside-law', law: 'cave search', says: 'Use a finite position and a local radius in metres.' });
    const cells = groundFootprint(terrain.radiusM, unit(atM), radiusM + cellM, cellM);
    const passages: PlacedPassage[] = [];
    for (const { dir, tile } of cells) {
      const spot: Spot = { direction: [...dir], cellM };
      const wet = water.value.at(spot);
      if (!wet.ok) return wet;
      if (wet.value.bodyKind !== 'ground-water') continue;
      const rock = minerals.at(spot);
      if (!rock.ok) return rock;
      const air = climate.value.at(spot);
      if (!air.ok) return air;
      const passage = passageAt(spot.direction, terrain.radiusM, wet.value, rock.value, air.value, heightM);
      if (!passage) continue;
      const cave = hollow(passage);
      if (len(sub(atM, cave.c)) <= radiusM + cave.r) {
        const seed = inCell(terrain.seed, 'land', tile.face, tile.level, tile.i, tile.j);
        passages.push({ ...passage, seed });
      }
    }
    return succeeded(passages);
  };
}

export function roofSites(terrain: World, mid: Vector3, reachM: number, cellM: number,
  passagesNear: NonNullable<Ground['passagesNear']>): Answer<readonly PlacedPassage[]> {
  if (cellM > OPENING_M / 4) return succeeded([]);
  const { heightM } = elevation(terrain, mid, cellM);
  return passagesNear(scale(mid, terrain.radiusM + heightM), reachM + PASSAGE_REACH_M);
}
