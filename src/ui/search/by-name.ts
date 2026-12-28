import { noteFault } from '../../core/workers/spawn';
import { succeeded } from '../../core/result';
import { type Loading } from '../../core/loading/held-file';
import { broken } from '../../core/result';
import { ALIEN_SYSTEMS, type AlienSystem, UNLISTED_SYSTEMS } from './alien-systems';
import { alienCamera, alienWorld } from './alien-worlds';
import { ATLAS } from '../../guide/atlas';
import { auroraWorlds } from '../../kinds/cosmos/aurora/planet-views';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { type CameraState } from '../../engine/render/camera/flight/state';
import { PC_PER_KM, childFrame, convert, convertVector } from '../../core/physics/frames/coordinates';
import { inFrame, standing } from '../../core/physics/frames/stand';
import { AGE_CASTS, AGE_NAMES, ELSE_CASTS, ageCamera, ageWorld } from './cast-worlds';
import { FUNGI_IDS } from '../../makers/life/flora/fungi';
import { townSoon } from '../../makers/life/flora/forest/town';
import { LIVING_ALONE } from '../../makers/life/flora/sites/all';
import { SMALL_IDS, isSmall } from '../../makers/life/fauna/small/pictures';
import type { OldSky } from '../../makers/life/flora/sites/places';
import { MAKERS as STONY, groundSoon, type Maker as StonyId } from '../../makers/land/local-ground/core';
import { STREAMS } from '../../makers/land/local-ground/streams';
import { EFFECTS, type Effect } from '../../makers/land/local-ground/effects/index';
import { recordedPlace, type Kept } from '../../makers/land/local-ground/kept';
import { isFungi, isLiving, type Maker } from '../../makers/land/local-ground/makers';
import { direction } from '../../core/math/geometry/cube';
import type { Vector3 } from '../../core/physics/light/sunlight';
import { type Planet, WORLDS } from '../../makers/land/planet-sites/living/record';
import { livingSphere, AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../../engine/simulate/worlds/scene';
import { moonBefore } from '../../engine/simulate/worlds/light/eclipse';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../makers/cosmos/galaxy/catalogue/milky-way';
import { flightFrames, sceneFrame } from '../../universe/time/scene-frames';
import type { Moment } from '../../universe/time/clock';

export interface Named<T = BodyScene> { id: string; name: string;   soon(): Loading; make(time: Moment): T;   up(scene: BodyScene): Vector3; camera(scene: BodyScene, kpcPerUnit: number): Partial<CameraState> }
const big = (s: string) => s[0]!.toUpperCase() + s.slice(1).replaceAll('-', ' '), called = (s: string) => s.replaceAll(' ', '-');
const RAD = Math.PI / 180, AIR = 101325;
// source: cloud/photo-real compass azimuth convention
const way = (az: number, el: number): Vector3 => [Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)], compass = (az: number, el: number) => way(90 - az, el);
// source: cloud/photo-real valley.rs, wood.rs view
export const STONY_SUNS: Readonly<Record<string, Vector3>> = {
  ...Object.fromEntries(Object.entries(STREAMS).map(([m, s]) => [m, [...s.sun] as Vector3])),
  valley: compass(218, 31), 'beech wood': compass(292, 43),
  mars: [-0.362, -0.777, 0.515], moon: [-0.449, 0.844, 0.292], titan: [-0.587, 0.492, 0.643], europa: [-0.791, -0.457, 0.407], io: [-0.568, -0.676, 0.469], 'river-bed': [-0.532, 0.447, 0.719], shingle: [0.224, 0.837, 0.5], pavement: [0.73, 0.511, 0.454],
  clay: [-0.394, 0.741, 0.545], salt: [-0.573, 0.683, 0.454], karst: [-0.76, -0.277, 0.588], honeycomb: [-0.604, -0.507, 0.616], columns: [-0.75, -0.433, 0.5], tor: [0.476, -0.679, 0.559], glacier: [-0.472, -0.604, 0.643], snow: [0.463, 0.871, 0.165],
  obsidian: [0.372, -0.644, 0.669], slate: [0.587, -0.492, 0.643], cinder: [-0.41, -0.709, 0.574], 'scree-middle': [-0.394, -0.63, 0.669], 'kinds-a': [-0.676, -0.36, 0.643], 'kinds-b': [-0.676, -0.36, 0.643], minerals: [-0.676, -0.36, 0.643],
};
const BARE = { ...WORLDS.dry, pressure: 0 };
const ELSEWHERE: Readonly<Record<string, { radiusM: number; planet: Planet }>> = {
  mars: { radiusM: 3.39e6, planet: WORLDS.dry }, moon: { radiusM: 1.7374e6, planet: { ...BARE, gravity: 1.62 } }, europa: { radiusM: 1.5608e6, planet: { ...BARE, gravity: 1.31 } }, io: { radiusM: 1.8216e6, planet: { ...BARE, gravity: 1.8 } },
    earth: { radiusM: 6.371e6, planet: WORLDS.wet },
  titan: { radiusM: 2.575e6, planet: { ...WORLDS.thick, water: 0, gravity: 1.352, warmth: 94, pressure: 1.5e5, gases: { ch4: 0.05 }, haze: 0.76 } },
};
const likeOf = (m: string) => m.startsWith('river planet') ? 'earth' : m === 'river titan' ? 'titan' : m === 'river mars' ? 'mars' : m;
const HAZE: Readonly<Record<string, number>> = { valley: 1.8e-5 * 1300, 'beech wood': 5e-5 * 1200 }, USUAL = 0.12;

