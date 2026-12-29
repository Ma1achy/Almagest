/**
 * Places that open by name and stand in no list: the imagined worlds (`alien-…`, src/alien/systems.ts), the places where things grow (`place-…`, src/flora/sites) and the stony ones
 * (`ground-…`, src/ground/core.ts), fungi and small green things (`fungi-…` and `green-…`, src/flora/fungi.ts), insects and other small animals (`small-…`, src/fauna/small/pictures.ts), the old ages with their animals (`age-…`, src/fauna/cast/worlds.ts), worlds under their aurora (`aurora-…`, src/aurora/scenes.ts), and the worlds of the atlas (`atlas-…`, src/atlas), each from the camera of its old picture. A name comes from `?place=` or from the viewer's setPreset. Old landforms have their own ids (living/scenes.ts systemOf).
 */
import { ALIEN_SYSTEMS, type AlienSystem, UNLISTED_SYSTEMS } from '../alien/systems';
import { isAbove } from '../alien/above';
import { isSea } from '../alien-seas/places';
import { alienCamera, alienWorld } from '../alien/worlds';
import { ATLAS } from '../atlas';
import { AURORA_WORLDS } from '../aurora/scenes';
import { mat3ToQuat, type CameraState } from '../core/camera';
import { PC_PER_KM, childFrame, convert, convertVector } from '../core/frames';
import { inFrame, standing } from '../engine/stand';
import { AGE_CASTS, AGE_NAMES, ELSE_CASTS, ageCamera, ageWorld } from '../fauna/cast/worlds';
import { FUNGI_IDS } from '../flora/fungi';
import { townSoon } from '../flora/old/town';
import { LIVING_ALONE } from '../flora/sites/all';
import { SMALL_IDS, isSmall } from '../fauna/small/pictures';
import type { OldSky } from '../flora/sites/places';
import { MAKERS as STONY, groundSoon, type Maker as StonyId } from '../ground/core';
import { LAKES, STREAMS } from '../ground/streams';
import { EFFECTS, type Effect } from '../ground/effects/index';
import { keptOf, type Kept } from '../ground/kept';
import { PICTURE_IDS, pictureOf, sunOfPicture, wayOf, type Picture, type PictureId } from '../ground/pictures/index';
import { isFungi, isLiving, type Maker } from '../ground/makers';
import { direction } from '../photometric/body/land/cube';
import type { V3 } from '../photometric/body/light';
import { airOf, type Planet, WORLDS } from '../photometric/body/living/record';
import { livingSphere } from '../photometric/body/living/scenes';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../photometric/body/scene';
import { agePrint, alienPrint, livingPrint, stonyPrint } from './old-prints';
import { moonBefore } from '../photometric/body/many-suns';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../photometric/milky-way';
import { flightFrames, sceneFrame } from '../photometric/scene/frames';
import type { Moment } from '../universe/clock';

