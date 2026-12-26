import type { BodyFrame } from '../../body/frame';
import { pathGroup, pathHole, type V3 } from './path';
import { SUN_KM, type Bent } from './scene';

export const up = (v: readonly number[]): V3 => [v[0]!, -v[1]!, v[2]!];

export function pathScene(b: Extract<Bent, { kind: 'path' }>, f: BodyFrame) {
  const at = (id: string) => {
    const i = f.order.findIndex(s => s.id === id);
    return i < 0 ? null : { s: f.order[i]!, km: up(f.eyeKm[i]!) };
  };
  const holes = b.holes.flatMap(h => {
    const p = at(h.ball);
    return p ? [{ ...h, km: p.km }] : [];
  });
  if (holes.length !== b.holes.length) return null;
  // source: GM/c² of all the holes, SUN_KM in scene.ts.
  const all = holes.reduce((a, h) => a + h.suns, 0), radiusKm = all * SUN_KM;
  const made = holes.map(h => pathHole(h.km.map(x => x / radiusKm) as V3, h.suns / all,
    h.spin && up(f.view(h.spin)).map(x => x * Math.hypot(...h.spin!) / (Math.hypot(...f.view(h.spin!)) || 1)) as V3));
  return { at, radiusKm, holes: b.group ? pathGroup(made, b.group, 1) : made };
}
