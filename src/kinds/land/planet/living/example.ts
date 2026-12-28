import { type WorldName, WORLDS, type Planet } from '../../../../makers/land/planet-sites/living/record';
import { type BodyScene, AU_M, livingSphere, SUN_RADIUS_M } from '../../../../engine/simulate/worlds/scene';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../../../makers/cosmos/galaxy/catalogue/milky-way';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { childFrame, PC_PER_KM } from '../../../../core/physics/frames/coordinates';
import { sceneFrame } from '../../../../universe/time/scene-frames';

const SIZES: Record<WorldName, { radiusM: number; au: number }> = { wet: { radiusM: 6.2e6, au: 1 }, dry: { radiusM: 3.39e6, au: 1.5 }, thick: { radiusM: 7.4e6, au: 0.9 }, giant: { radiusM: 6.0268e7, au: 9.58 } };
export const WORLD_NAMES = Object.keys(WORLDS) as WorldName[];
export function livingScene(name: WorldName, change: Partial<Planet> = {}): BodyScene {
  const pc = 3.2, dir = galacticDirection(40, 12), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), size = SIZES[name], at: Vector3 = [size.au * AU_M, 0, 0], world = livingSphere({ ...WORLDS[name], ...change }, 'world', at, size.radiusM);

  if (name === 'wet' && world.land) world.land = { ...world.land, grown: true, close: true };
  if (name === 'giant') world.ring = { inner: 1.236 * size.radiusM, outer: 2.27 * size.radiusM, depth: 1.1, ice: 0.93, seed: 7, kelvin: 90, like: 'saturn' };
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `${name}-world`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as Vector3, radius: 40 * AU_M });

  return { frame, detailed: 1, time: 0n, seenIn: 'eye', spheres: [
    { id: 'sun a', position: [0, 0, 0], radiusM: SUN_RADIUS_M, temperatureK: 5772 }, world,
    { id: 'moon', position: [at[0] - 0.6 * 60 * size.radiusM, 0.8 * 60 * size.radiusM, 0.05 * 60 * size.radiusM], radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12, spin: { pole: [0, 0, 1], periodS: 2.36e6 } },
  ] };
}
