/** Whole worlds under their ovals, each from the camera of its old picture (cloud/planet-aurora, worlds.py), with its star where it stood. The ball itself is the engine's own for such a world. */
import { mat3ToQuat, type CameraState } from '../core/camera';
import { PC_PER_KM, childFrame, convert, convertVector } from '../core/frames';
import type { V3 } from '../photometric/body/light';
import { WORLDS, type Planet } from '../photometric/body/living/record';
import { livingSphere } from '../photometric/body/living/scenes';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene } from '../photometric/body/scene';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../photometric/milky-way';
import { flightFrames, sceneFrame } from '../photometric/scene/frames';
import type { Moment } from '../universe/clock';
import { GLOBES, type Globe, type GlobeName } from './index';

const upright = { tilt: 0, lean: 0 };
/** `shown`: by how much the old picture multiplied cd m-2 (worlds.py, VIEWS). */
const WORLD: Record<GlobeName, { shown: number; name: string; planet: Planet; au: number; star?: readonly [kelvin: number, suns: number] }> = {
  earth: { shown: 30, name: 'Earth in a storm of aurora', planet: { ...WORLDS.wet, ...upright }, au: 1 },
  /** Theoretical: an Earth close to a red dwarf that flares, with two thirds of our sunlight. */
  flare: { shown: 5, name: 'Aurora by a flaring red dwarf', planet: { ...WORLDS.wet, ...upright }, au: 0.067, star: [3000, 0.2] },
  jupiter: { shown: 22, name: 'Aurora of Jupiter', planet: { ...WORLDS.giant, ...upright, like: 'jupiter', seed: 5, gravity: 24.8, warmth: 124, day: 35730 }, au: 5.2 },
  'uranus-north': { shown: 120, name: 'Aurora of Uranus', planet: { ...WORLDS.giant, ...upright, like: 'uranus', seed: 6, gravity: 8.87, warmth: 59, day: 62064 }, au: 19.2 },
  'uranus-south': { shown: 120, name: 'Aurora of Uranus, the small oval', planet: { ...WORLDS.giant, ...upright, like: 'uranus', seed: 6, gravity: 8.87, warmth: 59, day: 62064 }, au: 19.2 },
  mars: { shown: 170, name: 'Aurora of Mars', planet: { ...WORLDS.dry, ...upright }, au: 1.52 },
};
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as V3; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const groundOf = (scene: BodyScene) => systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!.ground;
function sceneOf(n: GlobeName, time: Moment): BodyScene {
  const g: Globe = GLOBES[n], w = WORLD[n], pc = 4.1, dir = galacticDirection(110, 30), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: V3 = [w.au * AU_M, 0, 0], [kelvin, suns] = w.star ?? [5772, 1], world = { ...livingSphere(w.planet, 'world', at, 1e3 * g.radiusKm), aurora: { globe: n } };
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `aurora-${n}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as unknown as V3, radius: 60 * AU_M }), scene: BodyScene = { frame, detailed: 1, time, seenIn: 'world', greyAt: 0.18 / w.shown, spheres: [world] };
  const to = unit(convertVector([...g.star] as V3, groundOf(scene), frame)); scene.spheres = [{ id: 'sun a', position: at.map((x, i) => x + to[i]! * w.au * AU_M) as unknown as V3, radiusM: suns * SUN_RADIUS_M, temperatureK: kelvin }, world]; return scene;
}
function cameraOf(scene: BodyScene, n: GlobeName, kpcPerUnit: number): Partial<CameraState> {
  const g: Globe = GLOBES[n], frames = flightFrames(kpcPerUnit, systemFrames(scene)), ground = groundOf(scene), m = 1e3 * g.radiusKm, seen = (v: readonly number[]) => unit(convertVector([...v] as unknown as V3, ground, frames.scene)), back = seen(g.cam.map((x, i) => x - g.look[i]!)), right = unit(cross(seen([0, 0, 1]), back));
  const at = { frame: ground, cell: [0, 0, 0] as V3, offset: g.cam.map(x => x * m) as unknown as V3 }, flyPos = [...convert(at, frames.scene).offset] as V3, R = Math.PI / 180;
  // The old pictures were 16 by 10, their angle counted across.
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: 2 / R * Math.atan(Math.tan(g.fov * R / 2) * 0.625), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
export const AURORA_WORLDS = (Object.keys(WORLD) as GlobeName[]).map(n => ({ id: `aurora-${n}`, name: WORLD[n].name, soon: async () => {}, make: (t: Moment) => sceneOf(n, t), up: (s: BodyScene): V3 => unit(convertVector([0, 0, 1], groundOf(s), s.frame)), camera: (s: BodyScene, k: number) => cameraOf(s, n, k) }));
