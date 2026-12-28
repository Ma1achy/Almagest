import { broken } from '../../../../core/result';
import type { ThingId } from '../../../../makers/built/made/small/ladder';
import type { SmallThing } from '../../../../makers/built/made/small/thing';
import { sandAt } from '../sand';

type V3 = readonly [number, number, number];
const UP: V3 = [-0.1505, -0.962, -0.2277], unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const FRONT: V3 = (() => { const u = unit(UP), s: V3 = [-1, 0, 0], along = s[0] * u[0], flat = unit([s[0] - along * u[0], -along * u[1], -along * u[2]]); return unit([u[0] * 0.07 - flat[0], u[1] * 0.07 - flat[1], u[2] * 0.07 - flat[2]]); })();
export const LEAF_HIGH_M = 7.7;
function oldSand() {
  const sand = sandAt('world', UP);
  return sand.ok ? sand.value : broken('The recorded sand has no quartz');
}
export const thingAt = (id: ThingId): SmallThing => id === 'sand' ? oldSand() : ({ id, on: 'world', up: UP, aboveM: id === 'leaf' ? LEAF_HIGH_M : 1.6, front: FRONT, top: UP });
