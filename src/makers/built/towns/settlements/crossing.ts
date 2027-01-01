import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { LaidScene } from '../../../shared/laid/scene';
import type { CrossingWork, RouteSegment } from '../../settlements/routes';
import type { LocalPoint2 } from '../../settlements/units';
import { bridge } from '../architecture/buildings/house/great';
import { BUILDING } from '../architecture/buildings/practice';
import { Hands } from '../architecture/buildings/solid';
import type { PlotFrame } from '../buildings/gives';
import { Scene } from '../ground/kit';
import { worksLaid } from '../scenes/laid';

export interface Crossing {
  readonly frame: PlotFrame;
  readonly spanM: number;
  readonly widthM: number;
  readonly bedM: number;
  readonly riseM: number;
  readonly bankRiseM: number;
}

export function fitCrossing(work: CrossingWork, route: Pick<RouteSegment, 'id' | 'points' | 'widthM'>,
  heightAt: (point: LocalPoint2) => Answer<number>,
): Answer<Crossing> {
  const index = route.points.findIndex(([eastM, northM]) => eastM === work.at[0] && northM === work.at[1]);
  const before = route.points[index - 1], after = route.points[index + 1];
  if (!before || !after || route.id !== work.routeId) {
    return failed({ kind: 'part-not-in-yet', what: 'the road on both sides of the crossing' });
  }
  const eastM = after[0] - before[0], northM = after[1] - before[1], lengthM = Math.hypot(eastM, northM);
  if (!(lengthM > 0 && route.widthM > 0 && work.spanM > 0)) {
    return failed({ kind: 'outside-law', law: 'bridge crossing', says: 'Give the bridge a nonzero span, road width and crossing direction.' });
  }
  const along = [eastM / lengthM, northM / lengthM] as const;
  const [crossEastM, crossNorthM] = work.at;
  const end = (shiftM: number): LocalPoint2 => [crossEastM + along[0] * shiftM, crossNorthM + along[1] * shiftM];
  const low = end(-work.spanM / 2), high = end(work.spanM / 2);
  const [left, right, bed] = [heightAt(low), heightAt(high), heightAt(work.at)];
  if (!left.ok) return left;
  if (!right.ok) return right;
  if (!bed.ok) return bed;
  const meanM = (left.value + right.value) / 2;
  return succeeded({ frame: { originM: [low[0], low[1], left.value], along }, spanM: work.spanM, widthM: route.widthM,
    bedM: Math.min(left.value, right.value, bed.value) - Math.max(left.value, right.value),
    riseM: Math.max(0, work.deckElevationM - meanM), bankRiseM: right.value - left.value });
}

export function crossingMesh(crossing: Crossing, seed: number, cellM: number): LaidScene {
  const { spanM, widthM, riseM, bedM, bankRiseM } = crossing;
  const scene = new Scene();
  const hands = new Hands(scene, seed, () => cellM, BUILDING);
  bridge(hands, [0, 0], [spanM, 0], { arches: 1, width: widthM, z: 0, rise: riseM, bed: bedM, name: 'rubble', quoin: 'ashlar' });
  scene.put(scene.single(hands.M), [1, 0, 0, 0, 0, 1, 0, 0, bankRiseM / spanM, 0, 1, 0]);
  return worksLaid(scene);
}
