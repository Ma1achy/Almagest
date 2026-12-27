import type { PageEngine as Engine } from './page-engine';
import type { Sphere } from '../engine/body/scene';

export function onScreen(e: Engine, p: [number,number,number] | null): p is [number,number,number] {
  const c = e.view();
  return !!p && p[0] >= 0 && p[1] >= 0 && p[0] < c.width && p[1] < c.height;
}

export function targetAt(e: Engine, target: Pick<Sphere,'id'|'position'>, p: [number,number,number] | null): [number,number] | null {
  if (!onScreen(e,p)) return null;
  if (e.system?.spheres.some(s => s.id !== target.id && e.behind(s.id,target.position))) return null;
  return [p[0],p[1]];
}
