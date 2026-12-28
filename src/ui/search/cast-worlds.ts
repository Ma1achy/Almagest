import { failed, succeeded, type Result } from '../../core/result';
import { type CameraState } from '../../engine/render/camera/flight/state';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { PC_PER_KM, childFrame, convert, convertVector } from '../../core/physics/frames/coordinates';
import { inFrame, standing } from '../../core/physics/frames/stand';
import { CAST_PLACES as AGES } from '../../makers/life/flora/forest/elsewhere';
import { PLACES_THEN, sky } from '../../makers/life/flora/growth/clock';
import type { LivingId } from '../../makers/life/flora/sites/all';
import { recordedPlace, spotOf } from '../../makers/land/local-ground/kept';
import { type Fell, warmth } from '../../makers/land/planet-sites/ejecta';
import { direction } from '../../core/math/geometry/cube';
import type { Vector3 } from '../../core/physics/light/sunlight';
import { radiance } from '../../core/physics/light/planck';
import { livingSphere, AU_M, SUN_RADIUS_M, type BodyScene, type Sphere, systemFrames } from '../../engine/simulate/worlds/scene';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../../makers/cosmos/galaxy/catalogue/milky-way';
import { flightFrames, sceneFrame } from '../../universe/time/scene-frames';
import { linesOf } from '../../makers/life/fauna/cast/index';
import { CASTS } from '../../makers/life/fauna/cast/casts';
import { placeOf } from '../../makers/life/fauna/cast/land';

