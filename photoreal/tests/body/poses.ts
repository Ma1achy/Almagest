/** Cameras for the built-in star system: in the browser (tools/body/capture.mjs) and in the unit tests. */
import { aimCamera, cameraFocalPx, cameraPlace, cameraRotationMatrix, flyBy, mat3ToQuat, ride, type CameraState, type FlightFrames } from '../../src/rosse-core/camera';
import { convert, convertVector, settle, type Frame, type FramePosition } from '../../src/rosse-core/frames';
import { flightFrames } from '../../src/photometric/scene/frames';
import { AU_M, systemFrames, type BodyScene } from '../../src/photometric/body/scene';
import { FINEST, direction, nodeAt, texelM } from '../../src/photometric/body/land/cube';
import { groundHeight, world as landOf } from '../../src/photometric/body/land/relief';
import type { PageName } from '../../src/photometric/body/land/store';
import type { V3 } from '../../src/photometric/body/light';

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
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
  const rim = unit(add(up, side, 0.22)), turned = systemFrames(s).solid.find(x => x.frame.id === `${s.frame.id}/world`)!;
  // 10 m above the ground, which turns with the planet and has hills.
  const stands = world.land ? groundHeight(landOf(world.land, R), FINEST)(unit([...convertVector(rim, s.frame, turned.ground)] as V3)) : 0, rimEye = add(W, rim, R + stands + 10);
  return {
    far: seen(add(toA, side, 1.2), 1e6, 3),
    galaxy: seen(add(add(side, toA, -1.1), north, 0.1), 40000, 62, [0.25, 0.1, 0.12]),
    near: seen(add(toA, side, 1.4), 20000, 40),
    // The whole disc under a low sun, and the ground at the edge of night from low orbit.
    globe: seen(add(add(side, toA, 0.45), north, 0.25), 12500, 28),
    low: place(s, k, from(add(side, toA, 0.12), 1500), add(add(toA, side, -1), north, 0.35), side, 50),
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
  Object.assign(camera, place(s, k, add(w.position, unit(dir), m), unit(dir).map(x => -x) as V3, [0, 0, 1], 2 * Math.atan(radii * w.radiusM / m) * 180 / Math.PI), { focalLength_mm: undefined });
  aimCamera(camera, target);
}

/** Turn the camera: its rows (the picture's right and down, and the way back) on the axes of `on`. */
export function turn(cam: CameraState, rows: V3[], on: Frame, frames: FlightFrames): void {
  cam.flyQuat = mat3ToQuat(rows.flatMap(v => unit(convertVector(v, on, frames.scene))));
}

/**
 * Up from 1 cm above the turning world at the place `up` (ground axes) to 100,000 km in `legs` frames and down again, by
 * the camera's own steps: it is carried by the frame it is in and flies the rest. Equal steps of the height's logarithm, slow at both ends.
 */
export function flight(scene: BodyScene, k: number, up: V3, legs: number, fps: number) {
  const R = sphere(scene, 'world').radiusM, id = `${scene.frame.id}/world`, east = unit(cross([0, 0, 1], up));
  let frames: FlightFrames;
  const ground = () => frames.solid!.find(s => s.frame.id === id)!.ground;
  const height = (i: number) => { const u = 1 - Math.abs(i / legs - 1); return 10 ** (-2 + 10 * u * u * (3 - 2 * u)); };
  // A little to the side of the place, so that it is not straight below.
  const planned = (i: number): V3 => { const h = height(i), p = unit(add(up, east, Math.min(h, R) / R)); return p.map(x => x * (R + h)) as V3; };
  const at = (offset: V3): FramePosition => ({ frame: ground(), cell: [0, 0, 0], offset });
  const fly = (cam: CameraState, i: number) => {
    const from = i ? convert(at(planned(i - 1)), cameraPlace(cam, frames).frame).offset : null;
    scene.timeS = i / fps;
    frames = flightFrames(k, systemFrames(scene));
    if (!from) {
      cam.flyPos = [...convert(at(planned(0)), frames.scene).offset];
      cam.place = { at: at(planned(0)), flyPos: [...cam.flyPos] };
      return;
    }
    ride(cam, frames);
    const f = cameraPlace(cam, frames).frame, to = convert(at(planned(i)), f).offset;
    flyBy(cam, convertVector(add(to, from, -1), f, frames.scene), frames);
  };
  return { fly, planned, height, ground, frames: () => frames };
}

/** Rows (ground axes) that keep the planet's edge `below` radians under the middle of the picture, looking towards `ahead`. */
export function overHorizon(eye: V3, radiusM: number, ahead: V3, below: number): V3[] {
  const up = unit(eye), d = Math.hypot(...eye), level = unit(add(ahead, up, -(ahead[0] * up[0] + ahead[1] * up[1] + ahead[2] * up[2])));
  const a = below - Math.acos(Math.min(1, radiusM / d)), look = add(level.map(x => x * Math.cos(a)) as V3, up, Math.sin(a));
  const back = look.map(x => -x) as V3, right = unit(cross(back, add(up.map(x => x * Math.cos(a)) as V3, level, -Math.sin(a))));
  return [right, cross(back, right), back];
}
export { AU_M };

/** The pages a camera needs for texels as wide as `texelPx` of its pixels, level 4 and finer: in the picture and before the horizon. */
export function pagesFor(s: BodyScene, camera: CameraState, k: number, texelPx = 1.2, finest = 9): PageName[] {
  const frames = flightFrames(k, systemFrames(s)), w = s.spheres.find(x => x.land)!, ground = frames.solid!.find(x => x.frame.id === `${s.frame.id}/${w.id}`)!.ground;
  const eye = convert(cameraPlace(camera, frames), ground).offset as V3, r = cameraRotationMatrix(camera), axes = [0, 3, 6].map(i => unit(convertVector([r[i]!, r[i + 1]!, r[i + 2]!], frames.scene, ground) as V3));
  const f = cameraFocalPx(camera), R = w.radiusM, dist = Math.hypot(...eye), out: PageName[] = [], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const visit = (face: number, level: number, i: number, j: number): void => {
    const c = direction(face, nodeAt(level, 64 * i + 32), nodeAt(level, 64 * j + 32)), size = 1.7321 * R / 2 ** level, at = add([0, 0, 0], c, R), to = add(at, eye, -1), l = Math.hypot(...to);
    // Behind the edge of the ball, with 25 km of hills on it, or outside the picture.
    if (Math.acos(Math.min(1, dot(unit(eye), c))) > Math.acos(Math.min(1, R / dist)) + Math.sqrt(50e3 / R) + size / R) return;
    const ahead = -dot(to, axes[2]!);
    if (ahead < -size || Math.abs(dot(to, axes[0]!)) > (ahead + size) * 0.5 * camera.width / f + 1.6 * size || Math.abs(dot(to, axes[1]!)) > (ahead + size) * 0.5 * camera.height / f + 1.6 * size) return;
    if (level > 3) out.push([face, level, i, j]);
    if (level < finest && texelM(R, level) > texelPx * Math.max(l - size, dist - R) / f) for (let q = 0; q < 4; q++) visit(face, level + 1, 2 * i + (q & 1), 2 * j + (q >> 1));
  };
  for (let face = 0; face < 6; face++) visit(face, 0, 0, 0);
  return out;
}
