// What is measured, as data. Every frame is a function of its index: a slow machine draws the same pictures as a fast one, only
// later. Change anything here and the set gets a new name, so results of different sets are never put side by side.
import { stepFlyCamera, type CameraState } from '../core/camera';

export const SCENE_SET = '2026-12-24.2';
/** Frames are thought of as this far apart; rates below are per second of that time. */
export const RATE = 60;
export const NATIVE = { width: 3024, height: 1890 } as const;

type V3 = [number, number, number];
export interface Pose { orbit?: { incl: number; az: number; zoom: number }; eye?: V3; look?: V3 | null; /** A place the engine must find, since it follows from the seed. */ find?: 'brightest region'; /** With `find`: distance in radii of the thing. */ radii?: number;
  /** A pose of the star system's own list (tests/body/poses.ts), and how far ahead of it. */ body?: string; aheadM?: number; fov?: number }
export interface Scene {
  id: string; what: string; goal: 'inside' | 'outside' | 'several' | 'object';
  /** Preset and its seed. */ preset: string; params: Record<string, unknown>; obs?: Record<string, unknown>; bodies?: string;
  start: Pose; /** End of `travel`, reached and left in its frames. */ to: Pose; /** Where the cut goes. */ cut: Pose;
  /** What the settings edit changes, there and back. */ edit: { params?: Record<string, unknown>; obs?: Record<string, unknown> };
  /** Galaxies the march must report, or the scene counts as not ready. */ galaxies?: number;
  /** Why it cannot run yet. */ waits?: string;
}
const MW = { preset: 'milky_way', params: {} }, SUN: V3 = [1.7346153846153847, 0, .0044], CENTRE: V3 = [0, 0, 0], edit = { params: { dust: 1.2 } };
const galaxy = (x: number, y: number, z: number, angleDeg: number, scale: number) => ({ centre: [x, y, z], angleDeg, scale });
export const SCENES: readonly Scene[] = [
  { id: 'inside', goal: 'inside', what: 'In the disc near the Sun', ...MW, start: { eye: SUN, look: CENTRE, fov: 40 }, to: { eye: [1.60, .10, .0044], look: CENTRE, fov: 40 }, cut: { eye: [1.05, -1.55, .28], look: [-.1, .12, 0], fov: 55 }, edit },
  { id: 'flight', goal: 'inside', what: 'Fast flight through the disc, about 90 parsecs a frame', ...MW, start: { eye: SUN, look: CENTRE, fov: 40 }, to: { eye: [.95, 1.18, .0044], look: CENTRE, fov: 40 }, cut: { eye: [1.05, -1.55, .28], look: [-.1, .12, 0], fov: 55 }, edit },
  { id: 'dust', goal: 'inside', what: 'In an arm, close to dense dust', ...MW, start: { eye: [.86, .31, .004], look: [.2, .9, 0], fov: 55 }, to: { eye: [.74, .44, .003], look: [.2, .9, 0], fov: 55 }, cut: { eye: SUN, look: CENTRE, fov: 40 }, edit },
  { id: 'face', goal: 'outside', what: 'From outside, face-on', ...MW, start: { orbit: { incl: 0, az: 90, zoom: .8 } }, to: { orbit: { incl: 8, az: 90, zoom: 1.3 } }, cut: { orbit: { incl: 60, az: 90, zoom: 2.5 } }, edit },
  { id: 'edge', goal: 'outside', what: 'From outside, edge-on', ...MW, start: { orbit: { incl: 90.9, az: 145, zoom: 1 } }, to: { orbit: { incl: 87, az: 145, zoom: 1.5 } }, cut: { orbit: { incl: 0, az: 90, zoom: .8 } }, edit },
  { id: 'close', goal: 'outside', what: 'From outside, close over the disc', ...MW, start: { orbit: { incl: 82, az: 145, zoom: 2.5 } }, to: { orbit: { incl: 78, az: 140, zoom: 3.2 } }, cut: { orbit: { incl: 90.9, az: 145, zoom: 1 } }, edit },
  { id: 'approach', goal: 'inside', what: 'Flight from outside to inside', ...MW, start: { eye: [6.5, 0, 2.6], look: CENTRE, fov: 40 }, to: { eye: SUN, look: CENTRE, fov: 40 }, cut: { eye: [0, 4, 3], look: CENTRE, fov: 40 }, edit },
  // One scene unit is 4.7 kpc for this preset. A spiral as far as Andromeda, and a small galaxy as far as M33.
  { id: 'several', goal: 'several', what: 'Three galaxies at real distances', preset: 'spiral', params: { placements: [galaxy(0, 0, 0, 0, 1), galaxy(150, 70, -30, 77, 1.4), galaxy(120, 135, 20, 40, .35)] }, galaxies: 3,
    start: { eye: [-6, -3, 2.2], look: [40, 25, -4], fov: 40 }, to: { eye: [-3, -2.2, 1.2], look: [40, 25, -4], fov: 40 }, cut: { eye: [146, 66, -27], look: [150, 70, -30], fov: 40 }, edit },
  { id: 'triple', goal: 'several', what: 'Three galaxies side by side (stress test, not a real place)', preset: 'spiral', params: { placements: [galaxy(-1, 0, 0, -90, .4), galaxy(0, 0, 0, 0, .4), galaxy(1, 0, 0, 90, .4)] }, galaxies: 3,
    start: { orbit: { incl: 32, az: 90, zoom: .85 } }, to: { orbit: { incl: 60, az: 100, zoom: 1.6 } }, cut: { orbit: { incl: 88, az: 90, zoom: .85 } }, edit },
  { id: 'nebula', goal: 'object', what: 'Inside the brightest star-forming region', ...MW, start: { find: 'brightest region', radii: .9, fov: 55 }, to: { find: 'brightest region', radii: .3, fov: 55 }, cut: { find: 'brightest region', radii: 3, fov: 40 }, edit },
  { id: 'hole', goal: 'object', what: 'A black hole with its disc', ...MW, start: {}, to: {}, cut: {}, edit, waits: 'the black hole disc is not in the engine yet' },
  { id: 'planet', goal: 'object', what: 'A planet from space', ...MW, bodies: 'two suns', start: { body: 'near' }, to: { body: 'near', aheadM: 9e6 }, cut: { body: 'edges' }, edit },
  { id: 'ground', goal: 'object', what: 'Standing on a planet (first ground: no water, clouds or plants yet)', ...MW, bodies: 'two suns', start: { body: 'ground' }, to: { body: 'ground', aheadM: 600 }, cut: { body: 'shadow' }, edit },
];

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
 * by the same angle every frame. `between` makes the camera at a share of the way where the scene's own coordinates are too coarse (planets).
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
