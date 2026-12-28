// source: cloud/buildings 18d744f11 living-ground/plants/sway.ts
import type { Place, Skel, Species } from '../../../../life/flora/growth/grow';
import { type Affine, type Vector3, add, cross, dot, len, sat, scale, sub } from '../kit';
import { type WindAt, answer, push, swayHz } from './sway';

function rotate(v: Vector3, turn: Vector3): Vector3 {
  const angle = Math.hypot(...turn);
  if (angle < 1e-7) return [...v];
  const axis = scale(turn, 1 / angle), c = Math.cos(angle), s = Math.sin(angle);
  const side = cross(axis, v), along = dot(axis, v) * (1 - c);
  return [v[0] * c + side[0] * s + axis[0] * along, v[1] * c + side[1] * s + axis[1] * along, v[2] * c + side[2] * s + axis[2] * along];
}

export function pose(species: Species, skeleton: Skel, place: Place, wind: WindAt, xM: number, yM: number, timeS: number) {
  const { D, H, n } = skeleton, frequency = swayHz(D, H);
  const soft = 0.0011 * (species.form === 'palm' ? 1.6 : species.strands ? 1.3 : 1) / Math.sqrt(place.g ?? 1);
  const trunk = answer(wind, xM, yM, timeS, frequency, 0.09);
  const limbs = Array.from({ length: 10 }, (_, i) => answer(wind,
    xM + 3 * Math.cos(i * 0.63), yM + 3 * Math.sin(i * 0.63), timeS + 0.13 * i,
    Math.min(2.4, frequency * (2.1 + 0.18 * i) + 0.25), 0.14));
  const points: Vector3[] = new Array(n), turns: Vector3[] = new Array(n), group = new Int16Array(n).fill(-1);
  const gust = Math.hypot(...push(wind(xM, yM, timeS)));
  for (let i = 0; i < n; i++) {
    const parent = skeleton.up[i]!, point = skeleton.P[i]!;
    if (parent < 0) {
      points[i] = point;
      turns[i] = [0, 0, 0];
      continue;
    }
    const delta = sub(point, skeleton.P[parent]!), length = len(delta);
    let turn = turns[parent]!;
    if (skeleton.ord[i] === 0) {
      const k = soft * 0.55 * length / H * 2 * sat(point[2] / H + 0.15);
      turn = [turn[0] - trunk[1] * k, turn[1] + trunk[0] * k, turn[2]];
    } else {
      group[i] = group[parent]! >= 0 ? group[parent]! : i % limbs.length;
      const bend = limbs[group[i]!]!, thin = Math.min(6, 0.10 / (skeleton.r[i]! + 0.012));
      const k = soft * 0.16 * length * thin * (skeleton.dead[i] ? 0.3 : 1);
      turn = [turn[0] - bend[1] * k, turn[1] + bend[0] * k, turn[2]];
      const magnitude = Math.hypot(turn[0], turn[1]);
      if (magnitude > 0.9) turn = scale(turn, 0.9 / magnitude);
    }
    turns[i] = turn;
    points[i] = add(points[parent]!, rotate(delta, turn));
  }
  const needles = species.leaf.shape === 'needle';
  const amplitude = (species.strands ? 0.055 : needles ? 0.012 : 0.030) * Math.min(1.6, Math.sqrt(gust) / 4);
  const at = skeleton.at.map(({ node, m }, i): Affine => {
    const turn = turns[node]!, offset = sub([m[3]!, m[7]!, m[11]!], skeleton.P[node]!);
    const phase = i * 1.618, hz = needles ? 3.4 : 2.1 + 1.3 * ((i * 0.377) % 1);
    const flutter: Vector3 = [
      turn[0] * 1.25 + amplitude * Math.sin(6.283 * hz * timeS + phase * 9),
      turn[1] * 1.25 + amplitude * Math.sin(6.283 * hz * 1.37 * timeS + phase * 5),
      amplitude * 0.8 * Math.sin(6.283 * hz * 0.71 * timeS + phase * 3),
    ];
    const centre = add(points[node]!, rotate(offset, turn));
    const x = rotate([m[0]!, m[4]!, m[8]!], flutter), y = rotate([m[1]!, m[5]!, m[9]!], flutter);
    const z = rotate([m[2]!, m[6]!, m[10]!], flutter);
    return [x[0], y[0], z[0], centre[0], x[1], y[1], z[1], centre[1], x[2], y[2], z[2], centre[2]];
  });
  return { P: points, at };
}
