import type { BodyFrame } from '../../../worlds/frame';
import { pathGroup, pathHole, type Vector3 } from '../path';
import { SUN_KM, type Bent } from '../view/scene';

export const flipY = (v: readonly number[]): Vector3 => [v[0]!, -v[1]!, v[2]!];
export function pathMasses(b: Extract<Bent,{kind:'path'}>, f: BodyFrame) {
  const at = (id: string) => {
    const i = f.order.findIndex(s => s.id === id);
    return i < 0 ? null : { s: f.order[i]!, km: flipY(f.eyeKm[i]!) };
  };
  const totalSuns = b.holes.reduce((a,h) => a+h.suns,0);
  const radiusKm = totalSuns*SUN_KM;
  const made = b.holes.flatMap(h => {
    const p = at(h.ball);
    if (!p) return [];
    const spin = h.spin && flipY(f.view(h.spin));
    const axis = spin && spin.map(x=>x*Math.hypot(...h.spin!)/(Math.hypot(...spin)||1)) as Vector3;
    return [pathHole(p.km.map(x=>x/radiusKm) as Vector3,h.suns/totalSuns,axis)];
  });
  if (made.length !== b.holes.length) return null;
  return { at, radiusKm, holes:b.group ? pathGroup(made,b.group,1) : made };
}
