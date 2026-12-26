import type { CameraState, FlightFrames } from '../core/camera';
import { FlatHost, FlatScene } from '../engine/flat';
import { GLYPHS } from './dots';

/** Puts what is to be drawn into the scene. It may be asked again for every picture. */
export type Fill = (out: FlatScene, frames: FlightFrames) => void;
export interface Shown { camera: CameraState; flightFrames(): FlightFrames }
interface Held { device: GPUDevice; scene: FlatScene; host?: FlatHost; ready: Promise<unknown> }
const canvases = new WeakMap<HTMLCanvasElement, Held>();

export function dropFlat(canvas: HTMLCanvasElement) {
  canvases.get(canvas)?.host?.destroy();
  canvases.delete(canvas);
}

function heldBy(canvas: HTMLCanvasElement, device: GPUDevice): Held {
  const held = canvases.get(canvas);
  if (held?.device === device) return held;
  dropFlat(canvas);
  const created: Held = { device, scene: new FlatScene(GLYPHS), ready: FlatHost.create(device, canvas, true, false).then(host => {
    if (canvases.get(canvas) === created) created.host = host;
    else host.destroy();
  }) };
  canvases.set(canvas, created);
  return created;
}

function draw({ scene, host }: Held, shown: Shown, fill: Fill, force: boolean) {
  const frames = shown.flightFrames();
  scene.clear();
  fill(scene, frames);
  host?.draw(scene, shown.camera, frames, force);
}

/** Draws at once, or gives the promise of the canvas being ready to be drawn on. */
export function drawFlat(canvas: HTMLCanvasElement, device: GPUDevice, shown: Shown, fill: Fill): Promise<unknown> | undefined {
  const held = heldBy(canvas, device);
  if (!held.host) return held.ready;
  draw(held, shown, fill, false);
}

/** Draws once that can be done, for a picture that is to hold it: read the canvas before anything else is waited for. */
export async function drawnFlat(canvas: HTMLCanvasElement, device: GPUDevice, shown: Shown, fill: Fill) {
  const held = heldBy(canvas, device);
  await held.ready;
  draw(held, shown, fill, true);
}
