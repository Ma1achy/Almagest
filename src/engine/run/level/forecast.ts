import { convertVector, sameFrame, type FramePosition, type Vec3 } from '../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { PlaceKey } from '../../../universe/address/place-key';
import { AHEAD_MS } from '../jobs/crew';

interface MovingEye {
  mode?: string;
  panGal: Vec3;
  flyVel?: Vec3;
  flyPos?: Vec3;
  flyQuat?: [number, number, number, number];
  goToFlight?: { durationSec: number; elapsedSec: number; endPos: Vec3; endQuat: [number, number, number, number] } | null;
}

interface Motion<Camera> {
  cameraPlace(camera: Camera, frames: FlightFrames): FramePosition;
  flyBy(camera: Camera, step: Vec3, frames: FlightFrames): void;
  jumped(a: Camera, b: Camera, frames: FlightFrames): boolean;
  extrapolateCamera(a: Camera, b: Camera, scale: number): Camera;
}

type ForecastView<Camera> = { camera: Camera; frames: FlightFrames; inS: number; chosen?: boolean };

export interface TravelPlan<Camera> {
  readonly route?: readonly ForecastView<Camera>[];
  readonly search?: { address: PlaceKey; dwellMs: number };
}

export interface ForecastRequest { search?: PlaceKey }

// source: making-ahead, allow one and a half maker batches per halving of distance
export function plannedStepS(stepS: number, halfDistanceS: number, workMs?: number) {
  return workMs && workMs > 0 ? stepS * Math.min(1, halfDistanceS / (1.5 * workMs / 1000)) : stepS;
}

export class Forecast<Camera extends MovingEye> {
  constructor(private readonly motion: Motion<Camera>) {}
  search?: PlaceKey;
  private last?: { at: FramePosition; nowS: number; camera: Camera; scene: string };
  private views: ForecastView<Camera>[] = [];

  next(camera: Camera, flight: FlightFrames, nowS: number, changed: boolean, workMs = AHEAD_MS, plan?: TravelPlan<Camera>) {
    if (!changed) return this.views;
    const views = this.views = new Array<ForecastView<Camera>>();
    // source: making-ahead, two tenths of a second resting over a search result
    this.search = plan?.search && plan.search.dwellMs >= 200 ? plan.search.address : undefined;
    if (plan?.route) for (const { camera, frames: { scene, known }, inS } of plan.route)
      views.push({ camera, frames: { scene, known }, inS, chosen: true });
    const { cameraPlace, flyBy, jumped, extrapolateCamera } = this.motion;
    const last = this.last, at = cameraPlace(camera, flight);
    this.last = { at, nowS, scene: flight.scene.id, camera: { ...camera, panGal: [...camera.panGal],
      flyPos: camera.flyPos && [...camera.flyPos], flyQuat: camera.flyQuat && [...camera.flyQuat] } };
    const frames = { scene: flight.scene, known: flight.known };
    const target = camera.goToFlight;
    if (target) {
      const inS = target.durationSec - target.elapsedSec;
      if (inS > 0) views.push({ chosen: true, inS, frames, camera: { ...camera, place: undefined, flyPos: target.endPos,
        flyQuat: target.endQuat, flyBankRad: 0, flyVel: undefined, goToFlight: null } });
    }
    // source: making-ahead, look twice the measured work time down the flight path
    const inS = 2 * workMs / 1000;
    const continuous = last && last.scene === flight.scene.id && nowS > last.nowS && !jumped(last.camera, camera, flight);
    const next = continuous && extrapolateCamera(last.camera, camera, inS / (nowS - last.nowS));
    if (camera.mode !== 'fly') {
      if (next) views.push({ inS, camera: next, frames });
      return views;
    }
    let velocity = camera.flyVel;
    if (!velocity?.some(Boolean) && continuous && sameFrame(last.at.frame, at.frame)
      && at.cell.every((v, i) => v === last.at.cell[i])) {
      const step = at.offset.map((v, i) => (v - last.at.offset[i]!) / (nowS - last.nowS)) as Vec3;
      velocity = convertVector(step, at.frame, frames.scene);
    }
    if (velocity?.some(Boolean) || next) {
      const moving = { ...(next || camera), flyPos: camera.flyPos };
      if (velocity?.some(Boolean)) flyBy(moving, velocity.map(v => v * inS) as Vec3, flight);
      views.push({ inS, camera: moving, frames });
    }
    return views;
  }
}
