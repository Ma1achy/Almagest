import { convertVector, sameFrame, type FramePosition, type Vec3 } from '../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { PlaceKey } from '../../../universe/address/place-key';

/** Work that a worker may have waiting behind what it does, ms. source: tools/perf/filling.test.ts, a slow frame of whoever holds the queue: until it is over nobody hands on the next job. */
export const AHEAD_MS = 100;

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

type ForecastView<Camera> = { camera: Camera; frames: FlightFrames; inS: number; chosen?: boolean; coarse?: true };

export interface TravelPlan<Camera> {
  readonly route?: readonly ForecastView<Camera>[];
  readonly search?: { address: PlaceKey; dwellMs: number };
}

// source: making-ahead, two tenths of a second resting over a search result.
export const SEARCH_DWELL_MS = 200;

export interface ForecastRequest { search?: PlaceKey }

// source: planet globe build time ~1.0-1.5 s (planetPlan.jobs.globe estimateMs = 1000); look ahead at least 1 s for coarse arrival
const COARSE_AHEAD_MIN_S = 1.0;
const COARSE_AHEAD_MULTIPLIER = 6;
// source: cap fast-flight coarsening at 8 px so structure stays legible while makers keep up
const MAX_MOTION_ERROR_PX = 8;

export function coarseAheadHorizonS(workMs = AHEAD_MS): number {
  return Math.max(COARSE_AHEAD_MIN_S, COARSE_AHEAD_MULTIPLIER * Math.max(0, workMs) / 1000);
}

export function motionErrorPx(
  baseErrorPx: number,
  speedMPerS: number,
  distanceM: number,
  focalPx: number,
  leadS: number,
): number {
  if (!(speedMPerS > 0) || !(leadS > 0) || !(distanceM > 0) || !(focalPx > 0)) return baseErrorPx;
  const shiftPx = speedMPerS * leadS * focalPx / distanceM;
  return Math.max(baseErrorPx, Math.min(MAX_MOTION_ERROR_PX, shiftPx));
}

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
    this.search = plan?.search && plan.search.dwellMs >= SEARCH_DWELL_MS ? plan.search.address : undefined;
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
      const coarseS = coarseAheadHorizonS(workMs);
      if (velocity?.some(Boolean) && coarseS > inS) {
        const coarseCamera = { ...(next || camera), flyPos: camera.flyPos };
        flyBy(coarseCamera, velocity.map(v => v * coarseS) as Vec3, flight);
        views.push({ inS: coarseS, camera: coarseCamera, frames, coarse: true });
      }
    }
    return views;
  }
}
