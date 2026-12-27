import { sweep } from '../../engine/light/lens/bend';
import { sis } from '../../engine/light/lens/fields';
import { local, sisEinstein, trace } from '../../engine/light/lens/planes';
import type { Picture } from './picture-data';
import type { Readings } from './proof';

// source: tests/unit/lens/planes.test.ts, isothermal sphere with 200 km/s dispersion halfway to the source plane, distances in kpc.
const dispersionKms = 200, depth = local(1e6), source = local(2e6);
const planes = [{ depth, field: sis(dispersionKms) }];
const radiusRad = sisEinstein(dispersionKms, depth, source);
const gridAt = (xRad: number, yRad: number) => trace([xRad, yRad], planes, source).beta;

export function bends(): Readings['lens'] {
  // source: Schwarzschild weak deflection 4 GM/(b c²). At b = 10^4 GM/c² the second term is below 0.1%.
  const impact = 1e4, distance = impact ** 2, angle = Math.asin(impact / distance);
  const swept = sweep(distance, angle);
  if (swept == null) throw Error('Ray captured at 10000 gravitational radii');
  const sampleRad = 2 * radiusRad;
  const [xRad] = gridAt(sampleRad, 0);
  return { holeRad: swept - Math.PI + angle, holeLawRad: 4 / impact,
    gridRad: sampleRad - xRad, gridLawRad: radiusRad };
}

export function lensGrid(widthPx: number): Picture {
  if (!Number.isSafeInteger(widthPx) || widthPx <= 0) throw RangeError('The grid needs a positive width in pixels');
  const data = new Uint8ClampedArray(widthPx * widthPx * 4);
  // source: grid spans eight Einstein radii, with two squares per radius and a one-pixel stroke.
  const pixelRad = 8 * radiusRad / widthPx, stepRad = radiusRad / 2;
  const line = (a: number) => Math.abs(a - stepRad * Math.round(a / stepRad)) / pixelRad;
  for (let y = 0; y < widthPx; y++) for (let x = 0; x < widthPx; x++) {
    const i = 4 * (y * widthPx + x);
    data[i + 3] = 255;
    const horizontal = x + .5 - widthPx / 2, vertical = y + .5 - widthPx / 2;
    if (!horizontal && !vertical) continue;
    const [u, v] = gridAt(horizontal * pixelRad, vertical * pixelRad);
    if (!Number.isFinite(u + v)) throw Error('Invalid bend in the grid');
    data.fill(255 * Math.max(0, 1 - Math.min(line(u), line(v))), i, i + 3);
  }
  return { width: widthPx, height: widthPx, data };
}
