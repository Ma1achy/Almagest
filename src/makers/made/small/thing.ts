import { childFrame, type Frame, type Vec3 } from '../../../core/camera/frames';
import { LADDERS, type Bed, type ThingId } from './ladder';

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
