import { waitsFor } from '../../../../core/tape/waits';
import { altitudeOver, figureRiseM } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { mapNote, waitsForMap } from '../../../../makers/land/planet-sites/living/ground/relief';
import { systemFrames, type BodyScene } from '../../worlds/scene';
import { GROUND_MAP, worldFor } from '../../../run/fields/near';
import { placeTerrain, type PlaceTerrain } from '../../../run/fields/terrain';
import { drawnHeight } from '../../../../makers/land/planet-sites/land/ground/held';
import { finestLevel } from '../../../../core/math/geometry/cube';
import { scale, type Vector3 } from '../../../../core/math/vec';
import { groundHeight, recordedLie, type Land } from '../../../../makers/land/planet-sites/land/ground/relief';
import { placeHeightM, waitsForPlace } from '../../../../makers/land/planet-sites/made/placed';
import type { ItemFrames } from '../../../run/things/items';
import type { Jobs } from '../../../run/jobs/queue';
import type { AnyKind } from '../../../run/things/kind';
import { carriedWords } from '../../../run/surface/carried';
import { cellLevel, closestGround, type NearGround, type Placer } from '../../../run/things/place';
import type { Chosen } from '../../../run/things/index';
import { groundOf } from '../frame';

// source: a place says its own ground before the globe about it is held, and an eye taken for as high as the place stands has no small plant in reach
const heights = new WeakMap<Land, (d: Vector3) => number>();
function placeHeight(land: Land | undefined, radiusM: number): ((d: Vector3) => number) | undefined {
  if (!land?.place || waitsForPlace(land)) return undefined;
  const known = heights.get(land) ?? groundHeight(worldFor(land, radiusM), finestLevel(radiusM));
  heights.set(land, known);
  return known;
}

const localHeights = new WeakMap<Land, (d: Vector3) => number>();
function localHeight(land: Land, radiusM: number, terrain: PlaceTerrain, up: Vector3): number {
  let height = localHeights.get(land);
  if (!height) {
    height = groundHeight(worldFor(land, radiusM, terrain), finestLevel(radiusM));
    localHeights.set(land, height);
  }
  return height(up);
}

export function nearGrounds(scene: BodyScene, now: ItemFrames, kinds: readonly AnyKind[], chosen: Chosen, jobs: () => Jobs) {
  const on = kinds.filter(k => chosen[k.with ?? k.id]), most = Math.max(0, ...on.flatMap(k => k.place?.layers.map(l => l.reachM) ?? []));
  const { solid: solids } = systemFrames(scene);
  const grounds = scene.spheres.flatMap((b): NearGround[] => {
    const frame = groundOf(scene, b.id), at = now.in(frame);
    if (!at || b.albedo === undefined || altitudeOver(b, scale([...at.eye], at.metres)) > most + 3e4) return [];
    const own = { body: b.id, frame, radiusM: b.radiusM, gravity: b.gravity ?? 0, seed: b.land?.seed ?? 1, land: b.land, air: !!b.air, eyeM: at.eye.map(x => x * at.metres) as [number, number, number] };
    if (b.land?.planet) {
      if (waitsForMap(b.land, b.radiusM)) {
        const up = at.eye.map(x => x / Math.hypot(...at.eye)) as Vector3;
        const terrain = !b.land.made && !b.land.place && !b.land.passages?.length && placeTerrain(b.land.planet, b.radiusM);
        const page = terrain && drawnHeight(b.land, b.radiusM)(up);
        const placed = recordedLie(b.land);
        waitsFor('things: the ground of ' + b.id, !(page && terrain) && (!placed || waitsForPlace(b.land)));
        if (page && terrain) return [{ ...own, highM: Math.round(localHeight(b.land, b.radiusM, terrain, up)), early: true, terrain }];
        return placed && !waitsForPlace(b.land) ? [{ ...own, highM: Math.round(placeHeightM(b.land.place!, placed, up, b.radiusM)), early: true }] : [];
      }
      waitsFor('things: the ground of ' + b.id, false);
      const note = mapNote(b.land, b.radiusM); if (note) jobs().know(GROUND_MAP, note.map, note);
    }
    const l = Math.hypot(...at.eye), up = at.eye.map(x => x / l) as Vector3, height = solids.find(x => x.ground.id === frame)?.height ?? placeHeight(b.land, b.radiusM);
    const highM = height && l > 0 ? Math.round(height(up) * at.metres) : Math.round(figureRiseM(b.land?.datum, b.radiusM, up));
    return [{ ...own, highM }];
  });
  return { on, grounds };
}

export function carriedGround(grounds: NearGround[], on: readonly AnyKind[], placer: Placer) {
  const g = closestGround(grounds);
  if (!g) return null;
  const layers = on.flatMap(k => (k.place?.layers ?? []).flatMap((l, i) => l.carried
    ? [{ level: cellLevel(g.radiusM, l.cellM), cells: placer.filled(k, i, g.frame) }] : []));
  return layers.length ? carriedWords(layers, g.eyeM) : null;
}
