import { failed, succeeded, type Result } from '../../../../../core/result';
import { picture } from '../../../views/picture.dev';
import type { LensFrame } from '../../../../simulate/worlds/frame';
import type { BodyScene } from '../../../../simulate/worlds/scene';
import { trace, unit, DENSE, TRUE, type PathMass, type Vector3 } from '../../../../simulate/light/lens/path';
import { pathMasses } from '../../../../simulate/light/lens/path/masses';

const distance = (a: Vector3, b: Vector3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// source: the chord between unit directions has length 2 sin(angle / 2).
const angle = (a: Vector3, b: Vector3) => 2 * Math.asin(Math.min(1, distance(a, b) / 2));

export function pathReading(way: Vector3, masses: PathMass[], compare: boolean) {
  const path = trace([0, 0, 0], way, masses, DENSE);
  let at: Vector3 = [0,0,0], previous = way, turns = 0, length = 0;
  for (const leg of path.legs) {
    for (const point of [leg.x, ...leg.curve ?? []]) {
      const step = distance(at, point);
      if (!step) continue;
      const direction = unit([point[0] - at[0], point[1] - at[1], point[2] - at[2]]);
      length += step;
      turns += angle(previous, direction);
      previous = direction;
      at = point;
    }
  }
  const last = path.end === 'escaped' ? path.legs.at(-1)!.d : null;
  if (last) turns += angle(previous, last);
  let errorRad = NaN;
  if (compare && last) {
    const fine = trace([0,0,0], way, masses, TRUE);
    if (fine.end === 'escaped') errorRad = angle(last, fine.legs.at(-1)!.d);
  }
  return { last, length, turns: turns / (2 * Math.PI), steps: path.end === 'escaped' ? path.steps : NaN, errorRad };
}

type PathView = { image: ReturnType<typeof picture>; note: string; details: { pitchRad: number; radiusKm: number } };
type PathFault = { kind: 'path' | 'masses'; message: string };
export function pathView(renderer: { inspection: { frame: LensFrame | null }; bodies: Pick<BodyScene, 'bent'> | null }, id: string): Result<PathView, PathFault> {
  const f = renderer.inspection.frame, b = renderer.bodies?.bent;
  if (!f || b?.kind !== 'path') return failed({ kind: 'path', message: 'Lens paths are not in yet for this scene' });
  const scene = pathMasses(b, f);
  if (!scene) return failed({ kind: 'masses', message: 'The lens masses are not in yet' });
  const masses = b.off ? [] : scene.holes;
  const stride = Math.max(1, Math.ceil(Math.max(f.width, f.height) / 128));
  const width = Math.ceil(f.width / stride), height = Math.ceil(f.height / stride);
  const values = new Float64Array(width * height);
  const pitchRad = 2 * Math.atan(f.width / (2 * f.focal)) / 8;
  const onLine = (a: number) => Math.abs(a / pitchRad - Math.round(a / pitchRad)) * pitchRad < .5 * stride / f.focal;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const way = unit([((x + .5) / width - .5) * f.width, (.5 - (y + .5) / height) * f.height, -f.focal]);
    const r = pathReading(way, masses, id === 'error');
    const d = r.last;
    values[y * width + x] = id === 'length' ? r.length * scene.radiusKm : id === 'turns' ? r.turns :
      id === 'lens-steps' ? r.steps : id === 'error' ? r.errorRad :
      !d ? 2 : +(onLine(Math.atan2(d[0], -d[2])) || onLine(Math.atan2(d[1], Math.hypot(d[0], d[2]))));
  }
  const note = `CPU path · ${width} × ${height} rays · ${masses.length} holes · grid spacing ${pitchRad.toPrecision(4)} rad`;
  return succeeded({ image: picture(id, width, height, values), note, details: { pitchRad, radiusKm: scene.radiusKm } });
}