export const AGE_CASTS = ['hell-creek', 'jurassic-plain', 'jehol-lake', 'fern-coast', 'flier', 'inland-sea', 'nest', 'nest-film', 'last-day', 'old-rock'] as const;
export const ELSE_CASTS = ['w34-reedhorn', 'w34-spanneck', 'w34-tallwalker', 'w34-twintail', 'w30-kilnback', 'ossar-town', 'ossar-hall'] as const;
export const AGE_NAMES: Readonly<Record<AgeCast, string>> = { 'hell-creek': 'River plain, 66 million years ago', 'jurassic-plain': 'Jurassic plain, 151 million years ago', 'jehol-lake': 'Lake shore, 120 million years ago', 'fern-coast': 'Fern coast, 110 million years ago', flier: 'Great flier over a river meadow', 'inland-sea': 'Inland sea, 80 million years ago', nest: 'Nest of a duck-billed dinosaur', 'nest-film': 'Nest, moving', 'last-day': 'The last day', 'old-rock': 'Trail and bones in old rock, today', 'w34-reedhorn': 'Reedhorn', 'w34-spanneck': 'Spanneck', 'w34-tallwalker': 'Tallwalker', 'w34-twintail': 'Twintail', 'w30-kilnback': 'Kilnback', 'ossar-town': 'Yard of the Ossar', 'ossar-hall': 'Hall of the Ossar' };
export type AgeCast = typeof AGE_CASTS[number] | typeof ELSE_CASTS[number];
const RADIUS_M = 6.371e6;
const siteOf = (c: AgeCast): { at: [number, number, number]; heading: number; level?: number } => ({ at: [0, 0.31, 0.27], ...spotOf(`l-${c}`), heading: 0 });
const WHEN: Partial<Record<AgeCast, number>> = { 'last-day': 66.04 + 0.01, 'old-rock': 0 }, whenOf = (c: AgeCast): number => elseOf(c) ? 66 : WHEN[c] ?? PLACES_THEN[placeOf(c)!]!.ma;
// source: impact.sh (3100 km, 150 s)
const FELL: Partial<Record<AgeCast, Fell>> = { 'last-day': { seconds: 150, at: { azimuthDeg: 303, farM: 3100e3 } } };
// source: elsewhere.ts, dinosaurs/finals.txt (m/s2, K, Pa)
const ELSE = { w34: { gravity: 5.6, warmth: 290, pressure: 1.16e5, star: 4397, seed: 34 }, w30: { gravity: 7, warmth: 307, pressure: 2.2e5, star: 4569, seed: 30 } } as const, elseOf = (c: AgeCast) => c.startsWith('w34') || c.startsWith('ossar') ? ELSE.w34 : c.startsWith('w30') ? ELSE.w30 : undefined;
// source: impact.py LAND (66 Ma sketch, deg)
const LAND_THEN: readonly (readonly (readonly [number, number])[])[] = [
  [[72, -120], [75, -90], [70, -60], [58, -58], [47, -58], [40, -70], [32, -77], [30, -84], [33, -90], [36, -91], [33, -97], [28, -100], [20, -99], [15, -95], [14, -99], [22, -108], [32, -118], [45, -126], [58, -135], [66, -150]],
  [[10, -78], [8, -62], [3, -50], [-6, -34], [-20, -38], [-35, -52], [-52, -66], [-55, -72], [-40, -76], [-18, -74], [-4, -82]],
  [[33, -12], [35, 8], [30, 28], [12, 40], [2, 44], [-14, 38], [-30, 28], [-38, 16], [-26, 10], [-8, 8], [2, 5], [3, -9], [14, -20]], [[78, -50], [80, -25], [72, -18], [62, -38], [62, -50]], [[62, 0], [60, 20], [50, 15], [42, -8], [52, -5]],
];
const cross = (a: readonly number[], b: readonly number[]): Vector3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], unit = (v: readonly number[]): Vector3 => { const l = Math.hypot(...v); return v.map(x => x / l) as Vector3; };
export function sunOf(c: AgeCast): readonly [azimuthDeg: number, elevationDeg: number] {
  const raw = linesOf(CASTS[c]!.text).find(l => l.kind === 'view' && l.name === 'sun')?.words.map(Number)
    ?? AGES[c]!().view?.sun;
  return Array.isArray(raw) && raw.length >= 2 ? [raw[0]!, raw[1]!] : [90, 30];
}
function earth(ma: number, haze: number, name: string, o?: { gravity?: number; warmth?: number; pressure?: number; seed?: number; outlines?: typeof LAND_THEN }): { scene: BodyScene; world: Sphere; at: Vector3 } {
  const s = sky(ma), dir = galacticDirection(118, 24), k = 5.1 / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: Vector3 = [AU_M, 0, 0];
  const world = livingSphere({ seed: o?.seed ?? 4, gravity: o?.gravity ?? 9.81, age: 4.5, water: 0.7, warmth: o?.warmth ?? 273.15 + s.warmth, pressure: o?.pressure ?? 1.013e5, gases: { o2: s.oxygen / 100, co2: s.co2 * 1e-6 }, haze, hazeKind: 'damp', day: 3600 * s.day, tilt: 0, ...o?.outlines && { outlines: o.outlines } }, 'world', at, RADIUS_M * (o?.gravity ?? 9.81) / 9.81);
  return { world, at, scene: { frame: childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `age-${name}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as Vector3, radius: 40 * AU_M }), detailed: 1, time: 0n, spheres: [world] } };
}
const sunAt = (from: Vector3, d: Vector3, ma: number): Sphere => ({ id: 'sun', position: from.map((x, i) => x + d[i]! * AU_M) as Vector3, radiusM: SUN_RADIUS_M, temperatureK: 5772 * sky(ma).sun ** 0.25 });
const starAt = (from: Vector3, d: Vector3, K: number): Sphere => { const far = AU_M * (K / 5772) ** 2; return { id: 'sun', position: from.map((x, i) => x + d[i]! * far) as Vector3, radiusM: SUN_RADIUS_M, temperatureK: K }; };
export function ageWorld(c: AgeCast): Result<BodyScene, { kind: 'land'; cast: AgeCast }> {
  const SITE = siteOf(c), ma = whenOf(c), haze = Number(AGES[c]!().view?.haze ?? 0.3), other = elseOf(c), { scene, world, at } = earth(ma, haze, c, other); if (!world.land) return failed({ kind: 'land', cast: c }); const RADIUS_M = world.radiusM;
  world.land = { ...world.land, close: true, place: { maker: `l-${c}` as LivingId, ...SITE } }; if (FELL[c]) world.thrown = FELL[c];
  const ground = systemFrames(scene).solid[0]!.ground, up = direction(...SITE.at), turn = standing(up, SITE.heading), [az, el] = sunOf(c).map(v => v * Math.PI / 180) as [number, number];
  const foot = unit(convertVector([...up] as Vector3, ground, scene.frame)), way = unit(convertVector(inFrame(turn, [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)]) as Vector3, ground, scene.frame));
  const eye = foot.map((x, i) => at[i]! + x * RADIUS_M) as Vector3; scene.spheres = [other ? starAt(eye, way, other.star) : sunAt(eye, way, ma), world];
  const f = FELL[c]; if (f && 'azimuthDeg' in f.at) {
    const T = warmth(f.seconds)[0], a = f.at.azimuthDeg * Math.PI / 180, e = 8 * Math.PI / 180, d = unit(convertVector(inFrame(turn, [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]) as Vector3, ground, scene.frame)), sin = SUN_RADIUS_M / AU_M * Math.sqrt(0.095 * radiance(5772, 0.61) / radiance(T, 0.61));
    scene.spheres.splice(1, 0, { id: 'plume light', position: eye.map((x, i) => x + d[i]! * 1e9) as Vector3, radiusM: 1e9 * sin, temperatureK: T });
  }
  return succeeded(scene);
}
export function ageCamera(scene: BodyScene, c: AgeCast, kpcPerUnit = MILKY_WAY_KPC_PER_UNIT): Partial<CameraState> {
  const SITE = siteOf(c), seen = recordedPlace(`l-${c}` as LivingId), known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), g = known.solid.find(s => s.ground.id.endsWith('/world/ground'))!, ball = scene.spheres.find(s => s.id === 'world')!, up = direction(...SITE.at), turn = standing(up, SITE.heading);
  const foot = ball.radiusM + (SITE.level ?? 0), put = (v: readonly number[]): Vector3 => inFrame(turn, v as Vector3).map((x, i) => x + up[i]! * foot) as Vector3, eye = put(seen.eye);
  return { ...facing(eye, put(seen.look), [...up] as Vector3, g.ground, frames), fovYDeg: 360 / Math.PI * Math.atan(Math.tan(seen.fov * Math.PI / 360) * 9 / 16) };
}
type Frames = ReturnType<typeof flightFrames>; type Frame = Parameters<typeof convertVector>[1];
function facing(eye: Vector3, look: Vector3, up: Vector3, ground: Frame, frames: Frames): Partial<CameraState> {
  const back = unit(convertVector(eye.map((x, i) => x - look[i]!) as Vector3, ground, frames.scene)), upS = unit(convertVector(up, ground, frames.scene)), right = unit(cross(back, upS)), at = { frame: ground, cell: [0, 0, 0] as Vector3, offset: eye }, flyPos = [...convert(at, frames.scene).offset] as Vector3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
// source: impact.py orbit (14 N 68 W, 4.3 R; impact 21.3 N 89.5 W)
export const ORBIT_MOMENTS = { '3 minutes': 200, '25 minutes': 1500, '4 hours': 14400 } as const;
const way = (lat: number, lon: number): Vector3 => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
export function fallWorld(moment: keyof typeof ORBIT_MOMENTS): BodyScene {
  const { scene, world, at } = earth(66.05, 0.15, `fall-${moment}`, { outlines: LAND_THEN }); world.thrown = { seconds: ORBIT_MOMENTS[moment], at: way(21.3, -89.5) };
  const ground = systemFrames(scene).solid[0]!.ground, d = unit(convertVector([Math.cos(0.12) * Math.cos(-1.95), Math.cos(0.12) * Math.sin(-1.95), Math.sin(0.12)], ground, scene.frame)); scene.spheres = [sunAt(at, d, 66), world]; return scene;
}
export function fallCamera(scene: BodyScene, kpcPerUnit = MILKY_WAY_KPC_PER_UNIT): Partial<CameraState> {
  const known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), g = known.solid.find(s => s.ground.id.endsWith('/world/ground'))!;
  return { ...facing(way(14, -68).map(x => 4.3 * RADIUS_M * x) as Vector3, [0, 0, 0], [0, 0, 1], g.ground, frames), fovYDeg: 360 / Math.PI * Math.atan(0.33) };
}
