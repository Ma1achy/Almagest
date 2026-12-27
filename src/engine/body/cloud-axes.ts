import type { V3 } from '../../core/sunlight';
import { PLACE, EAST, NORTH } from '../../makers/land/landforms/scene';

export const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function level(x: number, y: number): { up: V3; east: V3; north: V3 } { const up: V3 = [0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - x * x - y * y) + EAST[i]! * x + NORTH[i]! * y) as unknown as V3, east = unit(cross(cross(up, EAST as V3), up)); return { up, east, north: cross(up, east) }; }
