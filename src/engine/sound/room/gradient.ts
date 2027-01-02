import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { bendPerM, type LayeredMedium } from '../medium';

// source: Pierce, Acoustics (1981), ch. 8. Linear effective speed versus height, projected wind shear (Ostashev & Wilson 2015).
export function gradientAt(medium: LayeredMedium, source: Vector3, ear: Vector3) {
  const up = medium.up, chord = sub(ear, source);
  const horizontal = unit(add(chord, up, -dot(chord, up)));
  const gradient = bendPerM(medium, horizontal) * medium.soundMps;
  const speedMps = medium.soundMps + dot(medium.windMps, gradient ? horizontal : unit(chord));
  const speedAt = (p: Vector3) => speedMps + gradient * dot(sub(p, ear), up);
  return { up, gradient, speedAt };
}

// source: Fermat in c(z) = c0 + gz. The ray circle is centred on c = 0, with integral ds/c equal to hyperbolic distance divided by |g|.
export function arcBetween(from: Vector3, to: Vector3, { up, gradient, speedAt }: ReturnType<typeof gradientAt>) {
  const start = speedAt(from), finish = speedAt(to);
  const chord = sub(to, from), distanceM = len(chord);
  if (!(start > 0 && finish > 0 && distanceM > 0)) return undefined;
  const tangent = unit(chord, distanceM);
  const normal = add(up, tangent, -dot(up, tangent)), horizontal = len(normal);
  const half = Math.atan2(gradient * distanceM * horizontal, start + finish);
  const sine = Math.sin(half), rise = unit(normal, horizontal);
  const along = scale(tangent, Math.cos(half));
  const arcLengthM = sine ? distanceM * half / sine : distanceM;
  const delayS = gradient ? 2 * Math.asinh(gradient * distanceM / (2 * Math.sqrt(start * finish))) / gradient : distanceM / start;
  const midSagM = distanceM * Math.tan(half / 2) / 2;
  const points = (resolutionM: number) => {
    const path = [from];
    const segments = Math.min(32, Math.ceil(Math.sqrt(Math.abs(midSagM) / resolutionM)));
    for (let i = 1; i < segments; i++) {
      const a = half * i / segments;
      const fraction = (1 + Math.sin(2 * a - half) / sine) / 2;
      const heightM = distanceM * Math.sin(a) * Math.sin(half - a) / sine;
      path.push(add(add(from, chord, fraction), rise, heightM));
    }
    path.push(to);
    return path;
  };
  return { points, delayS, arcLengthM, midSagM, launchDir: add(along, rise, sine), arriveTravelDir: add(along, rise, -sine) };
}
