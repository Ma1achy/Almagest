/** Cameras for the built-in star system: in the browser (tools/body/capture.mjs) and in the unit tests. */
import { aimCamera, mat3ToQuat, type CameraState } from '../../src/rosse-core/camera';
import { convert, settle, type FramePosition } from '../../src/rosse-core/frames';
import { flightFrames } from '../../src/photometric/scene/frames';
import { AU_M, systemFrames, type BodyScene } from '../../src/photometric/body/scene';
import type { V3 } from '../../src/photometric/body/light';

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sphere = (s: BodyScene, id: string) => s.spheres.find(x => x.id === id)!;

/** At `eye` (m, system frame) looking along `look`, `up` as near to upright as it can be. */
export function place(s: BodyScene, kpcPerUnit: number, eye: V3, look: V3, up: V3, fovYDeg: number): Partial<CameraState> {
  // The camera's rows are the picture's right, its down and the way back.
  const back = unit(look).map(x => -x) as V3, right = unit(cross(back, up)), down = cross(back, right);
  const frames = flightFrames(kpcPerUnit, systemFrames(s)), at: FramePosition = settle({ frame: s.frame, cell: [0, 0, 0], offset: eye }, frames.known);
  const flyPos: V3 = [...convert(at, frames.scene).offset];
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...down, ...back]), fovYDeg, flyBankRad: 0,
    flyVel: [0, 0, 0], aim: undefined };
}

export function poses(s: BodyScene, k: number): Record<string, Partial<CameraState>> {
  const world = sphere(s, 'world'), moon = sphere(s, 'moon'), a = sphere(s, 'sun a'), b = sphere(s, 'sun b');
  const W = world.position, R = world.radiusM, toA = unit(add(a.position, W, -1)), toB = unit(add(b.position, W, -1));
  const north: V3 = [0, 0, 1], side = unit(cross(north, toA));
  const from = (dir: V3, km: number): V3 => add(W, unit(dir), R + km * 1e3);
  const look = (eye: V3, at: V3) => add(at, eye, -1);
  const seen = (dir: V3, km: number, fov: number, turn: V3 = [0, 0, 0]) => {
    const eye = from(dir, km);
    return place(s, k, eye, add(unit(look(eye, W)), turn), north, fov);
  };
  // Where the moon's shadow of the first sun meets the ground, and a point of the rim of it.
  const axis = unit(add(moon.position, a.position, -1)), toW = add(W, moon.position, -1);
  const along = toW[0] * axis[0] + toW[1] * axis[1] + toW[2] * axis[2], off = Math.hypot(...add(toW, axis, -along));
  const hit = add(moon.position, axis, along - Math.sqrt(R * R - off * off)), up = unit(add(hit, W, -1));
  const rim = unit(add(up, side, 0.22)), rimEye = add(W, rim, R + 10);
  return {
    far: seen(add(toA, side, 1.2), 1e6, 3),
    galaxy: seen(add(add(side, toA, -1.1), north, 0.1), 40000, 62, [0.25, 0.1, 0.12]),
    near: seen(add(toA, side, 1.4), 20000, 40),
    edges: seen(add(side, add(toA, toB, -1), 0), 12000, 48),
    shadow: seen(up, 9000, 50),
    bite: place(s, k, rimEye, look(rimEye, a.position), rim, 1.4),
    ground: place(s, k, rimEye, add(unit(add(look(rimEye, a.position), rim, -1 * (look(rimEye, a.position)[0] * rim[0] + look(rimEye, a.position)[1] * rim[1] + look(rimEye, a.position)[2] * rim[2]))), rim, 0.1), rim, 60),
    suns: place(s, k, from(add(toA, side, 1.4), 20000), look(from(add(toA, side, 1.4), 20000), add(a.position, b.position).map(x => x / 2) as V3), north, 14),
  };
}

/** From `pc` away along `dir` (scene axes), locked on the world, `radii` of it across half the picture's height. */
export function distant(camera: CameraState, s: BodyScene, k: number, dir: V3, pc: number, radii: number): void {
  const w = sphere(s, 'world'), m = pc * 3.0856775814913673e16, frames = flightFrames(k, systemFrames(s));
  const target = convert({ frame: s.frame, cell: [0, 0, 0], offset: w.position }, frames.scene).offset as V3;
  Object.assign(camera, place(s, k, add(w.position, unit(dir), m), unit(dir).map(x => -x) as V3, [0, 0, 1], 2 * Math.atan(radii * w.radiusM / m) * 180 / Math.PI));
  aimCamera(camera, target);
}
export { AU_M };
