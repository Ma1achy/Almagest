/** A kind's scene put on the built-in dry world (body/scene.ts twoSuns): at a flat place where its first sun stands as high as the scene asks. For the bench and for tests. */
import type { AnyKind, Item } from '../../src/engine/kind';
import type { KindScene } from '../../src/engine/scene';
import { inFrame, standing } from '../../src/engine/stand';
import type { Things } from '../../src/engine/things';
import { mat3ToQuat, type CameraState } from '../../src/core/camera';
import { convert, convertVector } from '../../src/core/frames';
import { groundOf } from '../../src/engine/surface/frame';
import { systemFrames, type BodyScene } from '../../src/photometric/body/scene';
import { flightFrames } from '../../src/photometric/scene/frames';

type V3 = [number, number, number];
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul = (a: readonly number[], b: readonly number[]) => [a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!, a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
  a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!, a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!] as unknown as Item<any>['place']['turn'];

/** `airless`: the world loses its air. Returns the camera; the things are put into `things`. `lift`: m above the ground at the site. */
export function onWorld(scene: BodyScene, kpcPerUnit: number, k: AnyKind, s: KindScene, things: Pick<Things, 'put'>, world = 'world', lift = 0): Partial<CameraState> {
  const solid = systemFrames(scene).solid, frames = flightFrames(kpcPerUnit, systemFrames(scene)), g = solid.find(x => x.ground.id === groundOf(scene, world))!, ball = scene.spheres.find(x => x.id === world)!, sun = scene.spheres[0]!;
  const to = unit(convertVector(unit(sun.position.map((x, i) => x - ball.position[i]!)), scene.frame, g.ground)), side = unit(cross(Math.abs(to[2]) < .9 ? [0, 0, 1] : [1, 0, 0], to)), h = s.sun.heightDeg * Math.PI / 180;
  // The sun stands as high all round the place it is overhead: the flattest of 32 such sites, by the heights of a cross 16 m wide.
  const other = cross(to, side), site = (k: number) => { const a = 2 * Math.PI * k / 32; return to.map((x, i) => x * Math.sin(h) + (side[i]! * Math.cos(a) + other[i]! * Math.sin(a)) * Math.cos(h)) as V3; };
  const uneven = (u: V3) => { const q = standing(u), e = [inFrame(q, [1, 0, 0]), inFrame(q, [0, 1, 0])], at = (x: number, y: number) => g.height?.(unit(u.map((v, i) => v + (e[0]![i]! * x + e[1]![i]! * y) / ball.radiusM))) ?? 0, all = [at(0, 0), at(8, 0), at(-8, 0), at(0, 8), at(0, -8)]; return Math.max(...all) - Math.min(...all); };
  const up = Array.from({ length: 32 }, (_, k) => site(k)).map(u => ({ u, r: uneven(u) })).reduce((a, b) => b.r < a.r ? b : a).u;
  // Heading so that the sun stands at its azimuth, counted from north (y) over east (x).
  const flat = (q: ReturnType<typeof standing>) => { const e = inFrame(q, [1, 0, 0]), n = inFrame(q, [0, 1, 0]); return Math.atan2(to.reduce((a, x, i) => a + x * e[i]!, 0), to.reduce((a, x, i) => a + x * n[i]!, 0)); };
  const turn = standing(up, s.sun.azimuthDeg * Math.PI / 180 - flat(standing(up, 0))), foot = ball.radiusM + (g.height?.(up) ?? 0) + lift;
  const put = (v: readonly number[]): V3 => { const d = inFrame(turn, v as V3); return d.map((x, i) => x + up[i]! * foot) as V3; };
  things.put({ frame: g.ground.id, level: 0, at: [0, 0, 0] }, k, s.items.map(i => ({ ...i, place: { frame: g.ground.id, offset: put(i.place.offset), turn: mul(turn, i.place.turn) } })));
  const eye = put(s.eye), back = unit(convertVector(eye.map((x, i) => x - put(s.to)[i]!) as V3, g.ground, frames.scene)), upS = unit(convertVector(up, g.ground, frames.scene)), right = unit(cross(back, upS)), at = { frame: g.ground, cell: [0, 0, 0] as V3, offset: eye };
  const flyPos = [...convert(at, frames.scene).offset] as V3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: s.fovDeg, flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
