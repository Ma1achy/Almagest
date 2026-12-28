// source: cloud/buildings 18d744f11 living-ground/place.ts
import type { ground as recordGround } from '../../../life/alien/living-ground/place';
import { Mesh, UNIT, unit } from './kit';

export const ground: typeof recordGround = (scene, site, o) => {
  const bump = o.bump ?? 0.03;
  const soil = scene.material('floor' + bump, () => ({ kind: 2, refl: [1, 1, 1], rough: 0.95, f0: 0.02, bump }));
  const mesh = new Mesh(), n = o.n ?? 520;
  const axis = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n * 2 - 1;
    return Math.sign(t) * (Math.abs(t) * 0.02 + Math.abs(t) ** (o.reach > 4000 ? 2.6 : 3.2) * 0.98) * o.reach;
  });
  const span = (i: number) => axis[Math.min(n, i + 1)]! - axis[Math.max(0, i - 1)]!;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = o.eye[0] + axis[i]!, y = o.eye[1] + axis[j]!, p = site.at(x, y);
    const footprint = Math.max(span(i), span(j)) / 2;
    const z = p.z + (o.relief && footprint < 1 ? o.relief(x, y) : 0) + (o.lift?.(x, y, p, footprint) ?? 0);
    mesh.vert([x, y, z], unit([-p.gx, -p.gy, 1]), x, y, o.colour(x, y, p, footprint), 1 - (o.crowns?.(x, y, p, footprint) ?? 0));
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i;
    mesh.tri(a, a + 1, a + n + 2, soil);
    mesh.tri(a, a + n + 2, a + n + 1, soil);
  }
  scene.put(scene.single(mesh), UNIT);
};
