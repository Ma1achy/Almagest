import type { CameraState, FlightFrames } from '../../src/core/camera';
import type { Vec3 } from '../../src/core/frames';
import { written } from '../../src/universe/clock';
import { savedMoment } from '../../src/ui/history';
import type { SavedView } from '../../src/ui/engine';
import type { Chosen } from '../../src/engine/things';

export const HISTORY = 120;
export interface Step {
  eye: Omit<CameraState, 'place'>;
  place?: { frame: string; cell: Vec3; offset: Vec3; flyPos: Vec3 };
  clock: string;
  timeMs: number;
  picture?: number;
}

export function step(camera: CameraState, clock: bigint, timeMs: number): Step {
  const { place, ...eye } = camera;
  const item: Step = { eye: structuredClone(eye), clock: written(clock), timeMs };
  if (place) {
    const { frame, offset, cell } = place.at;
    item.place = { frame: frame.id, offset: [...offset], cell: [...cell], flyPos: [...place.flyPos] };
  }
  return item;
}

export function cameraAtStep(s: Step, frames: FlightFrames): CameraState {
  const eye: CameraState = structuredClone(s.eye), p = s.place;
  if (p) {
    for (const f of [frames.scene, ...frames.known]) {
      for (let g: typeof f | null = f; g; g = g.parent) if (g.id === p.frame) {
        eye.place = { at: { frame: g, cell: [...p.cell], offset: [...p.offset] }, flyPos: [...p.flyPos] };
        return eye;
      }
    }
    throw Error(`Missing camera frame ${p.frame}`);
  }
  return eye;
}

export class Flight {
  private readonly trail: Step[] = [];
  private cursor = 0;
  add(frame: Step) {
    this.trail[this.cursor] = frame;
    this.cursor = (this.cursor + 1) % HISTORY;
    return this.cursor;
  }
  read() { return [...this.trail.slice(this.cursor), ...this.trail.slice(0, this.cursor)]; }
}

export interface Fault {
  format: 'almagest-fault-1';
  build: string;
  world: number;
  universe: number;
  address: string;
  view: SavedView;
  frames: Step[];
  settings: object;
  debug: object;
  held: { chosen: Chosen | null; [name: string]: unknown };
  asked: object;
  pictures?: string;
}

export function validate(fault: Fault) {
  const record = (x: unknown) => x !== null && typeof x === 'object' && !Array.isArray(x) &&
    !Object.hasOwn(x, '__proto__') && !Object.hasOwn(x, 'constructor');
  if (fault?.format !== 'almagest-fault-1' || !Array.isArray(fault.frames) || !fault.frames.length ||
    ![fault.settings, fault.debug, fault.held, fault.asked].every(record) ||
    fault.held.chosen !== null && !record(fault.held.chosen) ||
    fault.frames.length > HISTORY || typeof fault.view?.hash !== 'string' || savedMoment(fault.view.moment) === undefined)
    throw Error('Expected an Almagest fault recording');
  if (fault.pictures && !/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(fault.pictures)) throw Error('Invalid reference picture');
  let last = -Infinity;
  for (const s of fault.frames) {
    if (!record(s?.eye) || !Number.isFinite(s.timeMs) || s.timeMs < last || savedMoment(s.clock) === undefined ||
      s.place && (typeof s.place.frame !== 'string' || ![s.place.cell, s.place.offset, s.place.flyPos].every(
        a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite))) ||
      ![s.eye.width, s.eye.height].every(v => Number.isInteger(v) && v > 0 && v <= 32768) ||
      s.picture !== undefined && (!fault.pictures || !Number.isInteger(s.picture) || s.picture < 0 || s.picture >= HISTORY))
      throw Error('Invalid flight frame');
    last = s.timeMs;
  }
}
