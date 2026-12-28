// source: cloud/buildings 18d744f11 living-ground/place.ts
import type { water as recordWater } from '../../../life/alien/living-ground/place';
import { Mesh, UNIT } from './kit';

export const water: typeof recordWater = (scene, zM, reachM, centreM, loss = [1.6, 0.9, 1.4], ripple = 0.02) => {
  const surface = scene.material('water', () => ({ kind: 3, refl: [0, 0, 0], tran: loss, bump: ripple, rough: 0.05, f0: 0.02 }));
  const mesh = new Mesh();
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    mesh.vert([centreM[0] + x * reachM, centreM[1] + y * reachM, zM], [0, 0, 1], x, y);
  }
  mesh.tri(0, 1, 2, surface);
  mesh.tri(0, 2, 3, surface);
  scene.put(scene.single(mesh), UNIT);
};
