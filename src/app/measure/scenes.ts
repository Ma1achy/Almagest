// What is measured, as data: the eight places in the one universe (src/app/bench/places.ts).
// Every frame is a function of its index: a slow machine draws the same pictures as a fast one,
// only later. Change anything in places.ts and SCENE_SET changes too, so results of different
// sets are never put side by side.
import { stepFlyCamera, type CameraState } from '../../core/camera';
import {
  BENCH_PLACE_SET_VERSION,
  UNIVERSE_PLACES,
  type PlaceGroup,
  type UniversePlace,
} from '../bench/places';

export const SCENE_SET = BENCH_PLACE_SET_VERSION;
/** Frames are thought of as this far apart; rates below are per second of that time. */
export const RATE = 60;
export const NATIVE = { width: 3024, height: 1890 } as const;

type V3 = [number, number, number];
export interface Scene extends UniversePlace {
  what: string;
  goal: PlaceGroup;
  /** Why it cannot run yet (none of the eight universe places wait). */
  waits?: string;
}

export const SCENES: readonly Scene[] = UNIVERSE_PLACES.map(p => ({
  ...p,
  what: p.label,
  goal: p.group,
}));

export type Move = 'rest' | 'slow' | 'fast' | 'travel' | 'cut' | 'edit';
export const MOVES: Record<Move, { what: string; frames: number; /** Frames drawn before the counted ones, along the same path. */ lead: number; /** Whether the picture is moving at the end. */ moving: boolean; /** Frames that are kept as pictures; each needs its neighbours too. */ keep: number[] }> = {
  rest: { what: 'At rest', frames: 60, lead: 0, moving: false, keep: [58] },
  slow: { what: 'Slow turn, 6 degrees a second', frames: 60, lead: 12, moving: true, keep: [20, 50] },
  fast: { what: 'Fast turn, 90 degrees a second', frames: 60, lead: 12, moving: true, keep: [20, 50] },
  travel: { what: 'Travel along the path', frames: 60, lead: 12, moving: true, keep: [20, 50] },
  cut: { what: 'Cut to another view', frames: 60, lead: 12, moving: false, keep: [1, 8, 50] },
  edit: { what: 'A setting changed and changed back', frames: 90, lead: 12, moving: false, keep: [1, 40, 80] },
};
export const CUT_AT = 0, EDIT_AT = 0, EDIT_BACK = 45;
/** Edits of frame i, counted from the first counted frame. */
export const editAt = (move: Move, i: number): 'there' | 'back' | null => move !== 'edit' ? null : i === EDIT_AT ? 'there' : i === EDIT_BACK ? 'back' : null;

const mix = (a: number, b: number, t: number) => a + (b - a) * t, turnRate = { slow: 6, fast: 90 } as const;
const still = { forward: 0, right: 0, up: 0, roll: 0, pitchDeltaRad: 0 };
/**
 * Camera at frame i of a move; the lead frames are below 0. `from`, `to` and `cut` are the scene's poses as whole cameras. Distances
 * shrink by equal shares, not equal lengths, so a flight from outside to inside spends as many frames near as far. A turn goes on
 * by the same angle every frame. `between` makes the camera at a share of the way along the place's own path.
 */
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
  return ids.map(id => { const s = SCENES.find(x => x.id === id); if (!s) throw Error(`no scene '${id}'; there are ${SCENES.map(x => x.id).join(', ')}`); return s; });
}