export interface Named { id: string; name: string; /** Until its maker can be asked. */ soon(): Promise<void>; make(time: Moment): BodyScene; /** Straight up over the place, on the system's axes. */ up(scene: BodyScene): V3; camera(scene: BodyScene, kpcPerUnit: number): Partial<CameraState> }
const big = (s: string) => s[0]!.toUpperCase() + s.slice(1).replaceAll('-', ' '), called = (s: string) => s.replaceAll(' ', '-');
const RAD = Math.PI / 180, AIR = 101325;
/** The old records count the sun's way from x to y, those of cloud/photo-real as a compass does, from y to x. */
const way = (az: number, el: number): V3 => [Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)], compass = (az: number, el: number) => way(90 - az, el);
/** Ways to the suns of the stony places' pictures, on the place's axes: the maker says the same (ground/core.ts `aboutPlace`), but a link is read before it has come. The valley's, the wood's and the mountain lake's are those of cloud/photo-real (valley.rs, wood.rs, lake.rs `view`). */
export const STONY_SUNS: Readonly<Record<string, V3>> = {
  ...Object.fromEntries(Object.entries(STREAMS).map(([m, s]) => [m, [...s.sun] as V3])),
  valley: compass(218, 31), 'beech wood': compass(292, 43), 'mountain lake': compass(236, 40),
  mars: [-0.362, -0.777, 0.515], moon: [-0.449, 0.844, 0.292], titan: [-0.587, 0.492, 0.643], europa: [-0.791, -0.457, 0.407], io: [-0.568, -0.676, 0.469], 'river-bed': [-0.532, 0.447, 0.719], shingle: [0.224, 0.837, 0.5], pavement: [0.73, 0.511, 0.454],
  clay: [-0.394, 0.741, 0.545], salt: [-0.573, 0.683, 0.454], karst: [-0.76, -0.277, 0.588], honeycomb: [-0.604, -0.507, 0.616], columns: [-0.75, -0.433, 0.5], tor: [0.476, -0.679, 0.559], glacier: [-0.472, -0.604, 0.643], snow: [0.463, 0.871, 0.165],
  obsidian: [0.372, -0.644, 0.669], slate: [0.587, -0.492, 0.643], cinder: [-0.41, -0.709, 0.574], 'scree-middle': [-0.394, -0.63, 0.669], 'kinds-a': [-0.676, -0.36, 0.643], 'kinds-b': [-0.676, -0.36, 0.643], minerals: [-0.676, -0.36, 0.643],
};
const BARE = { ...WORLDS.dry, pressure: 0 };
/** Worlds of the stony places that are not on the Earth. Titan's air as over the old landforms (body/land/views.ts). */
const ELSEWHERE: Readonly<Record<string, { radiusM: number; planet: Planet }>> = {
  mars: { radiusM: 3.39e6, planet: WORLDS.dry }, moon: { radiusM: 1.7374e6, planet: { ...BARE, gravity: 1.62 } }, europa: { radiusM: 1.5608e6, planet: { ...BARE, gravity: 1.31 } }, io: { radiusM: 1.8216e6, planet: { ...BARE, gravity: 1.8 } },
  /* the old planet's own size */ earth: { radiusM: 6.371e6, planet: WORLDS.wet },
  titan: { radiusM: 2.575e6, planet: { ...WORLDS.thick, water: 0, gravity: 1.352, warmth: 94, pressure: 1.5e5, gases: { ch4: 0.05 }, haze: 0.76 } },
};
/** A river's world is its place's kind of world, with its own water in it. */
const likeOf = (m: string) => m.startsWith('river planet') ? 'earth' : m === 'river titan' ? 'titan' : m === 'river mars' ? 'mars' : m;
/** Depth of haze straight up: that of the old view; where a living place's record has none, what its program took. */
const HAZE: Readonly<Record<string, number>> = { valley: 1.8e-5 * 1300, 'beech wood': 5e-5 * 1200, 'mountain lake': 2.6e-5 * 1200 }, USUAL = 0.12;

/** The way to the sun of a place's old picture, on its axes, and the world it stands on. */
export function oldLight(m: Maker, sky?: OldSky): { sun: V3; radiusM: number; planet: Planet; star?: OldSky['star'] } {
  if (!isLiving(m) && !isFungi(m) && !isSmall(m)) {
    const w = ELSEWHERE[likeOf(m)] ?? { radiusM: 6.2e6, planet: { ...WORLDS.wet, haze: HAZE[m] ?? WORLDS.wet.haze } }, s = STREAMS[m] ?? LAKES[m];
    return { sun: STONY_SUNS[m]!, ...w, planet: s ? { ...w.planet, liquid: { index: s.index, /* the old pictures of these two have running water, however cold their globes are */ freezes: m === 'river titan' ? 60 : m === 'river mars' ? 150 : 271.3, takes: s.takes, deep: s.deep } } : w.planet };
  }
  const { sun, haze, thick, star } = sky ?? keptOf(m).sky!; if (!sun) throw Error(m + ' has no sun');
  return { sun: way(...sun), radiusM: 6.2e6, planet: { ...WORLDS.wet, haze: haze ?? USUAL, pressure: AIR * (thick ?? 1) }, ...star && { star } };
}

