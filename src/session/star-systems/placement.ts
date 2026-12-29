import { len, scale, sub } from '../../core/math/vec';
import { childFrame, PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import { recordSystem } from '../../engine/run/worlds/records';
import { AU_M } from '../../engine/simulate/worlds/scene';
import { acos, Chance } from '../../universe/systems/chance';
import { places } from '../../universe/systems/orbits/orbit';
import type { StarSystem, Vector3 } from '../../universe/systems/record';
import type { Moment } from '../../universe/time/clock';

export function outward(s: StarSystem): (v: readonly number[]) => Vector3 {
  const c = new Chance(s.spec.seed >>> 0, 0x5afe), tip = acos(1 - 2 * c.u(0, 0, 0)), n = 2 * Math.PI * c.u(0, 0, 1), st = Math.sin(tip), ct = Math.cos(tip), sn = Math.sin(n), cn = Math.cos(n);
  return v => { const x = v[0]!, y = -v[1]!, z = v[2]!; return [cn * x - sn * ct * y + sn * st * z, sn * x + cn * ct * y - cn * st * z, st * y + ct * z]; };
}

export const SYSTEM_ANCHOR_AU = 200;

export function systemAnchor(scene: Frame, offset: Vector3, id: string, reachM = 0): Frame {
  return childFrame(scene, { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset, radius: Math.max(SYSTEM_ANCHOR_AU * AU_M, reachM) });
}

export function systemFrame(s: StarSystem, scene: Frame, offset: Vector3, id = `system-${s.spec.seed}`, branchReachM = 0): Frame {
  const reachM = Math.max(branchReachM, ...[...s.bodies, ...s.pairs].map(b => 3 * (b.orbit?.a ?? 0)), ...s.bodies.map(b => b.fed || b.compact ? 200 * b.radius : b.birth ? 1e5 * AU_M : 0));
  return recordSystem(systemAnchor(scene, offset, id, reachM), s);
}

export type Axes = [Vector3, Vector3, Vector3];

export const orbitAxesInScene = (flip: SceneOrbits['flip']): Axes => [flip([1, 0, 0]), flip([0, 1, 0]), flip([0, 0, 1])];

export function orbitFrame(frame: Frame, axes: Axes): Frame {
  return childFrame(frame, { id: `${frame.id}/orbits`, kind: 'system', unitPc: frame.unitPc, rotation: axes.flat() });
}

export function sceneOrbits(system: StarSystem, moment: Moment) {
  const flip = outward(system), where = places(system, moment);
  const positionM = (id: string) => flip(where.get(id)!);
  const basisInScene = ([x, y, z]: Axes): Axes => [flip(x), scale(flip(y), -1), flip(z)];
  const distanceM = (id: string, eyeM: Vector3 | null) => eyeM ? len(sub(positionM(id), eyeM)) : AU_M;
  return { flip, where, positionM, basisInScene, distanceM, moment };
}

export type SceneOrbits = ReturnType<typeof sceneOrbits>;
