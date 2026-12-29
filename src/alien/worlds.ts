/**
 * The old alien places as worlds of the engine: a star, a planet with its own air (wild-worlds/airs.py; for alien-lands its view's thickness and haze), the place on it, and what else stands in
 * its sky, each where the old picture has it. Imagined: nobody meets one who does not ask for it by name.
 */
import { mat3ToQuat, type CameraState } from '../core/camera';
import { PC_PER_KM, childFrame, convert, convertVector } from '../core/frames';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../photometric/milky-way';
import { direction, faceOf } from '../photometric/body/land/cube';
import type { V3 } from '../photometric/body/light';
import { livingSphere } from '../photometric/body/living/scenes';
import type { Planet } from '../photometric/body/living/record';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../photometric/body/scene';
import { flightFrames, sceneFrame } from '../photometric/scene/frames';
import { broadAt } from '../ground/makers';
import { inFrame, standing } from '../engine/stand';
import { type AlienId, type AlienView, type LifeId, type StudioId, LIFE_RADIUS_M, isLife, isStudio, oldView, stageOf, isWild, homeWorld, sameWorld, HOMES, folkOf, folkRadius, isFolk, type FolkPlace } from './places';
import { readPlace } from './old/studio-life/place.ts';
import studio from './studio.json';
import { WILD } from './old/wild-worlds/record.ts';

type Air = Pick<Planet, 'pressure' | 'gases' | 'warmth' | 'haze' | 'hazeKind'>;
const SEA = { o2: 0.21, co2: 0.0004 };
/** Of wild-worlds/airs.py: pressure, gases, warmth at the ground, and the depth of all its hazes together. */
const AIRS: Partial<Record<string, Air>> = {
  basin: { pressure: 1e7, gases: { co2: 0.97 }, warmth: 483, haze: 0, hazeKind: 'dust' },
  limn: { pressure: 1.2e5, gases: { co2: 0.03 }, warmth: 279, haze: 0.19, hazeKind: 'salt' }, tethra: { pressure: 1.1e5, gases: SEA, warmth: 292, haze: 0.13, hazeKind: 'salt' }, dyad: { pressure: 7.5e4, gases: SEA, warmth: 291, haze: 0.085, hazeKind: 'dust' },
  halyard: { pressure: 8e5, gases: { co2: 0.4 }, warmth: 368, haze: 0.22, hazeKind: 'tar' }, mere: { pressure: 1.6e5, gases: { ch4: 0.05 }, warmth: 94, haze: 4.6, hazeKind: 'tar' }, salina: { pressure: 6.2e4, gases: SEA, warmth: 299, haze: 0.047, hazeKind: 'dust' },
  ebb: { pressure: 1.25e5, gases: SEA, warmth: 290, haze: 0.26, hazeKind: 'salt' }, nox: { pressure: 8.6e6, gases: { h2: 0.87, he: 0.13 }, warmth: 291, haze: 0.1, hazeKind: 'salt' }, aloft: { pressure: 1.43e5, gases: { h2: 0.86, he: 0.14 }, warmth: 294, haze: 0.05, hazeKind: 'salt' },
};
/** Share of each globe under water (globe.ts, by eye). */
const WATER: Partial<Record<ReturnType<typeof sameWorld> | AlienId, number>> = { simmer: 0.6, stillsea: 0.9,  limn: 0.25, tethra: 0.88, dyad: 0.25, halyard: 0.1, salina: 0.28, ebb: 0.62, sel: 0.35, vesper: 0.5, lyre: 0.3, rove: 0.8, pane: 0.2, keel: 0.5, umbra: 0.55, floor: 0.5, fungus: 0.5, patch: 0.5, belt: 0.5 };
/** The haze of the views of alien-lands (worlds.ts). */
const HAZE: Partial<Record<ReturnType<typeof sameWorld> | AlienId, number>> = { simmer: 0.30, basin: 0, stillsea: 0.05,  sel: 0.10, vesper: 0.13, lyre: 0.16, rove: 0.14, pane: 0.10, keel: 0.16, umbra: 0.08, floor: 0.12, fungus: 0.14, patch: 0.05, belt: 0.07 };
/** Middle of a place on the ground's cube, some way from the poles, and how its axes are turned. Under a ring of its own the place lies where the old picture has the ring: so far from the equator, which lies `toward`. */
function siteOf(id: AlienId): { at: [face: number, u: number, v: number]; heading: number } {
  const ring = isStudio(id) && stageOf(id).sky?.find(t => t.of === 'ring') as { lat: number; toward: number } | undefined;
  if (!ring) return { at: [0, 0.31, 0.27], heading: 0 };
  const a = ring.lat * RAD, { face, u, v } = faceOf([Math.cos(a) * Math.cos(0.3), Math.cos(a) * Math.sin(0.3), Math.sin(a)]);
  return { at: [face, u, v], heading: -(90 + ring.toward) * RAD };
}
const RAD = Math.PI / 180;
const SIGMA = 5.670e-8, SOLAR = 1361;

