import { broken } from '../../../../core/result';
import { add, sub, unit } from '../../../../core/math/vec';
import { direction } from '../../../../core/math/geometry/cube';
import { PC_PER_KM, childFrame, convert, convertVector, type Frame } from '../../../../core/physics/frames/coordinates';
import { inFrame, standing } from '../../../../core/physics/frames/stand';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { isSmall } from '../../../../makers/life/fauna/small/pictures';
import type { OldSky } from '../../../../makers/life/flora/sites/places';
import { STREAMS } from '../../../../makers/land/local-ground/streams';
import { EFFECTS, type Effect } from '../../../../makers/land/local-ground/effects/index';
import { recordedPlace, type Kept } from '../../../../makers/land/local-ground/kept';
import { isFungi, isLiving, type Maker } from '../../../../makers/land/local-ground/makers';
import { type Planet, WORLDS } from '../../../../makers/land/planet-sites/living/record';
import { livingSphere, AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../../../../engine/simulate/worlds/scene';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../../../makers/cosmos/galaxy/catalogue/milky-way';
import { sceneFrame } from '../../../../universe/time/scene-frames';
import type { Moment } from '../../../../universe/time/clock';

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

function placeBall(maker: Maker, kept: Pick<Kept, 'at' | 'level' | 'sky'> = recordedPlace(maker), at: Vector3 = [0, 0, 0]): Sphere {
  const { radiusM, planet } = oldLight(maker, kept.sky), world = livingSphere({ ...planet, tilt: 0, clouds: 'off' }, 'world', at, radiusM);
  if (world.land) world.land = { ...world.land, close: true, place: { maker, at: kept.at, heading: 0, level: kept.level } };
  if (maker === 'titan') delete world.land!.planet;
  if (maker === 'river titan' || maker === 'river mars') world.land!.planet = world.planet = { ...world.planet!, gravity: 120 };
  return world;
}
export function placeWorld(id: string, maker: Maker, time: Moment, effect?: string): BodyScene {
  const { sun: own, radiusM, star: [K, flux] = [5772, 1] } = oldLight(maker), sun = effect ? sunOf(EFFECTS[effect]!, own) : own, pc = 4.6, dir = galacticDirection(96, 21), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: Vector3 = [AU_M, 0, 0], world = placeBall(maker, undefined, at); if (effect) { const p = world.land!.place!, wet = EFFECTS[effect]!.wetRock; p.effect = effect; if (wet) p.wetRock = wet; if (EFFECTS[effect]!.hillsM) p.hillsM = EFFECTS[effect]!.hillsM; const c = EFFECTS[effect]!.curtains; if (c) { const { eye, look } = recordedPlace(maker); world.aurora = { show: c.show, place: recordedPlace(maker).at, east: c.az === undefined ? Math.PI / 3 : Math.atan2(look[1] - eye[1], look[0] - eye[0]) + (c.az - 90) * RAD }; } }
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as Vector3, radius: 40 * AU_M });
  const scene: BodyScene = { frame, detailed: 1, time, spheres: [world] }, ground = systemFrames(scene).solid[0]!.ground, up = direction(...recordedPlace(maker).at), axes = (v: Vector3) => unit(convertVector(v, ground, frame)), to = axes(inFrame(standing(up, 0), sun) as Vector3), foot = axes([...up] as Vector3);
  scene.spheres = [{ id: 'sun a', position: at.map((x, i) => x + foot[i]! * radiusM + to[i]! * AU_M) as Vector3, radiusM: SUN_RADIUS_M * Math.sqrt(flux) * (5772 / K) ** 2, temperatureK: K }, world];
  const moon = effect ? EFFECTS[effect]!.moon : undefined, sky = effect ? EFFECTS[effect]!.curtains : undefined; if (sky) { scene.seenIn = 'world'; scene.greyAt = 0.18 / sky.shown; }
  if (moon) { const m = axes(inFrame(standing(up, 0), way(moon[1], moon[0])) as Vector3); scene.spheres.push({ id: 'moon', position: at.map((x, i) => x + foot[i]! * radiusM + m[i]! * 3.844e8) as Vector3, radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12 }); }
  return scene;
}
const sunOf = (e: Effect, own: Vector3): Vector3 => way(e.az ?? Math.atan2(own[1], own[0]) / RAD, e.el);

export function localPose(scene: BodyScene, ground: Frame, radiusM: number, kept: Kept) {
  const up = direction(...kept.at), turn = standing(up, 0);
  const eyeM = add(inFrame(turn, kept.eye), up, radiusM + kept.level);
  const fwd = convertVector(inFrame(turn, sub(kept.look, kept.eye)), ground, scene.frame);
  const top = convertVector(up, ground, scene.frame);
  // source: cloud/photo-real framed at 16:10, convert horizontal field of view to vertical
  const fov = 2 / RAD * Math.atan(Math.tan(kept.fov * RAD / 2) * 0.625);
  return { eyeM, look: { eye: convert({ frame: ground, cell: [0, 0, 0], offset: eyeM }, scene.frame).offset, fwd, up: top, fov } };
}
