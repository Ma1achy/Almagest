/** A kind's scene put on the built-in dry world (engine/worlds/scene.ts twoSuns): at a flat place where its first sun stands as high as the scene asks. For the bench and for tests. */
import type { AnyKind, Item } from '../../src/engine/kind';
import type { KindScene } from '../../src/engine/scene';
import { inFrame, standing } from '../../src/engine/level/stand';
import type { Things } from '../../src/engine/things';
import { mat3ToQuat, type CameraState } from '../../src/core/camera/state';
import { convert, convertVector, PC_PER_KM } from '../../src/core/camera/frames';
import { groundOf } from '../../src/engine/surface/frame';
import type { Maker } from '../../src/makers/ground/makers';
import { direction, faceOf, finestLevel } from '../../src/core/math/cube';
import { groundHeight, world as worldOf } from '../../src/kinds/planet/land/ground/relief';
import { wet } from '../../src/kinds/planet/living/record';
import { systemFrames, type BodyScene } from '../../src/engine/worlds/scene';
import { flightFrames } from '../../src/universe/time/scene-frames';
import { spotOn, underSun } from '../ground/spots';
import { onOrbit } from '../../src/makers/made/orbit';
import { placeAt } from '../../src/engine/way';
import { G, type StarSystem } from '../../src/universe/systems/record';

type V3 = [number, number, number];
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mul = (a: readonly number[], b: readonly number[]) => [a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!, a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
  a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!, a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!] as unknown as Item<any>['place']['turn'];

/** `airless`: the world loses its air. Returns the camera; the things are put into `things`. `lift`: m above the ground at the site. `s.site`: a place chosen by hand, [face, u, v] of the ground's cube; the sun then stands as the hour has it. `s.underWater`: that place may lie under the sea. `s.maker`: a place made by hand (src/makers/ground) is laid there, turned as the sun asks. `s.moon`: where in the sky the scene's moon is set, at the distance it has; for a night the sun's height is below zero. */
export function onWorld(scene: BodyScene, kpcPerUnit: number, k: AnyKind, s: KindScene & { site?: [number, number, number]; underWater?: boolean; maker?: Maker; moon?: { heightDeg: number; azimuthDeg: number } }, things: Pick<Things, 'put'>, world = 'world', lift = 0): Partial<CameraState> {
  let solid = systemFrames(scene).solid; const frames = flightFrames(kpcPerUnit, systemFrames(scene)), g0 = solid.find(x => x.ground.id === groundOf(scene, world))!, ball = scene.spheres.find(x => x.id === world)!, sun = scene.spheres[0]!;
  // Heights of the land itself. A frame says none while its planet's map is still on the way from the worker, and an eye put by that stands at the level of the sea.
  const highOn = (land: typeof ball.land) => { const f = land && groundHeight(worldOf(land, ball.radiusM), finestLevel(ball.radiusM)); return (d: V3) => f?.(d) ?? 0; }, bare = highOn(ball.land);
  const to = unit(convertVector(unit(sun.position.map((x, i) => x - ball.position[i]!)), scene.frame, g0.ground)), side = unit(cross(Math.abs(to[2]) < .9 ? [0, 0, 1] : [1, 0, 0], to)), h = s.sun.heightDeg * Math.PI / 180;
  // The sun stands as high all round the place it is overhead. Where there is a sea: dry, level ground there, by the one rule for spots (tools/ground/spots.ts). Else the flattest of 32 such sites, by the heights of a cross 16 m wide.
  const other = cross(to, side), site = (k: number) => { const a = 2 * Math.PI * k / 32; return to.map((x, i) => x * Math.sin(h) + (side[i]! * Math.cos(a) + other[i]! * Math.sin(a)) * Math.cos(h)) as V3; };
  const uneven = (u: V3) => { const q = standing(u), e = [inFrame(q, [1, 0, 0]), inFrame(q, [0, 1, 0])], at = (x: number, y: number) => bare(unit(u.map((v, i) => v + (e[0]![i]! * x + e[1]![i]! * y) / ball.radiusM))), all = [at(0, 0), at(8, 0), at(-8, 0), at(0, 8), at(0, -8)]; return Math.max(...all) - Math.min(...all); };
  const sea = !!ball.planet && wet(ball.planet);
  if (s.site && sea && !s.underWater) { const { place: _, ...open } = ball.land!, high = highOn(open)(direction(...s.site)); if (high < 0) throw new Error(`The spot ${s.site.join(' ')} lies ${Math.round(-high)} m under the sea; say underWater if that is meant`); }
  const up = s.site ? direction(...s.site) : sea ? direction(...spotOn(ball.land!, ball.radiusM, true, underSun(to, h)).at) : Array.from({ length: 32 }, (_, k) => site(k)).map(u => ({ u, r: uneven(u) })).reduce((a, b) => b.r < a.r ? b : a).u;
  // Heading so that the sun stands at its azimuth, counted from north (y) over east (x).
  const flat = (q: ReturnType<typeof standing>) => { const e = inFrame(q, [1, 0, 0]), n = inFrame(q, [0, 1, 0]); return Math.atan2(to.reduce((a, x, i) => a + x * e[i]!, 0), to.reduce((a, x, i) => a + x * n[i]!, 0)); };
  const heading = s.sun.azimuthDeg * Math.PI / 180 - flat(standing(up, 0));
  if (s.maker) { const a = faceOf(up), at = s.site ?? [a.face, a.u, a.v]; ball.land = { ...ball.land!, place: { maker: s.maker, at, heading } }; solid = systemFrames(scene).solid; }
  const g = solid.find(x => x.ground.id === g0.ground.id)!, turn = standing(up, heading), foot = ball.radiusM + (s.maker ? highOn(ball.land) : bare)(up) + lift;
  const put = (v: readonly number[]): V3 => { const d = inFrame(turn, v as V3); return d.map((x, i) => x + up[i]! * foot) as V3; };
  const moon = s.moon && scene.spheres.find(x => x.id === 'moon');
  if (s.moon && moon) {
    const e = s.moon.heightDeg * Math.PI / 180, a = s.moon.azimuthDeg * Math.PI / 180, way = unit(convertVector(inFrame(turn, [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)]), g.ground, scene.frame)), far = Math.hypot(...moon.position.map((x, i) => x - ball.position[i]!));
    // From the eye, not from the middle of the world.
    const eyeM = unit(convertVector(up, g.ground, scene.frame)).map(x => x * foot), b = way.reduce((q, x, i) => q + x * eyeM[i]!, 0), l = -b + Math.sqrt(b * b + far * far - foot * foot);
    moon.position = ball.position.map((x, i) => x + eyeM[i]! + way[i]! * l) as V3;
  }
  things.put({ frame: g.ground.id, level: 0, at: [0, 0, 0] }, k, s.items.map(i => ({ ...i, place: { frame: g.ground.id, offset: put(i.place.offset), turn: mul(turn, i.place.turn) } })));
  const eye = put(s.eye), back = unit(convertVector(eye.map((x, i) => x - put(s.to)[i]!) as V3, g.ground, frames.scene)), upS = unit(convertVector(up, g.ground, frames.scene)), right = unit(cross(back, upS)), at = { frame: g.ground, cell: [0, 0, 0] as V3, offset: eye };
  const flyPos = [...convert(at, frames.scene).offset] as V3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: s.fovDeg, flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}

