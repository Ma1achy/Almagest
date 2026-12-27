/**
 * The old alien places as worlds of the engine: a star, a planet with its own air (wild-worlds/airs.py; for alien-lands its view's thickness and haze), the place on it, and what else stands in
 * its sky, each where the old picture has it. Imagined: nobody meets one who does not ask for it by name.
 */
import { mat3ToQuat, type CameraState } from '../../../core/camera/state';
import { PC_PER_KM, childFrame, convert, convertVector } from '../../../core/camera/frames';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../galaxy/catalogue/milky-way';
import { direction, faceOf } from '../../../core/math/cube';
import type { V3 } from '../../../core/light/sunlight';
import { airOf, rayleigh, type Planet } from '../../../kinds/planet/living/record';
import { gasScaleM } from '../../../core/matter/gas-scale';
import { livingSphere, AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../../../engine/worlds/scene';
import { flightFrames, sceneFrame } from '../../../universe/time/scene-frames';
import { spotOf } from '../../ground/kept';
import { inFrame, standing } from '../../../engine/level/stand';
import { type AlienId, type AlienView, type LifeId, type StudioId, LIFE_RADIUS_M, isLife, isStudio, oldView, stageOf, isWild, homeWorld, sameWorld, folkOf, folkRadius, isFolk, type FolkPlace, cousinRadius, DARK_RADIUS_M } from './index';
import { HOMES } from './homes';
import { readPlace } from '../studio-life/place.ts';
import studio from './studio.json';
import { isCousin } from './cousins';
import { type OtherId, isOther, otherSky } from '../life/others';
import { ISLE_WORLD, isIsle, isleOf, isleSky } from '../../alien-seas/isles';
import { isSea, seaOf, seaSeen } from '../../alien-seas/places';
import { isDark, rockPlaceOf } from '../rock-world/index';
import { HOME, airAt, pull } from '../rock-world/globe.ts';
import { WORLDS as NEAR } from '../earth-cousins/worlds.ts';
import { PLACES } from '../wild-worlds/places.ts';
import { WILD } from '../wild-worlds/record.ts';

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
const WATER: Partial<Record<ReturnType<typeof sameWorld> | AlienId, number>> = { simmer: 0.6, stillsea: 0.9, limn: 0.25, tethra: 0.88, dyad: 0.25, halyard: 0.1, salina: 0.28, ebb: 0.62, flood: 0.62, sel: 0.35, vesper: 0.5, lyre: 0.3, rove: 0.8, pane: 0.2, keel: 0.5, umbra: 0.55, floor: 0.5, fungus: 0.5, patch: 0.5, belt: 0.5, table: 0.5 };
/** The haze of the views of alien-lands (worlds.ts). */
const HAZE: Partial<Record<ReturnType<typeof sameWorld> | AlienId, number>> = { simmer: 0.30, basin: 0, stillsea: 0.05, sel: 0.10, vesper: 0.13, lyre: 0.16, rove: 0.14, pane: 0.10, keel: 0.16, umbra: 0.08, floor: 0.12, fungus: 0.14, patch: 0.05, belt: 0.07, table: 0.065 };
/** What the water of a place takes, 1/m at 0.61, 0.55 and 0.465 um: the numbers its maker gave its sheet of water (makers/alien/wild-worlds/places.ts, makers/alien/lands/worlds.ts); of studio-worlds the stage tells it. */
const TAKES: Partial<Record<AlienId, readonly [number, number, number]>> = { limn: [0.9, 0.5, 0.55], tethra: [0.55, 0.16, 0.12], mere: [0.10, 0.22, 0.6], salina: [0.55, 0.13, 0.07], ebb: [0.62, 0.36, 0.42], flood: [0.62, 0.36, 0.42], nox: [1.3, 0.55, 0.42], rove: [1.0, 0.55, 0.8] };
const wildOf = (id: AlienId) => WILD[PLACES[id]!.world]!;
/** A place without one kept, or one that is being looked for: some way from the pole, or under a ring of its own where the old picture has the ring, so far from the equator, which lies `toward`; `east`: radians along the same latitude. */
export function firstSite(id: AlienId, east = 0): { at: [face: number, u: number, v: number]; heading: number } {
  const ring = isStudio(id) && stageOf(id).sky?.find(t => t.of === 'ring') as { lat: number; toward: number } | undefined, a = ring ? ring.lat * RAD : 0.2539, o = (ring ? 0.3 : 0.3006) + east;
  const { face, u, v } = faceOf([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]);
  return { at: ring || east ? [face, u, v] : [0, 0.31, 0.27], heading: ring ? -(90 + ring.toward) * RAD : 0 };
}
/** Where a place lies on its globe, on the ground's cube, and its level over it, m: on low even land, or in open water if it has the sea round it (tests/unit/makers/alien/sites.test.ts finds it). */
function siteOf(id: AlienId): { at: [face: number, u: number, v: number]; heading: number; level?: number } {
  const first = firstSite(id), kept = spotOf(id);
  return kept ? { ...first, ...kept } : isSea(id) ? { ...first, level: 0 } : first;
}
const RAD = Math.PI / 180;
const SIGMA = 5.670e-8, SOLAR = 1361;

/** A star in the sky of the place: degrees from its x axis towards y, and up; K; light over full sun. */
export interface SkyLight { az: number; el: number; teff: number; flux: number }
function lightsOf(v: AlienView): SkyLight[] {
  const id = v.id;
  if (isStudio(id)) return stageOf(id).suns.filter(l => l.seen !== false).map(({ az, el, teff, flux }) => ({ az, el, teff, flux }));
  if (isWild(id)) return wildOf(id).lights.filter(l => l.seen !== false).map(({ az, el, teff, flux }) => ({ az, el, teff, flux }));
  if (isLife(id)) { const { sky, cams } = readPlace(id), [az, el] = (v.cam && cams[v.cam]?.sun) || sky.sun, [teff, omega] = sky.star; return [{ az, el, teff, flux: omega * SIGMA * teff ** 4 / Math.PI / SOLAR }]; }
  if (isFolk(id)) { const { light } = folkOf(id).look.place, [az, el] = light.sun as [number, number]; return [{ az, el, teff: (light.K as number | undefined) ?? 5700, flux: ((light.bright as number | undefined) ?? 20) / 20 }]; }
  if (isOther(id)) { const [az, el] = oldView(v).sun as [number, number], [teff, omega] = otherSky(id).star; return [{ az, el, teff, flux: omega * SIGMA * teff ** 4 / Math.PI / SOLAR }]; }
  if (isDark(id)) { const [az, el] = oldView(v).sun as [number, number]; return [{ az, el, teff: HOME.teff, flux: HOME.flux / SOLAR }]; }
  // By night a moon stands for the star, as in the old view.
  if (isIsle(id)) { const { az, el, gain } = isleSky(isleOf(id)); return [{ az, el, teff: ISLE_WORLD.star, flux: ISLE_WORLD.flux * gain / SOLAR }]; }
  // Under ice only what passes it comes down.
  if (isSea(id)) { const { sun: [az, el], world, gain, lid, pass } = seaSeen(seaOf(id)); return [{ az, el, teff: world.star, flux: world.flux * gain * (lid ? pass : 1) / SOLAR }]; }
  if (isCousin(id)) { const [az, el] = oldView(v).sun as [number, number]; return [{ az, el, teff: NEAR[id]!.star, flux: NEAR[id]!.light }]; }
  // Those views carry their sun with them.
  const view = oldView(v), [az, el] = view.sun as [number, number], w = HOMES[homeWorld(id)]!;
  // By night a moon stands for the star (makers/alien/lands/forest.ts `night`): its light on the old scale, where a full sun is 19.6.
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
  return { seed: s.seed, gravity: s.g, age: r.age, water: s.water ? 0.4 : 0, ...s.water && { takes: s.water.deep as [number, number, number] }, warmth: a.T, pressure: 1e5 * a.p, gases: { co2: of('CO2'), o2: of('O2'), ch4: of('CH4'), h2: of('H2'), he: of('He', 'Ne'), so2: of('SO2') }, haze: a.haze.reduce((x, y) => x + y[1], 0), hazeKind: HAZES[most?.[0] ?? 'clear']!, day: 3600 * r.dayH, tilt: 0, ...r.locked && { still: true }, clouds: 'off' };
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
/** By its record (makers/alien/other-life/places.ts): warmth, bars, pull; what it is of, as far as the engine has a word for it. */
function otherPlanet(id: OtherId): Planet {
  const { at, haze, falls } = otherSky(id);
  return { seed: 7, gravity: at.g, age: 4.2, water: 0, warmth: at.T, pressure: 1.013e5 * at.p, gases: id === 'press' ? { co2: 0.96 } : id === 'tallow' ? { ch4: 0.05 } : { co2: 0.05, o2: at.oxygen ?? 0 }, haze, hazeKind: id === 'tallow' ? 'tar' : id === 'slag' || id === 'moor' ? 'soot' : falls > 0.7 ? 'dust' : 'damp', day: 86400, tilt: 0, clouds: 'off' };
}
export function planetOf(id: AlienId): Planet {
  if (isFolk(id)) return folkPlanet(id);
  if (isStudio(id)) return studioPlanet(id);
  if (isLife(id)) return lifePlanet(id);
  if (isOther(id)) return otherPlanet(id);
  if (isDark(id)) {
    // Every place but the plain lies in a basin. The dust is what the old air had by the ground, 0.0015 for each metre.
    const a = airAt(HOME, rockPlaceOf(id) === 'plain' ? 0 : 4500), gases = { co2: HOME.gas.CO2!, so2: HOME.gas.SO2! };
    // Gas so dense scatters more than the engine's law of thin gas has it: the pressure is the one at which that law gives the old number.
    return { seed: HOME.seed, gravity: pull(HOME), age: 4.2, water: 0, warmth: HOME.T, pressure: a.scatter[1] * 1.380649e-23 * 0.88 * HOME.T / rayleigh(gases), gases, haze: 0.0015 * a.p / (a.rho * pull(HOME)), hazeKind: 'dust', day: HOME.day, tilt: 0, clouds: 'off' };
  }
  if (isIsle(id)) return { seed: ISLE_WORLD.seed, gravity: ISLE_WORLD.gravity, age: 4.2, water: 0.92, warmth: ISLE_WORLD.warmth, pressure: ISLE_WORLD.pressure, gases: SEA, haze: 0.1, hazeKind: 'salt', day: ISLE_WORLD.dayS, tilt: 0 };
  if (isSea(id)) { const { world: q, sea: { chl, cdom, silt, chalk }, dyes, milk } = seaSeen(seaOf(id)); return { seed: q.seed, gravity: q.gravity, age: 4.2, water: 0.92, warmth: q.warmth, /* Under 50 Pa the engine has no air, and no light goes into a sea. */ pressure: Math.max(q.pressure, 51), gases: q.oxygen ? SEA : { co2: 0.02 }, haze: 0.1, hazeKind: 'salt', day: q.dayS, tilt: 0, ...q.locked && { still: true }, sea: { chl, cdom, silt, chalk: chalk + milk, ...dyes.length && { dyes } } }; }
  if (isCousin(id)) { const w = NEAR[id]!; return { seed: w.seed, gravity: 9.81 * w.g, age: 4.2, water: 0.6, warmth: w.T + 273.15, pressure: 1.013e5 * w.air, gases: SEA, haze: 0.13, hazeKind: 'damp', day: 3600 * w.day, tilt: 0 }; }
  const w = isWild(id) ? wildOf(id) : HOMES[homeWorld(id)]!, a: Air = AIRS[id === 'flood' ? 'ebb' : id] ?? AIRS[homeWorld(id)] ?? { pressure: w.p0, gases: SEA, warmth: w.T + 273.15, haze: HAZE[sameWorld(id)] ?? 0.1, hazeKind: 'salt' };
  return { seed: w.seed, gravity: w.g, age: 4.2, water: WATER[sameWorld(id)] ?? 0, ...TAKES[id] && { takes: TAKES[id] }, day: w.day, tilt: 0, ...a, ...w.locked && { still: true }, ...id === 'aloft' && { giant: true } };
}
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };

/** The makers told the air where their place is. Where that lies high, on a globe without low land, the engine's numbers, which hold at the zero of height, are those that give the same air up there. */
function lifted(p: Planet, level: number): Planet {
  const air = airOf(p), up = air ? level / gasScaleM(air, p.gravity) : 0, k = Math.exp(up);
  return Math.abs(up) < 0.05 ? p : { ...p, pressure: p.pressure * k, haze: p.haze * k };
}
/** Its globe with the place on it, without anything else of the picture. */
export function alienBall(view: AlienView, at: V3 = [AU_M, 0, 0]): Sphere {
  const { id } = view, radius = isFolk(id) ? folkRadius(id) : isDark(id) ? DARK_RADIUS_M : isIsle(id) ? ISLE_WORLD.radiusM : isSea(id) ? seaSeen(seaOf(id)).world.radiusM : isStudio(id) ? stageOf(id).R : isLife(id) || isOther(id) ? LIFE_RADIUS_M : isCousin(id) ? cousinRadius(id) : (isWild(id) ? wildOf(id) : HOMES[homeWorld(id)]!).radius, site = siteOf(id), world = livingSphere(lifted(planetOf(id), site.level ?? 0), 'world', at, radius);
  if (world.land) world.land = { ...world.land, close: true, place: { maker: id, ...site, alien: view, ...isDark(id) && { rock: rockPlaceOf(id) }, ...isIsle(id) && { isle: isleOf(id) }, ...isSea(id) && { sea: seaOf(id), bed: true as const } } };
  return world;
}
/** `time`: the moment for which its sky is laid out. */
export function alienWorld(view: AlienView, time: BodyScene['time'] = 0n): BodyScene {
  const { id } = view, site = siteOf(id), pc = 5.1, dir = galacticDirection(118, 24), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: V3 = [AU_M, 0, 0];
  const world = alienBall(view, at), radius = world.radiusM;
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `alien-${id}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M }), scene: BodyScene = { frame, detailed: 1, time, spheres: [world] };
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
  const orb = isSea(id) || isFolk(id) || isDark(id) || isIsle(id) || isStudio(id) || isLife(id) || isOther(id) || isCousin(id) || isWild(id) ? undefined : oldView(view).orb as number[] | undefined;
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
  // Heights of the place count from its level, which is kept: on the page nobody can say it before the ground has come.
  const foot = ball.radiusM + (place?.level ?? 0), put = (v: readonly number[]): V3 => inFrame(turn, v as V3).map((x, i) => x + up[i]! * foot) as V3;
  const eye = put(old.eye), back = unit(convertVector(eye.map((x, i) => x - put(old.look)[i]!) as V3, g.ground, frames.scene)), upS = unit(convertVector([...up] as V3, g.ground, frames.scene)), right = unit(cross(back, upS)), at = { frame: g.ground, cell: [0, 0, 0] as V3, offset: eye }, flyPos = [...convert(at, frames.scene).offset] as V3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: 360 / Math.PI * Math.atan(Math.tan(old.fov * Math.PI / 360) * old.size[1] / old.size[0]), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
