import type { CameraState } from '../../engine/render/camera/flight/state';
import { STEP_SECONDS, pair, type Said } from './hands';

type DragPx = readonly [xPx: number, yPx: number];

export interface Move {
  forward: number;
  right: number;
  up: number;
  roll: number;
  fast: boolean;
  glance: boolean;
  turn: DragPx;
  pan: DragPx;
  near: number;
  zoom: number;
  at?: readonly [number, number];
}
export const STILL: Move = Object.freeze<Move>({ forward: 0, right: 0, up: 0, roll: 0, fast: false, glance: false, turn: [0, 0], pan: [0, 0], near: 0, zoom: 0 });
// source: radians of turn in one pixel of a drag, as actions.ts `turn`
const DRAG = .0024;
export function moveOf(s: Said, orbit: boolean, cruise = false): Move {
  const sign = orbit ? -1 : 1, [x, y] = pair(s, 'move'), [tx, ty] = pair(s, 'turn'), [px, py] = pair(s, 'pan');
  return { forward: cruise ? 1 : 0 - y, right: x, up: s.axes.rise ?? 0, roll: s.axes.roll ?? 0, fast: s.held.includes('fast'), glance: s.held.includes('glance'), turn: [tx / DRAG * sign, ty / DRAG * sign], pan: [0 - px, 0 - py], near: s.axes.nearer ?? 0, zoom: s.axes.zoom ?? 0, ...s.at ? { at: s.at } : {} };
}
export const moves = (m: Move) => !!(m.forward || m.right || m.up || m.roll || m.turn[0] || m.turn[1] || m.pan[0] || m.pan[1] || m.near || m.zoom);
export interface Source { frame(now: number, each: (m: Move) => void): void;   ahead(): { move: Move; dt: number } }
export interface Flown {
    step(m: Move, dt: number, trial: boolean): void;
    own(): () => void;
    fresh(): void;
}

function noted(c: CameraState): CameraState {
  const out: CameraState = { ...c };
  for (const k of Object.keys(out) as (keyof CameraState)[]) {
    const v = out[k];
    if (Array.isArray(v)) Object.assign(out, { [k]: [...v] });
    else if (k === 'goToFlight' && v && typeof v === 'object') Object.assign(out, { [k]: { ...v } });
  }
  return out;
}
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(i => same((a as Record<string, unknown>)[i], (b as Record<string, unknown>)[i]));
}

export class Pilot {
  private held?: { grid: CameraState; drawn: CameraState };
  private between = false;
  constructor(private readonly flown: Flown, private readonly camera: () => CameraState) {}
  frame(from: Source, now: number, ahead = true): void {
    this.settle(); const f = this.flown;
    if (this.between) { this.between = false; f.fresh(); }
    from.frame(now, m => f.step(m, STEP_SECONDS, false));
    if (!ahead) return;
    const { move, dt } = from.ahead(); if (!(dt > .02 * STEP_SECONDS)) return;
    const cam = this.camera(), grid = noted(cam), back = f.own(); f.step(move, dt, true); back();
    if (!same(grid, cam)) { this.held = { grid, drawn: noted(cam) }; this.between = true; f.fresh(); }
  }
  settle(): void {
    if (!this.held) return;
    const { grid, drawn } = this.held, cam = this.camera(); this.held = undefined;
    for (const k of new Set([...Object.keys(grid), ...Object.keys(drawn)]) as Set<keyof CameraState>) if (same(cam[k], drawn[k])) { if (!(k in grid)) Reflect.deleteProperty(cam, k); else Reflect.set(cam, k, grid[k]); }
  }
}