export function oldLight(m: Maker, sky?: OldSky): { sun: Vector3; radiusM: number; planet: Planet; star?: OldSky['star'] } {
  if (!isLiving(m) && !isFungi(m) && !isSmall(m)) {
    const w = ELSEWHERE[likeOf(m)] ?? { radiusM: 6.2e6, planet: { ...WORLDS.wet, haze: HAZE[m] ?? WORLDS.wet.haze } }, s = STREAMS[m];
    return { sun: STONY_SUNS[m]!, ...w, planet: s ? { ...w.planet, liquid: { index: s.index,   freezes: m === 'river titan' ? 60 : m === 'river mars' ? 150 : 271.3, takes: s.takes, deep: s.deep } } : w.planet };
  }
  const light = sky ?? recordedPlace(m).sky;
  if (!light?.sun) broken(m + ' has no sun');
  const { sun, haze, thick, star } = light;
  return { sun: way(...sun), radiusM: 6.2e6, planet: { ...WORLDS.wet, haze: haze ?? USUAL, pressure: AIR * (thick ?? 1) }, ...star && { star } };
}

const cross = (a: readonly number[], b: readonly number[]): Vector3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], unit = (v: readonly number[]): Vector3 => { const l = Math.hypot(...v); return v.map(x => x / l) as Vector3; };
export function placeBall(maker: Maker, kept: Pick<Kept, 'at' | 'sky'> = recordedPlace(maker), at: Vector3 = [0, 0, 0]): Sphere {
  const { radiusM, planet } = oldLight(maker, kept.sky), world = livingSphere({ ...planet, tilt: 0, clouds: 'off' }, 'world', at, radiusM);
  if (world.land) world.land = { ...world.land, close: true, place: { maker, at: kept.at, heading: 0 } };
  if (maker === 'titan') delete world.land!.planet;
  if (maker === 'river titan' || maker === 'river mars') world.land!.planet = world.planet = { ...world.planet!, gravity: 120 };
  return world;
}
function placeWorld(id: string, maker: Maker, time: Moment, effect?: string): BodyScene {
  const { sun: own, radiusM, star: [K, flux] = [5772, 1] } = oldLight(maker), sun = effect ? sunOf(EFFECTS[effect]!, own) : own, pc = 4.6, dir = galacticDirection(96, 21), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: Vector3 = [AU_M, 0, 0], world = placeBall(maker, undefined, at); if (effect) { const p = world.land!.place!, wet = EFFECTS[effect]!.wetRock; p.effect = effect; if (wet) p.wetRock = wet; if (EFFECTS[effect]!.hillsM) p.hillsM = EFFECTS[effect]!.hillsM; const c = EFFECTS[effect]!.curtains; if (c) { const { eye, look } = recordedPlace(maker); world.aurora = { show: c.show, place: recordedPlace(maker).at, east: c.az === undefined ? Math.PI / 3 : Math.atan2(look[1] - eye[1], look[0] - eye[0]) + (c.az - 90) * RAD }; } }
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as Vector3, radius: 40 * AU_M });
  const scene: BodyScene = { frame, detailed: 1, time, spheres: [world] }, ground = systemFrames(scene).solid[0]!.ground, up = direction(...recordedPlace(maker).at), axes = (v: Vector3) => unit(convertVector(v, ground, frame)), to = axes(inFrame(standing(up, 0), sun) as Vector3), foot = axes([...up] as Vector3);
  scene.spheres = [{ id: 'sun a', position: at.map((x, i) => x + foot[i]! * radiusM + to[i]! * AU_M) as Vector3, radiusM: SUN_RADIUS_M * Math.sqrt(flux) * (5772 / K) ** 2, temperatureK: K }, world];
  const moon = effect ? EFFECTS[effect]!.moon : undefined, sky = effect ? EFFECTS[effect]!.curtains : undefined; if (sky) { scene.seenIn = 'world'; scene.greyAt = 0.18 / sky.shown; }
  if (moon) { const m = axes(inFrame(standing(up, 0), way(moon[1], moon[0])) as Vector3); scene.spheres.push({ id: 'moon', position: at.map((x, i) => x + foot[i]! * radiusM + m[i]! * 3.844e8) as Vector3, radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12 }); }
  return scene;
}
function placeCamera(scene: BodyScene, maker: Maker, kpcPerUnit: number, effect?: string, seen?: Kept): Partial<CameraState> {
  const known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), g = known.solid[0]!, radiusM = scene.spheres.find(s => s.id === 'world')!.radiusM, v = seen ?? (effect ? lookOf(EFFECTS[effect]!, recordedPlace(maker)) : recordedPlace(maker)), up = direction(...v.at), turn = standing(up, 0);
  const foot = radiusM + v.level, put = (p: readonly number[]): Vector3 => inFrame(turn, p as Vector3).map((x, i) => x + up[i]! * foot) as Vector3;
  const eye = put(v.eye), to = put(v.look), back = unit(convertVector(eye.map((x, i) => x - to[i]!) as Vector3, g.ground, frames.scene)), top = unit(convertVector([...up] as Vector3, g.ground, frames.scene)), right = unit(cross(back, top));
  const at = { frame: g.ground, cell: [0, 0, 0] as Vector3, offset: eye }, flyPos = [...convert(at, frames.scene).offset] as Vector3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: 2 / RAD * Math.atan(Math.tan(v.fov * RAD / 2) * 0.625), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
