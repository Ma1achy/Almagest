import { cameraFocalPx } from '../../engine/render/camera/flight/state';
import type { BareRequest } from '../../engine/render/frame/choice';
import { SCREEN, spaceAt, type FlatScene } from '../../engine/render/debug-picture/scene';
import { FlatView, NEAR_M } from '../../engine/render/debug-picture/view';
import { EMERGE_SHAPE_BIT, GROW_SHAPE_BIT } from '../../engine/run/level/growth';

export interface Point { x: number; y: number; depthM: number }
const EMERGING = EMERGE_SHAPE_BIT | GROW_SHAPE_BIT;
export const pixelOf = ({ x, y }: Point) => [Math.round(x), Math.round(y)] as const;

function projector(rows: Float32Array, width: number, height: number, focalPx: number) {
  return (floats: Float32Array, words: Uint32Array, at: number, emerging: boolean): Point | undefined => {
    const space = spaceAt(words[at + 7]!);
    if (space === SCREEN) return;
    const s = space * 24;
    const d = [0, 1, 2].map(k => floats[at + k]! - rows[s + k]! + (emerging ? 0 : floats[at + 4 + k]! - rows[s + 4 + k]!));
    const along = (row: number) => d[0]! * rows[s + row]! + d[1]! * rows[s + row + 1]! + d[2]! * rows[s + row + 2]!;
    const depth = rows[s + 19]! - along(16), depthM = depth * rows[s + 15]!;
    if (!(depthM > NEAR_M)) return;
    return { x: width / 2 + along(8) * focalPx / depth, y: height / 2 + along(12) * focalPx / depth, depthM };
  };
}

export function picturePoint(out: FlatScene, request: BareRequest, at: readonly [number, number]) {
  const { camera } = request, focalPx = cameraFocalPx(camera), view = new FlatView();
  view.update(camera, request.frames, out.spaces);
  const project = projector(view.rows.floats, camera.width, camera.height, focalPx);
  const marked = (floats: Float32Array, words: Uint32Array, i: number) => {
    const emerging = !!(words[i + 10]! & EMERGING);
    const point = project(floats, words, i, emerging);
    if (!point) return;
    const widePx = Math.max(floats[i + 9]!, floats[i + 8]!, (emerging ? 0 : floats[i + 11]!) * focalPx / point.depthM);
    return { offPx: Math.max(0, Math.hypot(point.x - at[0], point.y - at[1]) - widePx / 2), depthM: point.depthM, pixel: pixelOf(point) };
  };
  return { project, marked };
}