const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
/** The world of a place, with the place on it. `kept`: what the page keeps of it; the tool that writes that has its own. */
export function placeBall(maker: Maker, kept: Pick<Kept, 'at' | 'sky'> = keptOf(maker), at: V3 = [0, 0, 0]): Sphere {
  const { radiusM, planet } = oldLight(maker, kept.sky), world = livingSphere({ ...planet, tilt: 0, clouds: 'off' }, 'world', at, radiusM);
  if (world.land) world.land = { ...world.land, close: true, place: { maker, at: kept.at, heading: 0 } };
  // Plates would lift a dry globe with so little weight 50 km high in the mean, out of its own air.
  if (maker === 'titan') delete world.land!.planet;
  // A river needs living land to run on. On these two globes, without a sea to count from, the plates stand low, so that the ground lies near the zero of its air: some 0.6 km in the mean. The sphere keeps its own pull and air.
  if (maker === 'river titan' || maker === 'river mars') world.land!.planet = world.planet = { ...world.planet!, gravity: 120 };
  return world;
}
/** Height over which our air thins to a third, m, as the old program had it. */
const THINS = 8000;
/** A sun, a world, and the place on it, the sun where the old picture had it at this moment. */
function placeWorld(id: string, maker: Maker, time: Moment, effect?: string, shown?: PictureId): BodyScene {
  const { sun: own, radiusM, star: [K, flux] = [5772, 1] } = oldLight(maker), pic = shown && pictureOf(shown), sun = pic ? sunOfPicture(pic) : effect ? sunOf(EFFECTS[effect]!, own) : own, pc = 4.6, dir = galacticDirection(96, 21), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: V3 = [AU_M, 0, 0], world = placeBall(maker, undefined, at); if (effect) { const p = world.land!.place!, wet = EFFECTS[effect]!.wetRock; p.effect = effect; if (wet) p.wetRock = wet; if (EFFECTS[effect]!.hillsM) p.hillsM = EFFECTS[effect]!.hillsM; const c = EFFECTS[effect]!.curtains; if (c) { const { eye, look } = keptOf(maker); world.aurora = { show: c.show, place: keptOf(maker).at, east: c.az === undefined ? Math.PI / 3 : Math.atan2(look[1] - eye[1], look[0] - eye[0]) + (c.az - 90) * RAD }; } }
  if (pic) {
    // Its haze has the old depth straight up from the place; the air is as thin there as it was at that height.
    const thinner = Math.exp(-(1e3 * pic.altKm - keptOf(maker).level) / THINS), planet = world.planet = { ...world.planet!, haze: pic.haze.loss * 1e3 * pic.haze.fallsKm, pressure: AIR * thinner }, land = world.land = { ...world.land!, ...world.land!.planet && { planet } }; world.air = airOf(planet)!;
    land.place = { ...land.place!, picture: shown, ...pic.wet ? { wetRock: pic.wet } : {} };
  }
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  const scene: BodyScene = { frame, detailed: 1, time, spheres: [world] }, ground = systemFrames(scene).solid[0]!.ground, up = direction(...keptOf(maker).at), axes = (v: V3) => unit(convertVector(v, ground, frame)), to = axes(inFrame(standing(up, 0), sun) as V3), foot = axes([...up] as V3);
  scene.spheres = [{ id: 'sun a', position: at.map((x, i) => x + foot[i]! * radiusM + to[i]! * AU_M) as V3, radiusM: SUN_RADIUS_M * Math.sqrt(flux) * (5772 / K) ** 2, temperatureK: K }, world];
  if (pic?.moon) {
    // The sun is down on the other side, and lights the whole face of the moon that stands in its place.
    const far = 3.844e8, m = to, s = axes(inFrame(standing(up, 0), way(pic.sun[0] + 180, -44)) as V3), { half, sends: [r, g, b] } = pic.moon;
    scene.spheres[0] = { ...scene.spheres[0]!, position: at.map((x, i) => x + foot[i]! * radiusM + s[i]! * AU_M) as V3 };
    scene.spheres.push({ id: 'moon', position: at.map((x, i) => x + foot[i]! * radiusM + m[i]! * far) as V3, radiusM: far * Math.sin(half), temperatureK: 0, albedo: g, reflects: [[0.465, b], [0.55, g], [0.61, r]] });
  }
  const moon = effect ? EFFECTS[effect]!.moon : undefined, sky = effect ? EFFECTS[effect]!.curtains : undefined; if (sky) { scene.seenIn = 'world'; scene.greyAt = 0.18 / sky.shown; }
  if (moon) { const m = axes(inFrame(standing(up, 0), way(moon[1], moon[0])) as V3); scene.spheres.push({ id: 'moon', position: at.map((x, i) => x + foot[i]! * radiusM + m[i]! * 3.844e8) as V3, radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12 }); }
  return scene;
}
function placeCamera(scene: BodyScene, maker: Maker, kpcPerUnit: number, effect?: string, shown?: PictureId, seen?: Kept): Partial<CameraState> {
  const known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), g = known.solid[0]!, radiusM = scene.spheres.find(s => s.id === 'world')!.radiusM, v = seen ?? (shown ? framed(pictureOf(shown), keptOf(maker)) : effect ? lookOf(EFFECTS[effect]!, keptOf(maker)) : keptOf(maker)), up = direction(...v.at), turn = standing(up, 0);
  const foot = radiusM + v.level, put = (p: readonly number[]): V3 => inFrame(turn, p as V3).map((x, i) => x + up[i]! * foot) as V3;
  const eye = put(v.eye), to = put(v.look), back = unit(convertVector(eye.map((x, i) => x - to[i]!) as V3, g.ground, frames.scene)), top = unit(convertVector([...up] as V3, g.ground, frames.scene)), right = unit(cross(back, top));
  const at = { frame: g.ground, cell: [0, 0, 0] as V3, offset: eye }, flyPos = [...convert(at, frames.scene).offset] as V3;
  // The old pictures were 1600 by 1000, their angle counted across.
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: 2 / RAD * Math.atan(Math.tan(v.fov * RAD / 2) * 0.625), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
/** The sun of an old picture of an effect: as high as its sky was made for, and where the place's own stands if no bearing was asked for. */
const sunOf = (e: Effect, own: V3): V3 => way(e.az ?? Math.atan2(own[1], own[0]) / RAD, e.el);
/** The place's own camera, looking farther up by a share of the way to what it looks at (cloud/planet-effects, shots.rs, set). */
const lookOf = (e: Effect, place: Kept, k: Kept = { ...place, ...e.from }): Kept => e.tall !== undefined ? { ...k, eye: [k.eye[0], k.eye[1], e.curtains?.highM ?? k.eye[2]], look: [k.look[0], k.look[1], (e.curtains?.highM ?? k.eye[2]) + Math.tan(e.tall * RAD) * Math.hypot(k.look[0] - k.eye[0], k.look[1] - k.eye[1])], fov: e.fov ?? k.fov } : ({ ...k, look: [k.look[0], k.look[1], k.look[2] + (e.up ?? 0) * Math.hypot(k.look[0] - k.eye[0], k.look[1] - k.eye[1], k.look[2] - k.eye[2])], fov: e.fov ?? k.fov });
/** A wood by a moon that hides most of its sun: each gap between the leaves throws the crescent on the ground. After cloud/many-suns (wood.rs, `floor`), whose trees and path were a stand-in; here they are a wood of the engine. */
const UNDER_CRESCENT = { id: 'eclipse-wood', name: 'Crescents of light under trees', on: 'p-oakwood', moon: [1.045, 0.36, 0.24], ahead: 1, down: 0.55 } as const;
function crescentWood(time: Moment): BodyScene {
  const scene = placeWorld(UNDER_CRESCENT.id, UNDER_CRESCENT.on, time), eye = eyeOf(scene, UNDER_CRESCENT.on);
  return { ...scene, seenIn: 'eye', spheres: [...scene.spheres, moonBefore(eye, scene.spheres[0]!, upOver(scene), UNDER_CRESCENT.moon)] };
}
const floorOf = (k: Kept): Kept => { const d = [k.look[0] - k.eye[0], k.look[1] - k.eye[1]], l = Math.hypot(d[0]!, d[1]!), { ahead, down } = UNDER_CRESCENT; return { ...k, look: [k.eye[0] + d[0]! / l * ahead, k.eye[1] + d[1]! / l * ahead, k.eye[2] - down] }; };
/** Where a place's camera stands, on the scene's axes, m. */
const eyeOf = (scene: BodyScene, maker: Maker): V3 => { const { ground } = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!, k = keptOf(maker), up = direction(...k.at), at = inFrame(standing(up, 0), k.eye as V3).map((x, i) => x + up[i]! * (scene.spheres.find(s => s.id === 'world')!.radiusM + k.level)) as V3; return [...convert({ frame: ground, cell: [0, 0, 0], offset: at }, scene.frame).offset] as V3; };
/** The camera of a landscape picture. */
const framed = (p: Picture, k: Kept): Kept => { const { at, az, el, lens } = p.look, w = wayOf(p, az, el), eye: V3 = [...at ?? k.eye]; return { ...k, eye, look: [eye[0] + w[0], eye[1] + w[1], eye[2] + w[2]], fov: 2 * Math.atan(18 / lens) / RAD }; };
const picture = (id: PictureId): Named => { const p = pictureOf(id), m = p.on; return { id, name: p.name, soon: () => isLiving(m) ? Promise.resolve() : groundSoon(m as StonyId), make: t => ({ ...placeWorld(id, m, t, undefined, id), film: p.film, printed: { stops: p.zone } }), up: upOver, camera: (s, k) => placeCamera(s, m, k, undefined, id) }; };
const effect = (n: string, e: Effect): Named => { const id = `effect-${n}`; return { id, name: e.name, soon: () => isLiving(e.on) ? Promise.resolve() : groundSoon(e.on as StonyId), make: t => ({ seenIn: 'eye', ...placeWorld(id, e.on, t, n) }), up: upOver, camera: (s, k) => placeCamera(s, e.on, k, n) }; };
const place = (kind: 'place' | 'ground' | 'fungi' | 'green' | 'small', m: Maker, soon: () => Promise<void>, plain: string = m): Named => { const id = `${kind}-${called(plain)}`; return { id, name: big(plain), soon, make: t => ({ ...placeWorld(id, m, t), ...isLiving(m) ? livingPrint(m) : isFungi(m) || isSmall(m) ? { seenIn: 'eye' as const } : stonyPrint(m as StonyId) }), up: upOver, camera: (s, k) => placeCamera(s, m, k) }; };