const sunOf = (e: Effect, own: Vector3): Vector3 => way(e.az ?? Math.atan2(own[1], own[0]) / RAD, e.el);
// source: cloud/planet-effects shots.rs set
const lookOf = (e: Effect, place: Kept, k: Kept = { ...place, ...e.from }): Kept => e.tall !== undefined ? { ...k, eye: [k.eye[0], k.eye[1], e.curtains?.highM ?? k.eye[2]], look: [k.look[0], k.look[1], (e.curtains?.highM ?? k.eye[2]) + Math.tan(e.tall * RAD) * Math.hypot(k.look[0] - k.eye[0], k.look[1] - k.eye[1])], fov: e.fov ?? k.fov } : ({ ...k, look: [k.look[0], k.look[1], k.look[2] + (e.up ?? 0) * Math.hypot(k.look[0] - k.eye[0], k.look[1] - k.eye[1], k.look[2] - k.eye[2])], fov: e.fov ?? k.fov });
// source: cloud/many-suns wood.rs floor
const UNDER_CRESCENT = { id: 'eclipse-wood', name: 'Crescents of light under trees', on: 'p-oakwood', moon: [1.045, 0.36, 0.24], ahead: 1, down: 0.55 } as const;
function crescentWood(time: Moment): BodyScene {
  const scene = placeWorld(UNDER_CRESCENT.id, UNDER_CRESCENT.on, time), eye = eyeOfM(scene, UNDER_CRESCENT.on);
  return { ...scene, seenIn: 'eye', spheres: [...scene.spheres, moonBefore(eye, scene.spheres[0]!, upOver(scene), UNDER_CRESCENT.moon)] };
}
const floorOf = (k: Kept): Kept => { const d = [k.look[0] - k.eye[0], k.look[1] - k.eye[1]], l = Math.hypot(d[0]!, d[1]!), { ahead, down } = UNDER_CRESCENT; return { ...k, look: [k.eye[0] + d[0]! / l * ahead, k.eye[1] + d[1]! / l * ahead, k.eye[2] - down] }; };
const eyeOfM = (scene: BodyScene, maker: Maker): Vector3 => { const { ground } = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!, k = recordedPlace(maker), up = direction(...k.at), at = inFrame(standing(up, 0), k.eye as Vector3).map((x, i) => x + up[i]! * (scene.spheres.find(s => s.id === 'world')!.radiusM + k.level)) as Vector3; return [...convert({ frame: ground, cell: [0, 0, 0], offset: at }, scene.frame).offset] as Vector3; };
const effect = (n: string, e: Effect): Named => { const id = `effect-${n}`; return { id, name: e.name, soon: () => isLiving(e.on) ? Promise.resolve(succeeded(undefined)) : groundSoon(e.on as StonyId), make: t => placeWorld(id, e.on, t, n), up: upOver, camera: (s, k) => placeCamera(s, e.on, k, n) }; };
const place = (kind: 'place' | 'ground' | 'fungi' | 'green' | 'small', m: Maker, soon: () => Loading, plain: string = m): Named => { const id = `${kind}-${called(plain)}`; return { id, name: big(plain), soon, make: t => placeWorld(id, m, t), up: upOver, camera: (s, k) => placeCamera(s, m, k) }; };