/** A star in the sky of the place: degrees from its x axis towards y, and up; K; light over full sun. */
export interface SkyLight { az: number; el: number; teff: number; flux: number }
function lightsOf(v: AlienView): SkyLight[] {
  const id = v.id;
  if (isStudio(id)) return stageOf(id).suns.filter(l => l.seen !== false).map(({ az, el, teff, flux }) => ({ az, el, teff, flux }));
  if (isWild(id)) return WILD[id]!.lights.filter(l => l.seen !== false).map(({ az, el, teff, flux }) => ({ az, el, teff, flux }));
  if (isLife(id)) { const { sky, cams } = readPlace(id), [az, el] = (v.cam && cams[v.cam]?.sun) || sky.sun, [teff, omega] = sky.star; return [{ az, el, teff, flux: omega * SIGMA * teff ** 4 / Math.PI / SOLAR }]; }
  if (isFolk(id)) { const { light } = folkOf(id).look.place, [az, el] = light.sun as [number, number]; return [{ az, el, teff: (light.K as number | undefined) ?? 5700, flux: ((light.bright as number | undefined) ?? 20) / 20 }]; }
  // Those views carry their sun with them.
  const view = oldView(v), [az, el] = view.sun as [number, number], w = HOMES[homeWorld(id)]!;
  // By night a moon stands for the star (alien-lands/forest.ts `night`): its light on the old scale, where a full sun is 19.6.
  if (view.orb) {
    // The star is behind the giant; its light stands at the brightest place of the ring.
    const [oa, oe, r] = view.orb as [number, number, number], x = (az - oa) * Math.cos(oe * RAD), y = el - oe, l = Math.hypot(x, y) || 1;
    return [{ az: oa + 1.01 * r * x / l / Math.cos(oe * RAD), el: oe + 1.01 * r * y / l, teff: 3300, flux: (view.star as number[])[1]! / 19.6 }];
  }
  if (view.night) return [{ az, el, teff: 4700, flux: (view.star as number[])[1]! / 19.6 }];
  return [{ az, el, teff: w.stars[0]!.teff, flux: w.stars[0]!.flux / SOLAR }];
}
/** Kinds of haze by the names of studio-worlds/airs.py. */
const HAZES: Record<string, Planet['hazeKind']> = { damp: 'damp', dust: 'dust', fine: 'fine', clear: 'clear', salt: 'spray', ice: 'ice', red: 'red', tar: 'tar', soot: 'soot', sulphur: 'sulphur' };
function studioPlanet(id: StudioId): Planet {
  const s = stageOf(id), a = s.air, all = Object.values(a.mix).reduce((x, y) => x + y, 0), of = (...k: string[]) => k.reduce((x, y) => x + (a.mix[y] ?? 0), 0) / all, most = [...a.haze].sort((x, y) => y[1] - x[1])[0], r = studio[id];
  return { seed: s.seed, gravity: s.g, age: r.age, water: s.water ? 0.4 : 0, warmth: a.T, pressure: 1e5 * a.p, gases: { co2: of('CO2'), o2: of('O2'), ch4: of('CH4'), h2: of('H2'), he: of('He', 'Ne'), so2: of('SO2') }, haze: a.haze.reduce((x, y) => x + y[1], 0), hazeKind: HAZES[most?.[0] ?? 'clear']!, day: 3600 * r.dayH, tilt: 0, ...r.locked && { still: true }, clouds: 'off' };
}
/** From the sky of a place of studio-life: depth of its gas and haze straight up at 0.55 um, and how fast the haze loses strength with wavelength. */
function lifePlanet(id: LifeId): Planet {
  const { sky } = readPlace(id), [haze, falls] = sky.haze;
  // One bar of our air over a square metre is 0.097 deep.
  return { seed: 7, gravity: 9.81, age: 4.2, water: readPlace(id).liquid ? 0.6 : 0, warmth: sky.warm ?? 285, pressure: 1.013e5 * sky.gas / 0.097, gases: SEA, haze, hazeKind: falls > 1.4 ? 'clear' : sky.white === undefined ? 'damp' : falls > 0.7 ? 'fine' : 'dust', day: 86400, tilt: 0, clouds: 'off' };
}
/** From the record of a people of one idea: its air is told in words, its thickness and haze in the light of its picture. */
function folkPlanet(id: FolkPlace): Planet {
  const { world: w, seed, look: { place: { light, water } } } = folkOf(id), bar = w.air.startsWith('none') ? 0 : +(/([\d.]+) bar/.exec(w.air)?.[1] ?? 1), co2 = /carbon dioxide/.test(w.air);
  return { seed, gravity: Math.max(0.02, 9.81 * w.g), age: 4.2, water: water ? 0.5 : 0, warmth: w.T + 273.15, pressure: bar && 1.013e5 * ((light.thick as number | undefined) ?? 1), gases: co2 ? { co2: 0.9 } : SEA, haze: light.haze as number, hazeKind: 'fine', day: 86400, tilt: 0, clouds: 'off' };
}
export function planetOf(id: AlienId): Planet {
  if (isFolk(id)) return folkPlanet(id);
  if (isStudio(id)) return studioPlanet(id);
  if (isLife(id)) return lifePlanet(id);
  const w = isWild(id) ? WILD[id]! : HOMES[homeWorld(id)]!, a: Air = AIRS[id] ?? AIRS[homeWorld(id)] ?? { pressure: w.p0, gases: SEA, warmth: w.T + 273.15, haze: HAZE[sameWorld(id)] ?? 0.1, hazeKind: 'salt' };
  return { seed: w.seed, gravity: w.g, age: 4.2, water: WATER[sameWorld(id)] ?? 0, day: w.day, tilt: 0, ...a, ...w.locked && { still: true }, ...id === 'aloft' && { giant: true } };
}
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };

