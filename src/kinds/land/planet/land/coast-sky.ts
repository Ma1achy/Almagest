import { SUN_RADIUS_M, AU_M, type BodyScene, type Sphere } from '../../../../engine/simulate/worlds/scene';
import { SUN_K, type OldSkyOver } from '../../../../engine/render/worlds/light/skies';
import { landScene, LAND_VIEWS } from './views';
import { unit, dot, cross } from '../../../../engine/simulate/worlds/light/eclipse';
import type { Vector3 } from '../../../../core/physics/light/sunlight';

// source: cloud/many-suns, tools/objects/one-world/world/shots
const RAD = Math.PI / 180;
export const halfWidth = (kelvin: number, light: number): number => Math.asin(SUN_RADIUS_M / AU_M * Math.sqrt(light) * (SUN_K / kelvin) ** 2);
export function skyOver(id: string, s: OldSkyOver): BodyScene {
  const base = landScene(LAND_VIEWS.find(v => v.id === 'water-coast-air')!), world = base.spheres.find(x => x.id === 'world')!, old = base.look!;
  const vec3 = (fn: (i: number) => number): Vector3 => [fn(0), fn(1), fn(2)];
  const up = unit(old.eye.map((x, i) => x - world.position[i]!));
  const f = unit(old.fwd.map((x, i) => x - up[i]! * dot(old.fwd, up)));
  const right = cross(f, up);
  const way = (el: number, az: number): Vector3 => vec3(i => Math.cos(el * RAD) * (Math.cos(az * RAD) * f[i]! + Math.sin(az * RAD) * right[i]!) + Math.sin(el * RAD) * up[i]!);
  const eye = vec3(i => world.position[i]! + (world.radiusM + s.highM) * up[i]!);
  const on = (w: Vector3, far: number): Vector3 => vec3(i => eye[i]! + far * w[i]!);
  const suns = s.suns.map(([el, az, kelvin, light], k): Sphere => {
    const far = (1 + 0.4 * k) * AU_M, w = way(el, az), z = unit(cross(w, up)), x = unit(cross(z, w)), radiusM = far * Math.sin(halfWidth(kelvin, light));

    return { id: `sun ${'ab'[k]}`, position: on(w, far), radiusM, temperatureK: kelvin, star: { seed: 31 + k, gravity: 274 * (SUN_RADIUS_M / radiusM) ** 0.5, day: 2.19e6, axes: [...x, ...cross(z, x), ...z] } };
  });
  const moons: Sphere[] = [];
  if (s.moon) { const [size, r, u] = s.moon, [el, az, K, l] = s.suns[0]!, half = halfWidth(K, l), far = 3.8e8; moons.push({ id: 'moon', position: on(way(el + u * half / RAD, az + r * half / RAD / Math.cos(el * RAD)), far), radiusM: far * Math.sin(size * half), temperatureK: 0, albedo: 0.12 }); }
  const { exposed: _e, greyAt: _g, share: _s, film: _f, drew: _d, white: _w, ...plain } = base; void [_e, _g, _s, _f, _d, _w];
  return { ...plain, frame: { ...base.frame, id }, detailed: suns.length, seenIn: 'eye', look: { eye, fwd: way(s.pitch, 0), up: unit(up.map((x, i) => x - way(s.pitch, 0)[i]! * dot(up, way(s.pitch, 0)))), fov: 2 / RAD * Math.atan(Math.tan(s.wide * RAD / 2) * 9 / 16) }, spheres: [...suns, world, ...moons] };
}