const upOver = (scene: BodyScene): Vector3 => { const { ground } = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!, p = scene.spheres.find(s => s.id === 'world')!.land?.place; return unit(convertVector([...direction(...p?.at ?? [0, 0.31, 0.27] as const)] as Vector3, ground, scene.frame)); };
const imagined = (a: AlienSystem): Named => ({ id: a.id, name: a.name, soon: a.soon, make: t => { const s = alienWorld(a.view, t); return { ...s, ...a.sensed && { sensed: a.sensed }, frame: { ...s.frame, id: a.id } }; }, up: upOver, camera: (s, k) => alienCamera(s, a.view, k) });
export const NAMED: readonly Named<BodyScene | null>[] = [
  ...([
    ...ALIEN_SYSTEMS.map(imagined),
    ...[...AGE_CASTS, ...ELSE_CASTS].map((c): Named<BodyScene | null> => ({ id: `age-${c}`, name: AGE_NAMES[c], soon: c.startsWith('ossar') ? townSoon : async () => succeeded(undefined), make: () => {
      const scene = ageWorld(c);
      if (scene.ok) return scene.value;
      noteFault(`No land for '${scene.error.cast}'. Leaving it out.`);
      return null;
    }, up: upOver, camera: (s, k) => ageCamera(s, c, k) })),
    ...LIVING_ALONE.map(m => place('place', m, async () => succeeded(undefined))),
    ...STONY.map(m => place('ground', m, () => groundSoon(m as StonyId))),
    ...FUNGI_IDS.map(m => place(m.startsWith('m-') ? 'green' : 'fungi', m, async () => succeeded(undefined), m.slice(2))),
    ...SMALL_IDS.map((m): Named => { const p = place('small', m, async () => succeeded(undefined), m.slice(2)); return { ...p, name: `Small animals: ${m.slice(2).replaceAll('-', ' ')}`, make: t => ({ ...p.make(t), seenIn: 'eye' }) }; }),
    ...Object.entries(EFFECTS).map(([n, e]) => effect(n, e)),
    ...auroraWorlds(WORLDS),
    { id: UNDER_CRESCENT.id, name: UNDER_CRESCENT.name, soon: async () => succeeded(undefined), make: crescentWood, up: upOver, camera: (s, k) => placeCamera(s, UNDER_CRESCENT.on, k, undefined, floorOf(recordedPlace(UNDER_CRESCENT.on))) },
  ] satisfies Named<BodyScene | null>[]).map((n): Named<BodyScene | null> => ({ ...n, make: t => {
    const scene = n.make(t);
    return scene && { seenIn: 'eye', ...scene };
  } })),
  ...ATLAS.map((a): Named => ({ ...a, soon: async () => succeeded(undefined), up: () => [0, 0, 1] })),
];
export const UNLISTED: readonly Named[] = UNLISTED_SYSTEMS.map(imagined).map((n): Named => ({ ...n, make: t => ({ seenIn: 'eye', ...n.make(t) }) }));
const byId = new Map([...NAMED, ...UNLISTED].map(n => [n.id, n]));
export const namedPlace = (id: unknown): Named<BodyScene | null> | undefined => typeof id === 'string' ? byId.get(id) : undefined;
export const stands = (s: BodyScene): boolean => systemFrames(s).solid.every(x => !x.waits);