/** Up over a scene's place; it needs no height. A giant has no land: there as the imagined places have it (alien/worlds.ts `siteOf`). */
const upOver = (scene: BodyScene): V3 => { const { ground } = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!, p = scene.spheres.find(s => s.id === 'world')!.land?.place; return unit(convertVector([...direction(...p?.at ?? [0, 0.31, 0.27] as const)] as V3, ground, scene.frame)); };
/** The film of an imagined place; seas and the places seen from above wait for theirs. */
const printOf = (v: AlienSystem['view']): Partial<BodyScene> => isSea(v.id) || isAbove(v.id) ? { seenIn: 'eye' } : alienPrint(v);
const imagined = (a: AlienSystem): Named => ({ id: a.id, name: a.name, soon: a.soon, make: t => { const s = alienWorld(a.view, t); return { ...s, ...printOf(a.view), ...a.sensed && { sensed: a.sensed }, frame: { ...s.frame, id: a.id } }; }, up: upOver, camera: (s, k) => alienCamera(s, a.view, k) });
/** Each place in the film of its old picture (old-prints.ts); seas, small animals, fungi, effects of the air and auroras wait for theirs in the look `eye`. The atlas's are whole worlds and keep the look of those. */
export const NAMED: readonly Named[] = [
  ...ALIEN_SYSTEMS.map(imagined),
  ...[...AGE_CASTS, ...ELSE_CASTS].map((c): Named => ({ id: `age-${c}`, name: AGE_NAMES[c], soon: c.startsWith('ossar') ? townSoon : async () => {}, make: () => ({ ...ageWorld(c), ...agePrint(c) }), up: upOver, camera: (s, k) => ageCamera(s, c, k) })),
  ...LIVING_ALONE.map(m => place('place', m, async () => {})),
  ...STONY.map(m => place('ground', m, () => groundSoon(m as StonyId))),
  ...FUNGI_IDS.map(m => place(m.startsWith('m-') ? 'green' : 'fungi', m, async () => {}, m.slice(2))),
  ...SMALL_IDS.map((m): Named => { const p = place('small', m, async () => {}, m.slice(2)); return { ...p, name: `Small animals: ${m.slice(2).replaceAll('-', ' ')}`, make: t => ({ ...p.make(t), seenIn: 'eye' }) }; }),
  ...Object.entries(EFFECTS).map(([n, e]) => effect(n, e)),
  ...AURORA_WORLDS.map((a): Named => ({ ...a, make: t => ({ seenIn: 'eye', ...a.make(t) }) })),
  { id: UNDER_CRESCENT.id, name: UNDER_CRESCENT.name, soon: async () => {}, make: crescentWood, up: upOver, camera: (s, k) => placeCamera(s, UNDER_CRESCENT.on, k, undefined, undefined, floorOf(keptOf(UNDER_CRESCENT.on))) },
  ...PICTURE_IDS.map(picture),
  ...ATLAS.map((a): Named => ({ ...a, soon: async () => {}, up: () => [0, 0, 1] })),
];
/** Those that open by their names and stand in no list. */
export const UNLISTED: readonly Named[] = UNLISTED_SYSTEMS.map(imagined).map((n): Named => ({ ...n, make: t => ({ seenIn: 'eye', ...n.make(t) }) }));
const byId = new Map([...NAMED, ...UNLISTED].map(n => [n.id, n]));
export const namedPlace = (id: unknown): Named | undefined => typeof id === 'string' ? byId.get(id) : undefined;
/** Whether all of its ground can be asked for heights; asking sends for what is missing. */
export const stands = (s: BodyScene): boolean => systemFrames(s).solid.every(x => !x.waits);
