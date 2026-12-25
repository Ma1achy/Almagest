/**
 * The old alien places as worlds of the engine: a star, a planet with its own air (wild-worlds/airs.py; for alien-lands its view's thickness and haze), the place on it, and what else stands in
 * its sky, each where the old picture has it. Imagined: nobody meets one who does not ask for it by name.
 */
import { mat3ToQuat, type CameraState } from '../core/camera';
import { PC_PER_KM, childFrame, convert, convertVector } from '../core/frames';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../photometric/milky-way';
import { direction } from '../photometric/body/land/cube';
import type { V3 } from '../photometric/body/light';
import { livingSphere } from '../photometric/body/living/scenes';
import type { Planet } from '../photometric/body/living/record';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../photometric/body/scene';
import { flightFrames, sceneFrame } from '../photometric/scene/frames';
import { broadAt } from '../ground/makers';
import { inFrame, standing } from '../engine/stand';
import { type AlienId, type AlienView, alienScene, isWild } from './places';
import { WILD } from './old/wild-worlds/record.ts';
import { WORLDS } from './old/alien-lands/world.ts';

type Air = Pick<Planet, 'pressure' | 'gases' | 'warmth' | 'haze' | 'hazeKind'>;
const SEA = { o2: 0.21, co2: 0.0004 };
/** Of wild-worlds/airs.py: pressure, gases, warmth at the ground, and the depth of all its hazes together. */
const AIRS: Partial<Record<AlienId, Air>> = {
  limn: { pressure: 1.2e5, gases: { co2: 0.03 }, warmth: 279, haze: 0.19, hazeKind: 'salt' }, tethra: { pressure: 1.1e5, gases: SEA, warmth: 292, haze: 0.13, hazeKind: 'salt' }, dyad: { pressure: 7.5e4, gases: SEA, warmth: 291, haze: 0.085, hazeKind: 'dust' },
  halyard: { pressure: 8e5, gases: { co2: 0.4 }, warmth: 368, haze: 0.22, hazeKind: 'tar' }, mere: { pressure: 1.6e5, gases: { ch4: 0.05 }, warmth: 94, haze: 4.6, hazeKind: 'tar' }, salina: { pressure: 6.2e4, gases: SEA, warmth: 299, haze: 0.047, hazeKind: 'dust' },
  ebb: { pressure: 1.25e5, gases: SEA, warmth: 290, haze: 0.26, hazeKind: 'salt' }, nox: { pressure: 8.6e6, gases: { h2: 0.87, he: 0.13 }, warmth: 291, haze: 0.1, hazeKind: 'salt' }, aloft: { pressure: 1.43e5, gases: { h2: 0.86, he: 0.14 }, warmth: 294, haze: 0.05, hazeKind: 'salt' },
};
/** Share of each globe under water (globe.ts, by eye). */
const WATER: Partial<Record<AlienId, number>> = { limn: 0.25, tethra: 0.88, dyad: 0.25, halyard: 0.1, salina: 0.28, ebb: 0.62, sel: 0.35, vesper: 0.5, lyre: 0.3, rove: 0.8, pane: 0.2, keel: 0.5, umbra: 0.55 };
/** The haze of the views of alien-lands (worlds.ts). */
const HAZE: Partial<Record<AlienId, number>> = { sel: 0.10, vesper: 0.13, lyre: 0.16, rove: 0.14, pane: 0.10, keel: 0.16, umbra: 0.08 };
/** Its middle on the ground's cube: some way from the poles. */
const SITE: [number, number, number] = [0, 0.31, 0.27];
const SIGMA = 5.670e-8, SOLAR = 1361;

/** A star in the sky of the place: degrees from its x axis towards y, and up; K; light over full sun. */
export interface SkyLight { az: number; el: number; teff: number; flux: number }
function lightsOf(v: AlienView): SkyLight[] {
  const id = v.id;
  if (isWild(id)) return WILD[id]!.lights.filter(l => l.seen !== false).map(({ az, el, teff, flux }) => ({ az, el, teff, flux }));
  // Those views carry their sun with them.
  const { view } = alienScene(v), [az, el] = view.sun as [number, number], w = WORLDS[id === 'umbra' ? 'holm' : id]!;
  return [{ az, el, teff: w.stars[0]!.teff, flux: w.stars[0]!.flux / SOLAR }];
}
export function planetOf(id: AlienId): Planet {
  const w = isWild(id) ? WILD[id]! : WORLDS[id === 'umbra' ? 'holm' : id]!, a: Air = AIRS[id] ?? { pressure: w.p0, gases: SEA, warmth: w.T + 273.15, haze: HAZE[id] ?? 0.1, hazeKind: 'salt' };
  return { seed: w.seed, gravity: w.g, age: 4.2, water: WATER[id] ?? 0, day: w.day, tilt: 0, ...a, ...w.locked && { still: true }, ...id === 'aloft' && { giant: true } };
}
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };

export function alienWorld(view: AlienView): BodyScene {
  const { id } = view, w = isWild(id) ? WILD[id]! : WORLDS[id === 'umbra' ? 'holm' : id]!, pc = 5.1, dir = galacticDirection(118, 24), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: V3 = [AU_M, 0, 0];
  const world: Sphere = livingSphere(planetOf(id), 'world', at, w.radius);
  if (world.land) world.land = { ...world.land, close: true, place: { maker: id, at: SITE, heading: 0, alien: view } };
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `alien-${id}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M }), scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [world] };
  // Everything in its sky is put where it stands over the place at this moment.
  const ground = systemFrames(scene).solid[0]!.ground, up = direction(...SITE), turn = standing(up, 0), foot = unit(convertVector([...up] as V3, ground, frame));
  const way = (az: number, el: number): V3 => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return unit(convertVector(inFrame(turn, [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]) as V3, ground, frame)); };
  const eye = foot.map((x, i) => at[i]! + x * w.radius) as V3, far = (d: V3, m: number): V3 => eye.map((x, i) => x + d[i]! * m) as V3;
  const suns = lightsOf(view).map((s, i): Sphere => { const radiusM = SUN_RADIUS_M * (s.teff < 4000 ? 0.3 : 1), sin = Math.sqrt(s.flux * SOLAR / (SIGMA * s.teff ** 4)); return { id: `sun ${'ab'[i]}`, position: far(way(s.az, s.el), radiusM / sin), radiusM, temperatureK: s.teff }; });
  scene.detailed = suns.length;
  scene.spheres = [...suns, world];
  if (id === 'tethra') {
    // The giant that it keeps one face to (wild-worlds/giant.py): tilted by 14 degrees in the sky, its rings open by 15.
    const radiusM = 1.05 * 6.991e7, d = way(96, 24), right = way(6, 0), c = cross(d, right), s = Math.sign(c[0] * foot[0] + c[1] * foot[1] + c[2] * foot[2]), roll = -14 * Math.PI / 180, open = 15 * Math.PI / 180;
    const pole = unit([0, 1, 2].map(i => (s * c[i]! * Math.cos(roll) + right[i]! * Math.sin(roll)) * Math.cos(open) - d[i]! * Math.sin(open)));
    scene.spheres.push({ id: 'giant', position: far(d, 4.3e8), radiusM, temperatureK: 0, albedo: 0.45, reflects: [[0.3, 0.2], [0.4, 0.30], [0.5, 0.46], [0.6, 0.56], [0.7, 0.55], [1, 0.35], [2.2, 0.05], [5, 0.05]], spin: { pole, periodS: 3.9e4 }, ring: { inner: 1.24 * radiusM, outer: 2.27 * radiusM, depth: 1.1, ice: 0.95, seed: 5, kelvin: 95 } });
  }
  return scene;
}
/** The camera of the old picture, in a scene of `alienWorld`; `kpcPerUnit`: of the galaxy round it. */
export function alienCamera(scene: BodyScene, view: AlienView, kpcPerUnit = MILKY_WAY_KPC_PER_UNIT): Partial<CameraState> {
  const old = alienScene(view).view, known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), g = known.solid.find(s => s.ground.id.endsWith('/world/ground'))!, up = direction(...SITE), turn = standing(up, 0), ball = scene.spheres.find(s => s.id === 'world')!, place = ball.land?.place;
  // Heights of the place count from its level.
  const foot = ball.radiusM + (g.height?.(up) ?? 0) - (place ? broadAt(place.maker, [0, 0])[0]! : 0), put = (v: readonly number[]): V3 => inFrame(turn, v as V3).map((x, i) => x + up[i]! * foot) as V3;
  const eye = put(old.eye), back = unit(convertVector(eye.map((x, i) => x - put(old.look)[i]!) as V3, g.ground, frames.scene)), upS = unit(convertVector([...up] as V3, g.ground, frames.scene)), right = unit(cross(back, upS)), at = { frame: g.ground, cell: [0, 0, 0] as V3, offset: eye }, flyPos = [...convert(at, frames.scene).offset] as V3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: 360 / Math.PI * Math.atan(Math.tan(old.fov * Math.PI / 360) * old.size[1] / old.size[0]), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
