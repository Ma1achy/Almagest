/** Where a thing seen now was in the picture before, for every stage that keeps a history. Layout: picture-motion.wgsl RcMotion. */
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState, type FlightFrames } from '../../core/camera';
import { viewAxes, type BodyFrame } from '../body/frame';
import type { BodyScene } from '../body/scene';
import type { V3 } from '../body/light';

export const BALLS = 8;
/** Floats of RcMotion. */
export const MOTION_FLOATS = 20 + 16 * BALLS;

export interface BallPose { radiusKm: number; centre: V3; axes: V3[] }
/** What a picture must remember for the next one's motion. */
export interface ViewPose { camera: CameraState; balls: ReadonlyMap<string, BallPose> }

/** The camera and the spheres of a picture: centres on view axes, and the view axes on each sphere's own turning ones. */
export function viewPose(camera: CameraState, bodies?: { frame: BodyFrame; scene: BodyScene; frames: FlightFrames }): ViewPose {
  const balls = new Map<string, BallPose>();
  bodies?.frame.order.slice(0, BALLS).forEach((s, i) => {
    const solid = bodies.frames.solid?.find(x => x.frame.id === `${bodies.scene.frame.id}/${s.id}`);
    balls.set(s.id, { radiusKm: s.radiusM / 1e3, centre: [...bodies.frame.eyeKm[i]!], axes: viewAxes(camera, bodies.frames, solid?.ground ?? bodies.scene.frame) });
  });
  return { camera: structuredClone(camera), balls };
}

/** Rows of A times the transpose of B, less one on the diagonal. */
const change = (a: readonly (readonly number[])[], b: readonly (readonly number[])[]) =>
  a.map((r, i) => b.map((q, j) => r[0]! * q[0]! + r[1]! * q[1]! + r[2]! * q[2]! - +(i === j)));
const rows = (c: CameraState) => { const r = cameraRotationMatrix(c); return [0, 3, 6].map(i => [r[i]!, r[i + 1]!, r[i + 2]!]); };
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);

/** RcMotion from one picture to the one before, and the number of its spheres. A sphere that was not there before finds no past. */
export function motionUniform(now: ViewPose, past: ViewPose): { data: Float32Array<ArrayBuffer>; balls: number } {
  const data = new Float32Array(MOTION_FLOATS), a = cameraFrame(now.camera), b = cameraFrame(past.camera), R = rows(past.camera);
  const step = a.origin.map((x, i) => x - b.origin[i]!);
  change(R, rows(now.camera)).forEach((r, i) => data.set([...r, dot(R[i]!, step)], 4 * i));
  data.set([now.camera.width / 2, now.camera.height / 2, cameraFocalPx(now.camera), a.shift, past.camera.width / 2, past.camera.height / 2, cameraFocalPx(past.camera), b.shift], 12);
  let balls = 0;
  for (const [id, n] of now.balls) {
    const p = past.balls.get(id), at = 20 + 16 * balls++;
    data.set([...n.centre, n.radiusKm], at);
    if (!p) { data[at + 15] = 1e30; continue; } // behind the eye
    change(p.axes, n.axes).forEach((r, i) => data.set([...r, p.centre[i]! - n.centre[i]! - dot(r, n.centre)], at + 4 + 4 * i));
  }
  return { data, balls };
}
