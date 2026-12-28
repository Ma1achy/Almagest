import { tape } from '../../../../core/tape/record';
import { Mesh, type Scene, type Vector3 } from '../growth/kit';
import { stoneMesh } from '../herbs/plants';

function copyStone(source: Mesh): Mesh {
  const mesh = new Mesh();
  mesh.nv = source.nv;
  mesh.m = source.m.slice();
  for (const key of ['p', 'q', 't', 'c', 'o', 'f'] as const) {
    mesh[key].n = source[key].n;
    mesh[key].a = source[key].a.slice();
  }
  return mesh;
}

export function fieldStones(scene: Scene, colour: Vector3 | undefined, round: (seed: number) => number) {
  const shapes = new Array<Mesh | undefined>(7);
  return (hash: number): number => {
    const seed = hash % shapes.length;
    const saved = shapes[seed];
    if (!tape && saved) return scene.single(copyStone(saved));
    const mesh = stoneMesh(scene, seed, round(seed), 28, colour);
    if (!tape) shapes[seed] = mesh;
    return scene.single(mesh);
  };
}
