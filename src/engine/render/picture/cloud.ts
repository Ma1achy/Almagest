import { each } from '../../../core/math/geometry/components';
import { add, len, scale, sub } from '../../../core/math/vec';
import type { LitBrick } from '../volume/clouds/samples';
import { inWatts, type Channels } from './bands';
import { bounds, boxSpan, sphere, type Sight } from './projection';
import type { Picture } from './target';

export function cloud(picture: Picture, channels: Channels, axes: Sight, address: string, brick: LitBrick) {
  const { eye } = axes, { edgeM, side, axis, surfaceM, layers, density } = brick;
  const least = sub(brick.leastM, eye), centre = scale(eye, -1);
  const cellM = edgeM / side;
  picture.add((ray, x, y) => {
    const direction = axes.ray(picture.view, x, y);
    const box = boxSpan(direction, least, edgeM);
    if (!box) return;
    const ground = sphere(direction, centre, surfaceM);
    const end = Math.min(box.end, ground?.start ?? Infinity);
    if (end <= box.start) return;
    const cuts = [box.start, end];
    const cut = (distanceM: number) => {
      if (box.start < distanceM && distanceM < end) cuts.push(distanceM);
    };
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const i of [u, v]) if (direction[i]) {
      for (let k = 1; k < side; k++) cut((least[i]! + k * cellM) / direction[i]!);
    }
    // source: samples.ts stores finite volumes bounded by two transverse planes per axis and concentric shells.
    for (let i = 0; i < layers.length; i += 8) {
      for (let k = 0; k <= layers[i + 4]!; k++) {
        const shell = sphere(direction, centre, surfaceM + layers[i]! + k * layers[i + 3]!);
        if (shell) { cut(shell.start); cut(shell.end); }
      }
    }
    cuts.sort((a, b) => a - b);
    const column = (distanceM: number) => {
      const at = (i: number) => Math.min(side - 1, Math.max(0, Math.floor((distanceM * direction[i]! - least[i]!) / cellM)));
      return at(u) + side * at(v);
    };
    for (let k = 1; k < cuts.length; k++) {
      const fromM = cuts[k - 1]!, toM = cuts[k]!;
      if (toM <= fromM) continue;
      const midM = (fromM + toM) / 2;
      const heightM = len(add(eye, direction, midM)) - surfaceM;
      for (let i = 0; i < layers.length; i += 8) {
        if (heightM < layers[i]! || heightM >= layers[i + 1]!) continue;
        const plane = Math.floor((heightM - layers[i]!) / layers[i + 3]!);
        const index = 4 * (layers[i + 2]! + plane * side * side + column(midM));
        const extinction = density[index + 3]!;
        if (extinction > 0) ray.add({ kind: 'volume', address, fromM, toM,
          emissionWm3Sr: [0, 0, 0], scatteringWm3Sr: inWatts(channels, density.subarray(index, index + 3)),
          extinctionPerM: each(() => extinction) });
        break;
      }
    }
    if (brick.groundPass < 1 && ground && ground.start <= box.end) {
      const pass = density[4 * (brick.groundStart + column(ground.start)) + 3]!;
      ray.add({ kind: 'surface', address, distanceM: ground.start, radianceWm2Sr: [0, 0, 0], transmission: each(() => pass) });
    }
  }, bounds(picture.view, axes, least, edgeM));
}
