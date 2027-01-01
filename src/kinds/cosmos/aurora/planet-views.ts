import { succeeded } from '../../../core/result';
import { livingSphere, type BodyScene, systemFrames, AU_M, SUN_RADIUS_M } from '../../../engine/simulate/worlds/scene';
import type { Globe, GlobeName } from '../../../makers/cosmos/aurora/curtains';
import { GLOBES } from './index';
import { JUPITER } from '../../../makers/land/planet-sites/living/record';
import type { Moment } from '../../../universe/time/clock';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../../makers/cosmos/galaxy/catalogue/milky-way';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { childFrame, PC_PER_KM, convertVector, convert } from '../../../core/physics/frames/coordinates';
import { sceneFrame, flightFrames } from '../../../universe/time/scene-frames';
import { each } from '../../../core/math/geometry/components';
import { unit, cross } from '../../../engine/simulate/worlds/light/eclipse';
import { type CameraState } from '../../../engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';

type Planet = Parameters<typeof livingSphere>[0];
export function auroraWorlds(WORLDS: Record<'wet' | 'dry' | 'giant', Planet>) {
  const upright = { tilt: 0, lean: 0 };
  // source: cloud/planet-aurora, worlds.py, VIEWS. shown multiplies cd m-2.
  const WORLD: Record<GlobeName, { shown: number; name: string; planet: Planet; au: number; star?: readonly [kelvin: number, suns: number] }> = {
    earth: { shown: 30, name: 'Earth in a storm of aurora', planet: { ...WORLDS.wet, ...upright }, au: 1 },
    flare: { shown: 5, name: 'Aurora by a flaring red dwarf', planet: { ...WORLDS.wet, ...upright }, au: 0.067, star: [3000, 0.2] },
    jupiter: { shown: 22, name: 'Aurora of Jupiter', planet: { ...JUPITER, ...upright }, au: 5.2 },
    'uranus-north': { shown: 120, name: 'Aurora of Uranus', planet: { ...WORLDS.giant, ...upright, like: 'uranus', seed: 6, gravity: 8.87, warmth: 59, day: 62064, flattening: 0.02293 }, au: 19.2 },
    'uranus-south': { shown: 120, name: 'Aurora of Uranus, the small oval', planet: { ...WORLDS.giant, ...upright, like: 'uranus', seed: 6, gravity: 8.87, warmth: 59, day: 62064, flattening: 0.02293 }, au: 19.2 },
    mars: { shown: 170, name: 'Aurora of Mars', planet: { ...WORLDS.dry, ...upright }, au: 1.52 },
  };
  const groundOf = (scene: BodyScene) => systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!.ground;
  function sceneOf(n: GlobeName, time: Moment): BodyScene {
    const g: Globe = GLOBES[n], w = WORLD[n], pc = 4.1, dir = galacticDirection(110, 30), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), at: Vector3 = [w.au * AU_M, 0, 0], [kelvin, suns] = w.star ?? [5772, 1], world = { ...livingSphere(w.planet, 'world', at, 1e3 * g.radiusKm), aurora: { globe: n } };
    const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `aurora-${n}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: each(i => SUN_POSITION[i]! + dir[i]! * k), radius: 60 * AU_M }), scene: BodyScene = { frame, detailed: 1, time, seenIn: 'world', greyAt: 0.18 / w.shown, spheres: [world] };
    const to = unit(convertVector([...g.star] as Vector3, groundOf(scene), frame)); scene.spheres = [{ id: 'sun a', position: each(i => at[i]! + to[i]! * w.au * AU_M), radiusM: suns * SUN_RADIUS_M, temperatureK: kelvin }, world]; return scene;
  }
  function cameraOf(scene: BodyScene, n: GlobeName, kpcPerUnit: number): Partial<CameraState> {
    const g: Globe = GLOBES[n], frames = flightFrames(kpcPerUnit, systemFrames(scene)), ground = groundOf(scene), m = 1e3 * g.radiusKm, seen = (v: readonly number[]) => unit(convertVector(each(i => v[i]!), ground, frames.scene)), back = seen(g.cam.map((x, i) => x - g.look[i]!)), right = unit(cross(seen([0, 0, 1]), back));
    const at = { frame: ground, cell: [0, 0, 0] as Vector3, offset: each(i => g.cam[i]! * m) }, flyPos = [...convert(at, frames.scene).offset] as Vector3, R = Math.PI / 180;
    // source: worlds.py, horizontal angle at 16 by 10.
    return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), fovYDeg: 2 / R * Math.atan(Math.tan(g.fov * R / 2) * 0.625), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
  }
  return (Object.keys(WORLD) as GlobeName[]).map(n => ({ id: `aurora-${n}`, name: WORLD[n].name, soon: async () => succeeded(undefined), make: (t: Moment) => sceneOf(n, t), up: (s: BodyScene): Vector3 => unit(convertVector([0, 0, 1], groundOf(s), s.frame)), camera: (s: BodyScene, k: number) => cameraOf(s, n, k) }));
}
