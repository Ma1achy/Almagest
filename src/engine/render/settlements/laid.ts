import { linearToSrgbScalar } from '../../../core/physics/light/srgb.twin';
import { placeOn } from '../../../makers/shared/laid/mesh';
import type { LaidCopy, LaidMesh, LaidScene } from '../../../makers/shared/laid/scene';
import { plotPoint } from '../../../makers/built/towns/buildings/footprint';
import type { PlotFrame } from '../../../makers/built/towns/buildings/gives';
import type { FlatScene } from '../debug-picture/scene';
import { risingFrom, type BodyTangentFrame } from './draw';

const byte = (linear: number) => Math.round(255 * linearToSrgbScalar(linear));
type PlaceMetres = (xM: number, yM: number, zM: number) => readonly [number, number, number];

export function laidVertices(mesh: LaidMesh, copy: LaidCopy, place: PlaceMetres) {
  return Array.from({ length: mesh.corners }, (_, i) => {
    const p = 3 * i;
    return place(...placeOn(copy.m, mesh.p[p]!, mesh.p[p + 1]!, mesh.p[p + 2]!));
  });
}

export function onPlot(tangent: BodyTangentFrame, frame: PlotFrame): PlaceMetres {
  const rising = risingFrom(tangent, plotPoint(frame, 0, 0), frame.originM[2]);
  return (xM, yM, zM) => rising(plotPoint(frame, xM, yM), zM);
}

export function drawLaid(scene: FlatScene, tangent: BodyTangentFrame, frame: PlotFrame, laid: LaidScene): void {
  const place = onPlot(tangent, frame);
  for (const copy of laid.copies) {
    const mesh = laid.meshes[copy.mesh]!;
    const corners = laidVertices(mesh, copy, place);
    for (let i = 0; i < mesh.triangles; i++) {
      const a = mesh.f[3 * i]!, b = mesh.f[3 * i + 1]!, c = mesh.f[3 * i + 2]!;
      const { refl } = laid.materials[mesh.m[i]!]!;
      const colour = refl.map((value, k) => byte(value * copy.tint[k]! *
        (mesh.c[3 * a + k]! + mesh.c[3 * b + k]! + mesh.c[3 * c + k]!) / 3));
      const [r, g, blue] = colour;
      scene.triangle(tangent.frameIndex, corners[a]!, corners[b]!, corners[c]!, 0xff000000 | r! | (g! << 8) | (blue! << 16));
    }
  }
}
