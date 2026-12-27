import { UNIT_SCALE, type Camera } from '../camera';

/** The old camera that looks as ours does: the turn of our camera as its three angles. `rows`: the camera's turn, three rows of four (stage.ts drawnUniform). */
export function pageCamera(u: ArrayLike<number>, w: number, h: number, home: number): { cam: Camera; spare: [number, number] } {
  const deg = 180 / Math.PI, si = Math.hypot(u[8]!, u[9]!), level = si < 1e-5, s = 800 / Math.min(w, h);
  return { cam: { incl: Math.atan2(si, u[10]!) * deg, az: level ? 0 : Math.atan2(u[8]!, u[9]!) * deg, pa: (level ? Math.atan2(u[4]!, u[0]!) : Math.atan2(u[2]!, -u[6]!)) * deg, winding: 1, zoom: u[15]! * s / Math.max(home, 1e-6) / UNIT_SCALE }, spare: [(w * s - 800) / 2, (h * s - 800) / 2] };
}
