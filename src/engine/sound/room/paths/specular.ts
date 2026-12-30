import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import type { LayeredMedium } from '../../medium';
import type { SoundWorld } from '../../world';
import { arcBetween, gradientAt } from '../gradient';
import { asV3, validateAndRefineSingleBounce, type PlaneCandidate } from './reflections';
import { tracePolyline } from './straight';

export function specular(world: SoundWorld, medium: LayeredMedium, src: Vector3, ear: Vector3, plane: PlaneCandidate, cellM: number) {
  const flat = validateAndRefineSingleBounce(world, src, ear, plane, cellM);
  if (!flat) return undefined;
  const model = gradientAt(medium, src, ear);
  let hit = flat.hit;
  const normal = asV3(hit.normal);
  if (!model.gradient || dot(normal, model.up) <= 0.7) {
    const point = asV3(hit.at), launchDir = unit(sub(point, src)), arriveTravelDir = unit(sub(ear, point));
    const delayS = (a: Vector3, b: Vector3, dir: Vector3) => len(sub(a, b)) / (medium.soundMps + dot(medium.windMps, dir));
    return { ...flat, launchDir, arriveTravelDir, points: [src, point, ear], delayS: delayS(src, point, launchDir) + delayS(point, ear, arriveTravelDir) };
  }

  // source: Fermat stationarity on a tangent plane. The along-plane slowness components agree at the reflection (Pierce 1981, ch. 8).
  const origin = asV3(hit.at);
  const project = (p: Vector3) => add(p, normal, -dot(sub(p, origin), normal));
  const start = project(src), span = sub(project(ear), start);
  let low = 0, high = 1;
  for (let i = 0; i < 40; i++) {
    const fraction = (low + high) / 2;
    const at = add(start, span, fraction);
    const incoming = arcBetween(src, at, model), outgoing = arcBetween(at, ear, model);
    if (!incoming || !outgoing) return undefined;
    const mismatch = dot(sub(incoming.arriveTravelDir, outgoing.launchDir), span);
    if (mismatch > 0) high = fraction;
    else low = fraction;
  }
  const target = add(start, span, (low + high) / 2);
  const found = world.ray(add(target, normal, cellM), scale(normal, -1), 2 * cellM, cellM);
  if (!found?.surface || Math.abs(found.distanceM - cellM) > cellM / 2) return undefined;
  hit = { ...found, surface: found.surface };
  const at = asV3(hit.at);
  const incoming = arcBetween(src, at, model), outgoing = arcBetween(at, ear, model);
  if (!incoming || !outgoing) return undefined;
  const cos = -dot(incoming.arriveTravelDir, hit.normal);
  if (cos <= 0 || dot(outgoing.launchDir, hit.normal) <= 0) return undefined;
  const first = incoming.points(cellM / 4), last = outgoing.points(cellM / 4);
  if (tracePolyline(world, first, cellM) || tracePolyline(world, [...last].reverse(), cellM)) return undefined;
  return { hit, cos, totalM: incoming.arcLengthM + outgoing.arcLengthM, delayS: incoming.delayS + outgoing.delayS,
    launchDir: incoming.launchDir, arriveTravelDir: outgoing.arriveTravelDir, points: [...first, ...last.slice(1)] };
}
