import { LIGHT_ERROR } from '../../../src/engine/run/level/choose';
import type { AnyKind } from '../../../src/engine/run/things/kind';
import type { Item } from '../../../src/makers/shared/records/things';
import type { KindScene } from '../../../src/engine/run/things/scene';
import { turnTo } from '../../../src/core/physics/frames/stand';
import { mul } from './site';

export type Example = Item<any, any>;

export function changeAtPx(k: AnyKind, item: Example, level: number, focalPx: number, allowedPx: number) {
  const radiusM = k.reachM(item);
  const errors = k.levels.slice(0, level + 1).map(l => l.error(item.data));
  const error = errors.pop()!;
  if (level === k.levels.length - 1 || error.light > LIGHT_ERROR * allowedPx ||
    errors.some(e => e.light <= LIGHT_ERROR * allowedPx && e.lengthM <= error.lengthM)) return null;
  const distanceM = radiusM + error.lengthM * focalPx / allowedPx;
  return 2 * radiusM * focalPx / distanceM;
}

export function edges(index: Uint32Array) {
  if (index.length % 3) throw Error('Each triangle needs three corners');
  const counts = new Map<string, number>();
  for (let i = 0; i < index.length; i++) {
    const a = index[i]!, b = index[i % 3 === 2 ? i - 2 : i + 1]!;
    const key = a < b ? a + ',' + b : b + ',' + a;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let open = 0, shared = 0;
  for (const count of counts.values()) {
    if (count === 1) open++;
    if (count > 2) shared++;
  }
  return { open, shared };
}

export function lineup(kind: AnyKind, item: Example, aspect: number, sun: KindScene['sun']) {
  const radiusM = kind.reachM(item), count = kind.levels.length;
  const level = new WeakMap<object, number>();
  const shown: AnyKind = { ...kind, rangeM: undefined, point: undefined, previewLevel: data => level.get(data) };
  const items = kind.levels.map((_, i): Example => {
    const data = { ...item.data };
    level.set(data, i);
    const xM = (2 * i + 1 - count) * radiusM;
    return { ...item, n: i, data, place: { ...item.place, offset: [xM, 0, item.place.offset[2]] } };
  });
  const fovDeg = 30, zM = Math.max(radiusM / 2, item.place.offset[2]);
  const distanceM = radiusM + Math.max(count / aspect, 1) * radiusM / Math.tan(fovDeg * Math.PI / 360);
  const scene: KindScene = { name: kind.id, sun, items, eye: [0, -distanceM, zM], to: [0, 0, zM], fovDeg };
  const pose = (angleRad: number) => {
    const turn = mul(turnTo([0, 0, 1], angleRad), item.place.turn);
    for (const i of items) i.place.turn = turn;
    return scene;
  };
  return { shown, pose };
}
