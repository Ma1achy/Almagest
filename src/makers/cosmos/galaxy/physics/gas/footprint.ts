import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { GalaxyShapeRecord } from '../../laws/types';

interface Interval { middle: number; share: number }

function axis(centre: number, width: number, scale: number, divide: boolean) {
  const result: Interval[] = [];
  const visit = (middle: number, share: number) => {
    const half = share * width / 2;
    if (divide && share === 1 || half > scale && Math.abs(middle) <= half) {
      visit(middle - half / 2, share / 2);
      visit(middle + half / 2, share / 2);
    } else result.push({ middle, share });
  };
  visit(centre, 1);
  return result;
}

export function* footprint(shape: GalaxyShapeRecord, centreKpc: Vec3, edgeKpc: number, divide: boolean) {
  const xs = axis(centreKpc[0], edgeKpc, shape.discScaleKpc, divide);
  const ys = axis(centreKpc[1], edgeKpc, shape.discScaleKpc, divide);
  const zs = axis(centreKpc[2], edgeKpc, shape.discHeightKpc, divide);
  for (const x of xs) for (const y of ys) for (const z of zs) {
    const pointKpc: Vec3 = [x.middle, y.middle, z.middle];
    yield { pointKpc, share: x.share * y.share * z.share };
  }
}
