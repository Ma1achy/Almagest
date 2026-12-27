/**
 * From hands to the one camera. The view moves on the same grid of steps as the hands, so a flight is the same at any frame rate; a frame that
 * falls between two steps is drawn a part of a step ahead, and that part is taken back afterwards.
 */
import type { CameraState } from '../../core/camera/state';
import { DT, pair, type Said } from './hands';

/** What is asked of the view in one step. */
export interface Move {
  forward: number; right: number; up: number; roll: number; fast: boolean;
  /** Turns the eyes and not the way. */ glance: boolean;
  /** Pixels of a drag. */ turn: readonly [number, number]; pan: readonly [number, number];
  /** Nearer or faster, and a longer lens: powers of e. */ near: number; zoom: number;
  /** Where the pointer was. */ at?: readonly [number, number];
}
export const STILL: Move = Object.freeze<Move>({ forward: 0, right: 0, up: 0, roll: 0, fast: false, glance: false, turn: [0, 0], pan: [0, 0], near: 0, zoom: 0 });
// source: radians of turn in one pixel of a drag, as actions.ts `turn`
const DRAG = .0024;
/** `orbit`: one circles a thing, and a drag takes hold of it. `cruise`: it keeps going by itself. */
export function moveOf(s: Said, orbit: boolean, cruise = false): Move {
  const sign = orbit ? -1 : 1, [x, y] = pair(s, 'move'), [tx, ty] = pair(s, 'turn'), [px, py] = pair(s, 'pan');
  return { forward: cruise ? 1 : 0 - y, right: x, up: s.axes.rise ?? 0, roll: s.axes.roll ?? 0, fast: s.held.includes('fast'), glance: s.held.includes('glance'), turn: [tx / DRAG * sign, ty / DRAG * sign], pan: [0 - px, 0 - py], near: s.axes.nearer ?? 0, zoom: s.axes.zoom ?? 0, ...s.at ? { at: s.at } : {} };
}
/** Whether anything moves by it. */
export const moves = (m: Move) => !!(m.forward || m.right || m.up || m.roll || m.turn[0] || m.turn[1] || m.pan[0] || m.pan[1] || m.near || m.zoom);
/** Hands, or a flight that is flown again. */
export interface Source { frame(now: number, each: (m: Move) => void): void; /** The part of a step after the last whole one. */ ahead(): { move: Move; dt: number } }
export interface Flown {
  /** One step, or a part of one that is only to be looked at. */ step(m: Move, dt: number, trial: boolean): void;
  /** Notes what a step changes beside the camera; called, it puts that back. */ own(): () => void;
  /** There is something new to draw. */ fresh(): void;
}

/** A camera as it is now: what a step writes into is copied, the rest it replaces. */
const noted = (c: CameraState): CameraState => { const out = { ...c } as Record<string, unknown>; for (const k in out) { const v = out[k]; if (Array.isArray(v)) out[k] = [...v]; else if (k === 'goToFlight' && v) out[k] = { ...v }; } return out as unknown as CameraState; };
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(i => same((a as Record<string, unknown>)[i], (b as Record<string, unknown>)[i]));
}

export class Pilot {
  private held?: { grid: CameraState; drawn: CameraState };
  private between = false;
  constructor(private readonly flown: Flown, private readonly camera: () => CameraState) {}
  /** All steps of a frame. `ahead`: and the part of one after them, for a frame that is drawn. */
  frame(from: Source, now: number, ahead = true): void {
    this.settle(); const f = this.flown;
    // What was drawn between two steps gives way to the step itself, also when nothing moves any more.
    if (this.between) { this.between = false; f.fresh(); }
    from.frame(now, m => f.step(m, DT, false));
    if (!ahead) return;
    const { move, dt } = from.ahead(); if (!(dt > .02 * DT)) return;
    const cam = this.camera(), grid = noted(cam), back = f.own(); f.step(move, dt, true); back();
    if (!same(grid, cam)) { this.held = { grid, drawn: noted(cam) }; this.between = true; f.fresh(); }
  }
  /** After drawing: back to the last whole step, except for what someone else has changed meanwhile. */
  settle(): void {
    if (!this.held) return;
    const { grid, drawn } = this.held, cam = this.camera(); this.held = undefined;
    for (const k of new Set([...Object.keys(grid), ...Object.keys(drawn)]) as Set<keyof CameraState>) if (same(cam[k], drawn[k])) { if (!(k in grid)) Reflect.deleteProperty(cam, k); else Reflect.set(cam, k, grid[k]); }
  }
}
