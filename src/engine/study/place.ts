/** Where a studied nebula stands: high above the disc, seen against the empty sky, turned so that this look shows the old picture. */
import type { StudyBuild, V3 } from './types';

/** pc from the galaxy's middle in its own frame, and the way of the look. */
const AT_PC: V3 = [8200, 0, 3000], AHEAD: V3 = (() => { const v = [.5, .1, .85], l = Math.hypot(...v); return v.map(x => x / l) as V3; })();
/** Height of the picture in degrees: a long lens, since the old programs drew with parallel rays. */
export const STUDY_FOV_DEG = 10;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The picture's right is up x ahead, as in the engine's camera (ui/flight/travel.ts facing) and in the old programs. `pc`: of one unit of the galaxy's frame. axes: rows that turn a way in that frame into the object's own; eye, ahead and up: of the default look. */
export function studyPlace(s: Pick<StudyBuild, 'view' | 'up' | 'right' | 'half' | 'pcPerUnit'>, pc: number) {
  const centre = AT_PC.map(x => x / pc) as V3, side = cross([0, 0, 1], AHEAD), l = Math.hypot(...side), right = side.map(x => x / l) as V3, up = cross(AHEAD, right);
  const axes = [0, 1, 2].map(i => [0, 1, 2].map(j => s.view[i]! * AHEAD[j]! + s.up[i]! * up[j]! + s.right[i]! * right[j]!) as V3) as [V3, V3, V3];
  const far = s.half * s.pcPerUnit / Math.tan(STUDY_FOV_DEG * Math.PI / 360) / pc;
  return { centre, axes, up, ahead: AHEAD, eye: centre.map((x, i) => x - far * AHEAD[i]!) as V3 };
}
