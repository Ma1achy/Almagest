import type { StudyBuild, Vector3 } from './types';

const AT_PC: Vector3 = [8200, 0, 3000], AHEAD: Vector3 = (() => { const v = [.5, .1, .85], l = Math.hypot(...v); return v.map(x => x / l) as Vector3; })();
export const STUDY_FOV_DEG = 10;
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function studyPlace(s: Pick<StudyBuild, 'view' | 'up' | 'right' | 'half' | 'pcPerUnit'>, pc: number) {
  const centre = AT_PC.map(x => x / pc) as Vector3, side = cross([0, 0, 1], AHEAD), l = Math.hypot(...side), right = side.map(x => x / l) as Vector3, up = cross(AHEAD, right);
  const axes = [0, 1, 2].map(i => [0, 1, 2].map(j => s.view[i]! * AHEAD[j]! + s.up[i]! * up[j]! + s.right[i]! * right[j]!) as Vector3) as [Vector3, Vector3, Vector3];
  const far = s.half * s.pcPerUnit / Math.tan(STUDY_FOV_DEG * Math.PI / 360) / pc;
  return { centre, axes, up, ahead: AHEAD, eye: centre.map((x, i) => x - far * AHEAD[i]!) as Vector3 };
}
