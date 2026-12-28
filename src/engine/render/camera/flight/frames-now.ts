import { cameraPlace, type CameraState } from './state';
import { viewAxes } from './view-axes';
import { convert, PC_PER_KM, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import type { Vector3 } from '../../../../core/physics/matter/types';
import type { Moment } from '../../../../universe/time/clock';
import type { ItemFrames } from '../../../run/things/items';

const PC_PER_M = PC_PER_KM / 1e3;

export class FramesNow implements ItemFrames {
  private readonly frames = new Map<string, Frame>();
  private readonly made = new Map<string, { eye: Vec3; axes: Vector3[]; metres: number }>();
  constructor(private readonly camera: CameraState, private readonly flight: FlightFrames, readonly time: Moment = 0n) {
    for (const f of [flight.scene, ...flight.known]) for (let g: Frame | null = f; g; g = g.parent) if (!this.frames.has(g.id)) this.frames.set(g.id, g);
  }
  frame(id: string): Frame | undefined { return this.frames.get(id); }
  in(id: string): { eye: Vec3; axes: Vector3[]; metres: number } | null {
    let v = this.made.get(id);
    if (v) return v;
    const f = this.frames.get(id);
    if (!f || f.cellSize) return null;
    this.made.set(id, v = { eye: convert(cameraPlace(this.camera, this.flight), f).offset, axes: viewAxes(this.camera, this.flight, f), metres: f.unitPc / PC_PER_M });
    return v;
  }
}