/** The scene as its eye has it `secs` into its clip. */
export function panned(s: KindScene, secs: number): KindScene {
  const p = s.pan ?? { rightDeg: 0, upM: 0, upDeg: 0 }, d = s.to.map((x, i) => x - s.eye[i]!), l = Math.hypot(...d), a = Math.atan2(d[0]!, d[1]!) + p.rightDeg * secs * Math.PI / 180, e = Math.asin(d[2]! / l) + p.upDeg * secs * Math.PI / 180, eye: V3 = [s.eye[0], s.eye[1], s.eye[2] + p.upM * secs];
  return { ...s, items: [], eye, to: [eye[0] + l * Math.sin(a) * Math.cos(e), eye[1] + l * Math.cos(a) * Math.cos(e), eye[2] + l * Math.sin(e)] };
}

/** The first thing of a scene on a circle round the world, `heightM` up, with the scene's eye riding beside it. It starts where the sun stands best as the scene asks. The camera is right for the scene's moment: ask again for another. */
export function onRound(scene: BodyScene, kpcPerUnit: number, k: AnyKind, s: KindScene, things: Pick<Things, 'put'>, o: { heightM: number; incRad?: number; craft: 'station' | 'ship' }, world = 'world'): Partial<CameraState> {
  const known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), ball = scene.spheres.find(x => x.id === world)!, frame = known.solid.find(x => x.frame.id === `${scene.frame.id}/${world}`)!.frame, sun = unit(scene.spheres[0]!.position.map((x, i) => x - ball.position[i]!));
  // The built-in world has no record of its system: a body of its size and pull.
  const alone = { spec: { seed: 0, mass: 1, age: 1, metals: 0 }, pairs: [], belts: [], bodies: [{ id: world, kind: 'rock', about: null, orbit: null, mass: ball.gravity! * ball.radiusM ** 2 / G, radius: ball.radiusM, tilt: 0, lean: 0 }] } as unknown as StarSystem;
  const at = (phase: number) => onOrbit(alone, world, frame.id, { heightM: o.heightM, incRad: o.incRad ?? .9, phase }, v => [v[0]!, -v[1]!, v[2]!], o.craft), metres = frame.unitPc * 1e3 / PC_PER_KM, h = s.sun.heightDeg * Math.PI / 180, a = s.sun.azimuthDeg * Math.PI / 180, ask: V3 = [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)];
  const near = Array.from({ length: 360 }, (_, i) => i / 360).map(p => { const own = placeAt(at(p), scene.time, metres).own; return { p, fit: own.reduce((q, v, i) => q + ask[i]! * (v[0] * sun[0] + v[1] * sun[1] + v[2] * sun[2]), 0) }; }).reduce((x, y) => y.fit > x.fit ? y : x), place = at(near.p), now = placeAt(place, scene.time, metres);
  things.put({ frame: frame.id, level: 0, at: [0, 0, 0] }, k, [{ ...s.items[0]!, place }]);
  const put = (v: readonly number[]): V3 => now.offset.map((x, i) => x + now.own[0][i]! * v[0]! + now.own[1][i]! * v[1]! + now.own[2][i]! * v[2]!) as V3, eye = put(s.eye), way = (v: readonly number[]) => unit(convertVector(v as V3, frame, frames.scene));
  const back = way(eye.map((x, i) => x - put(s.to)[i]!)), upS = way(now.own[2]), right = unit(cross(back, upS)), from = { frame, cell: [0, 0, 0] as V3, offset: eye }, flyPos = [...convert(from, frames.scene).offset] as V3;
  return { mode: 'fly', flyPos, place: { at: from, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: s.fovDeg, flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
