import { childFrame, type Frame, type Vec3 } from '../../core/camera/frames';
import { direction, faceOf } from '../../core/math/cube';
import { LADDERS, type ThingId } from './ladder';
import { hash } from './noise';
import { OLD_BED, goal, sight, type Bed } from './sand';

type V3 = readonly [number, number, number];
export interface SmallThing { id: ThingId; on: string; up: V3; aboveM: number; front: V3; top: V3;   bed?: Bed;   name?: string }
const cross = (a: V3, b: V3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v: V3): Vec3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export const smallFrameId = (ground: string, t: Pick<SmallThing, 'id' | 'name'>) => `${ground}/${t.name ?? t.id}`;
/**
 * Metres about the address where the way ends. The scene's frames are left-handed and a sheet is not: the third axis points away from the eye, so that the turn is a turn, and `onSheet`
 * takes it back. Within `radius` a camera's place is told here, where no step is lost however small.
 */
export function smallFrame(ground: Frame, t: SmallThing, radiusM: number): Frame {
  const z = unit(t.front), x = unit(cross(z, t.top)), y = cross(x, z), up = unit(t.up), far = radiusM + t.aboveM;
  return childFrame(ground, { id: smallFrameId(ground.id, t), kind: 'body', unitPc: ground.unitPc, offset: [up[0] * far, up[1] * far, up[2] * far], rotation: [...x, ...y, -z[0], -z[1], -z[2]], radius: Math.max(0.3, 10 * LADDERS[t.id].widest) });
}
export const onSheet = (v: V3): Vec3 => [v[0], v[1], -v[2]];
/** Way from a place on the sheet's axes to the sheet, m; what the speed of flight goes by. */
export const wayTo = (id: ThingId, p: V3): number => { const { half: [a, b], middle: [x, y] } = LADDERS[id]; return Math.max(LADDERS[id].least * 0.2, Math.hypot(Math.max(Math.abs(p[0] - x) - a, 0), Math.max(Math.abs(p[1] - y) - b, 0), p[2])); };

export function sandAt(on: string, up: V3, bed: Bed = OLD_BED, aboveM = 0): SmallThing {
  const u = unit(up), e = unit(cross(Math.abs(u[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0], u)), n = cross(u, e), w = sight({ axis: goal(bed).axis, field: 1 }, 1, { film: true }), at = (v: readonly number[]): V3 => [0, 1, 2].map(i => e[i]! * v[0]! + n[i]! * v[1]! + u[i]! * v[2]!) as unknown as V3;
  return { id: 'sand', on, up, aboveM, front: at(w.back), top: at(w.up), bed };
}
const netOf = (radiusM: number) => 2 ** Math.round(Math.log2(2 * radiusM / 0.25));
export function sandIn(on: string, land: { seed: number }, radiusM: number, up: V3, bed: (seed: number) => Bed | null): SmallThing | null {
  const n = netOf(radiusM), { face, u, v } = faceOf([...unit(up)]), i = Math.min(n - 1, Math.floor((u + 1) / 2 * n)), j = Math.min(n - 1, Math.floor((v + 1) / 2 * n)), made = bed(seedOf(land.seed, face, i, j));
  return made && sandNamed(on, land, radiusM, `sand@${[face, i, j, ...made.share.map(x => Math.round(1e3 * x))].join('.')}`);
}
const seedOf = (seed: number, face: number, i: number, j: number) => hash(seed, face, i, j, 41) >>> 1;
export function sandNamed(on: string, land: { seed: number }, radiusM: number, name: string): SmallThing | null {
  const p = /^sand@(\d+(?:\.\d+){8})$/.exec(name)?.[1]!.split('.').map(Number); if (!p) return null;
  const [face, i, j] = p as [number, number, number], n = netOf(radiusM), share = p.slice(3); if (face > 5 || i >= n || j >= n || share.reduce((a, x) => a + x, 0) !== 1000 || !share[0]) return null;
  return { ...sandAt(on, direction(face, 2 * (i + 0.5) / n - 1, 2 * (j + 0.5) / n - 1), { seed: seedOf(land.seed, face, i, j), share: share.map(x => x / 1e3) as unknown as Bed['share'] }), name };
}
