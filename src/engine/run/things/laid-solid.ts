import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { LaidCopy, LaidMesh, LaidScene } from '../../../makers/shared/laid/scene';
import type { SolidItemAt } from './solid';

export function laidSolid(address: string, what: string, laid: LaidScene, atM: Vec3,
  vertices: (mesh: LaidMesh, copy: LaidCopy) => readonly (readonly [number, number, number])[],
): readonly SolidItemAt[] {
  return [...laid.copies].map((copy, index) => {
    const mesh = laid.meshes[copy.mesh]!;
    const p = new Float32Array(mesh.corners * 3);
    for (const [i, [xM, yM, zM]] of vertices(mesh, copy).entries()) {
      p[3 * i] = xM - atM[0];
      p[3 * i + 1] = yM - atM[1];
      p[3 * i + 2] = zM - atM[2];
    }
    return { name: address, what, atM, size: 1, basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      mesh: { p, f: Uint32Array.from({ length: mesh.triangles * 3 }, (_, i) => mesh.f[i]!) },
      pieces: [{ name: address + '/' + index, part: 0 }],
    };
  });
}