export function alienWorld(view: AlienView): BodyScene {
  const { id } = view, radius = isFolk(id) ? folkRadius(id) : isStudio(id) ? stageOf(id).R : isLife(id) ? LIFE_RADIUS_M : (isWild(id) ? WILD[id]! : HOMES[homeWorld(id)]!).radius, site = siteOf(id), pc = 5.1, dir = galacticDirection(118, 24), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: V3 = [AU_M, 0, 0];
  const world: Sphere = livingSphere(planetOf(id), 'world', at, radius);
  if (world.land) world.land = { ...world.land, close: true, place: { maker: id, ...site, alien: view } };
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `alien-${id}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M }), scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [world] };
  // Everything in its sky is put where it stands over the place at this moment.
  const ground = systemFrames(scene).solid[0]!.ground, up = direction(...site.at), turn = standing(up, site.heading), foot = unit(convertVector([...up] as V3, ground, frame));
  const way = (az: number, el: number): V3 => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return unit(convertVector(inFrame(turn, [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]) as V3, ground, frame)); };
  const eye = foot.map((x, i) => at[i]! + x * radius) as V3, far = (d: V3, m: number): V3 => eye.map((x, i) => x + d[i]! * m) as V3;
  const suns = lightsOf(view).map((s, i): Sphere => { const radiusM = SUN_RADIUS_M * (s.teff < 4000 ? 0.3 : 1), sin = Math.sqrt(s.flux * SOLAR / (SIGMA * s.teff ** 4)); return { id: `sun ${'ab'[i]}`, position: far(way(s.az, s.el), radiusM / sin), radiusM, temperatureK: s.teff }; });
  scene.detailed = suns.length;
  scene.spheres = [...suns, world];
  if (id === 'tethra') {
    // The giant that it keeps one face to (wild-worlds/giant.py): tilted by 14 degrees in the sky, its rings open by 15.
    const radiusM = 1.05 * 6.991e7, d = way(96, 24), right = way(6, 0), c = cross(d, right), s = Math.sign(c[0] * foot[0] + c[1] * foot[1] + c[2] * foot[2]), roll = -14 * Math.PI / 180, open = 15 * Math.PI / 180;
    const pole = unit([0, 1, 2].map(i => (s * c[i]! * Math.cos(roll) + right[i]! * Math.sin(roll)) * Math.cos(open) - d[i]! * Math.sin(open)));
    scene.spheres.push({ id: 'giant', position: far(d, 4.3e8), radiusM, temperatureK: 0, albedo: 0.45, reflects: [[0.3, 0.2], [0.4, 0.30], [0.5, 0.46], [0.6, 0.56], [0.7, 0.55], [1, 0.35], [2.2, 0.05], [5, 0.05]], spin: { pole, periodS: 3.9e4 }, ring: { inner: 1.24 * radiusM, outer: 2.27 * radiusM, depth: 1.1, ice: 0.95, seed: 5, kelvin: 95 } });
  }
  // A dark giant stands before its star: what little light comes, comes round its rim, from where that shines most (umbra).
  if (isFolk(id)) { const o = (folkOf(id).look.place.light.orb as number[] | undefined) ?? []; for (let i = 0; i + 7 < o.length; i += 8) { const d = 4e8; scene.spheres.push({ id: `globe ${i / 8 + 1}`, position: far(way(o[i]!, o[i + 1]!), d), radiusM: d * Math.sin(o[i + 2]! * RAD), temperatureK: 0, albedo: 0.4, reflects: [[0.465, o[i + 5]!], [0.55, o[i + 4]!], [0.61, o[i + 3]!]] }); } }
  const orb = isFolk(id) || isStudio(id) || isLife(id) || isWild(id) ? undefined : oldView(view).orb as number[] | undefined;
  if (orb) { const d = 4e8; scene.spheres.push({ id: 'giant', position: far(way(orb[0]!, orb[1]!), d), radiusM: d * Math.sin(orb[2]! * RAD), temperatureK: 0, albedo: 0.3, reflects: [[0.465, 0.24], [0.55, 0.28], [0.61, 0.32]] }); }
  if (isStudio(id)) for (const t of stageOf(id).sky ?? []) hang(t as unknown as Hung);
  return scene;
  /** What else hangs in the sky of a place of studio-worlds (its sky.ts): a ring of its own, another globe. What shines there is a thing far off (hung.ts). */
  function hang(t: Hung): void {
    if (t.of === 'ring') { world.ring = { inner: t.in! * radius, outer: t.out! * radius, depth: 1.6, ice: 0.95, seed: t.seed ?? 3, kelvin: 120 }; return; }
    if (t.of === 'globe') { const d = 4e8; scene.spheres.push({ id: 'globe', position: far(way(t.az!, t.el!), d), radiusM: d * Math.sin(t.half! * RAD), temperatureK: 0, albedo: 0.3, reflects: [[0.465, (t.c[2] + t.c2[2]) / 2], [0.55, (t.c[1] + t.c2[1]) / 2], [0.61, (t.c[0] + t.c2[0]) / 2]] }); return; }
  }
}
interface Hung { of: string; c: V3; c2: V3; in?: number; out?: number; seed?: number; az?: number; el?: number; half?: number }
/** The camera of the old picture, in a scene of `alienWorld`; `kpcPerUnit`: of the galaxy round it. */
export function alienCamera(scene: BodyScene, view: AlienView, kpcPerUnit = MILKY_WAY_KPC_PER_UNIT): Partial<CameraState> {
  const old = oldView(view), known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), g = known.solid.find(s => s.ground.id.endsWith('/world/ground'))!, ball = scene.spheres.find(s => s.id === 'world')!, place = ball.land?.place, { at: mid, heading } = place ?? siteOf(view.id), up = direction(...mid), turn = standing(up, heading);
  // Heights of the place count from its level.
  const foot = ball.radiusM + (g.height?.(up) ?? 0) - (place ? broadAt(place.maker, [0, 0])[0]! : 0), put = (v: readonly number[]): V3 => inFrame(turn, v as V3).map((x, i) => x + up[i]! * foot) as V3;
  const eye = put(old.eye), back = unit(convertVector(eye.map((x, i) => x - put(old.look)[i]!) as V3, g.ground, frames.scene)), upS = unit(convertVector([...up] as V3, g.ground, frames.scene)), right = unit(cross(back, upS)), at = { frame: g.ground, cell: [0, 0, 0] as V3, offset: eye }, flyPos = [...convert(at, frames.scene).offset] as V3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: 360 / Math.PI * Math.atan(Math.tan(old.fov * Math.PI / 360) * old.size[1] / old.size[0]), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
