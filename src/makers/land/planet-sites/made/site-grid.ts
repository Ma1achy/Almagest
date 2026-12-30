import { direction, nodeAt, texelM } from '../../../../core/math/geometry/cube';
import type { SiteMaker } from '../../terrain/site';
import { onOld } from '../site-place';

export function siteGrid(site: Pick<SiteMaker, 'flat' | 'height'>, radiusM: number, face: number, level: number,
  x0: number, y0: number, nx: number, ny: number, stride = 1) {
  const cellM = texelM(radiusM, level) * stride;
  const at = (x: number, y: number) => direction(face, nodeAt(level, x0 + x * stride), nodeAt(level, y0 + y * stride));
  const flat = (x: number, y: number) => site.flat(onOld(at(x, y)));
  const h = new Float64Array(nx * ny);
  for (let y = 0, o = 0; y < ny; y++) for (let x = 0; x < nx; x++, o++) {
    const [eastM, northM, here] = flat(x, y);
    if (here) h[o] = site.height(eastM, northM, cellM);
  }
  return { h, nx, flat, cellM };
}
