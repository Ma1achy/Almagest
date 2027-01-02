import { broken } from '../../core/result';
import { BENCH_PLACE_SET_VERSION, type PlaceGroup, type UniversePlace, UNIVERSE_PLACES } from './routes/places.dev';
import type { CameraState } from '../../engine/render/camera/flight/state';
import { stepFlyCamera } from '../../engine/render/camera/flight/steering';

export const SCENE_SET = BENCH_PLACE_SET_VERSION;
export const RATE = 60;
export const NATIVE = { width: 3024, height: 1890 } as const;
type V3 = [number, number, number];
export interface Scene extends UniversePlace {
  what: string;
  goal: PlaceGroup;

  waits?: string;
}
export const SCENES: readonly Scene[] = UNIVERSE_PLACES.map(p => ({
  ...p,
  what: p.label,
  goal: p.group,
}));
export type Move = 'rest' | 'slow' | 'fast' | 'travel' | 'cut' | 'edit';
export const MOVES: Record<Move, { what: string; frames: number; lead: number; moving: boolean; keep: number[] }> = {
  rest: { what: 'At rest', frames: 60, lead: 0, moving: false, keep: [58] },
  slow: { what: 'Slow turn, 6 degrees a second', frames: 60, lead: 12, moving: true, keep: [20, 50] },
  fast: { what: 'Fast turn, 90 degrees a second', frames: 60, lead: 12, moving: true, keep: [20, 50] },
  travel: { what: 'Travel along the path', frames: 60, lead: 12, moving: true, keep: [20, 50] },
  cut: { what: 'Cut to another view', frames: 60, lead: 12, moving: false, keep: [1, 8, 50] },
  edit: { what: 'A setting changed and changed back', frames: 90, lead: 12, moving: false, keep: [1, 40, 80] },
};
export const CUT_AT = 0, EDIT_AT = 0, EDIT_BACK = 45;
export const editAt = (move: Move, i: number): 'there' | 'back' | null => move !== 'edit' ? null : i === EDIT_AT ? 'there' : i === EDIT_BACK ? 'back' : null;
const mix = (a: number, b: number, t: number) => a + (b - a) * t, turnRate = { slow: 6, fast: 90 } as const;
const still = { forward: 0, right: 0, up: 0, roll: 0, pitchDeltaRad: 0 };
export function cameraAt(move: Move, i: number, from: CameraState, to: CameraState, cut: CameraState, frames = MOVES[move].frames, between?: (share: number) => CameraState): CameraState {
  const c = structuredClone(from);
  if (move === 'cut' && i >= CUT_AT) return structuredClone(cut);
  if (move === 'slow' || move === 'fast') {
    const deg = turnRate[move] * i / RATE;
    if (c.mode === 'fly') stepFlyCamera(c, { ...still, yawDeltaRad: deg * Math.PI / 180 }, 1 / RATE, []); else c.azDeg += deg;
  } else if (move === 'travel') {
    const lead = MOVES.travel.lead, t = (i + lead) / (frames + lead);
    if (between) return between(t);
    if (c.mode === 'fly') { const a = from.flyPos!, b = to.flyPos!, da = Math.hypot(...a), db = Math.hypot(...b), far = Math.max(da, db) > 2 * Math.min(da, db) && db > 0, s = far ? (da * (db / da) ** t - da) / (db - da) : t; c.flyPos = a.map((x, k) => mix(x, b[k]!, s)) as V3; }
    else { c.inclDeg = mix(from.inclDeg, to.inclDeg, t); c.azDeg = mix(from.azDeg, to.azDeg, t); c.zoom = from.zoom * (to.zoom / from.zoom) ** t; }
  }
  return c;
}
export function find(ids: readonly string[] | null): Scene[] {
  if (!ids) return [...SCENES];
  return ids.map(id => { const s = SCENES.find(x => x.id === id); if (!s) broken(`no scene '${id}'; there are ${SCENES.map(x => x.id).join(', ')}`); return s; });
}
