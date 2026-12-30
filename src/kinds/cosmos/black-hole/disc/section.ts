import { turn } from '../../../../core/math/det';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlatScene } from '../../../../engine/render/debug-picture/scene';
import { grid } from '../../../../engine/render/debug-picture/surface/sphere';
import { heatColour } from '../../../../engine/render/level/system';
import type { Annulus } from './profile';

export function drawDisc(out: FlatScene, space: number, annuli: readonly Annulus[], unitM: number, radiusPx: number) {
  // source: circle sagitta below one pixel, bounded by the radial resolution of the disc table.
  const side = Math.min(annuli.length - 1, Math.max(3, Math.ceil(Math.PI * Math.sqrt(radiusPx / 2))));
  if (side < 1) return;
  const bands = Array.from({ length: side + 1 }, (_, i) => annuli[Math.round(i * (annuli.length - 1) / side)]!);
  const colours = bands.map(band => heatColour(band.temperatureK));
  for (const sign of [-1, 1]) {
    const points: Vec3[] = [];
    for (const band of bands) {
      for (let i = 0; i <= side; i++) {
        const { c, s } = turn(sign * i / side);
        points.push([c * band.radiusM / unitM, s * band.radiusM / unitM, sign * band.heightM / unitM]);
      }
    }
    grid(out, space, points, side, i => colours[Math.floor(i / (side + 1))]!);
  }
}
