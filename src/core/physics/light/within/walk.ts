import { hypot, log } from '../../../math/det';
import { add, dot, scale, unit, type Vector3 } from '../../../math/vec';
import { mulberryWords } from '../../../random/mulberry';
import { failed, succeeded, type Result } from '../../../result';
import { fresnel } from '../fresnel.twin';
import { boundary } from './boundary';
import { turn } from './turn';

export interface Medium {
  readonly index: number;
  readonly scatterPerM: number;
  readonly lossPerM: number;
  readonly asymmetryG: number;
}

export interface Walk {
  readonly layers: readonly (Medium & { thicknessM: number })[];
  readonly radiusM?: number;
  readonly slope?: number;
  readonly cosine: number;
  readonly packets: number;
  readonly seed: number;
  readonly maxEvents?: number;
}

export interface Exit {
  ballistic: number;
  single: number;
  multiple: number;
  radialMomentM: number;
}

export interface Transport {
  readonly front: Exit;
  readonly rear: Exit;
  readonly absorbed: number;
  readonly events: number;
}

export type WalkFault =
  | { kind: 'invalid-walk'; says: string }
  | { kind: 'unfinished-walk'; unfinished: number; packets: number; maxEvents: number };

export const escaped = (exit: Exit): number => exit.ballistic + exit.single + exit.multiple;

function emptyExit(): Exit {
  return { ballistic: 0, single: 0, multiple: 0, radialMomentM: 0 };
}

function tally(exit: Exit, order: number, pointM: Vector3, energy: number) {
  if (order === 0) exit.ballistic += energy;
  else if (order === 1) exit.single += energy;
  else {
    exit.multiple += energy;
    exit.radialMomentM += energy * hypot(pointM[0], pointM[1]);
  }
}

// source: Snell's law, conserving the tangent component times index across a plane.
function transmit(ray: Vector3, normal: Vector3, indexRatio: number): Vector3 {
  const tangent = scale(add(ray, normal, -dot(ray, normal)), 1 / indexRatio);
  return unit(add(tangent, normal, Math.sqrt(Math.max(0, 1 - dot(tangent, tangent)))));
}

// source: Wang, Jacques & Zheng (1995), MCML, doi:10.1016/0169-2607(95)01640-F. Analogue collision and boundary sampling.
export function walk(request: Walk): Result<Transport, WalkFault> {
  const { layers, radiusM, slope = 0, cosine, packets, seed, maxEvents = 65536 } = request;
  if (!(cosine > 0 && cosine <= 1 && Number.isSafeInteger(packets) && packets > 0
      && Number.isSafeInteger(seed) && Number.isSafeInteger(maxEvents) && maxEvents > 0)) {
    return failed({ kind: 'invalid-walk', says: 'Give a positive incident cosine up to one, integer seed, packet count and event budget.' });
  }
  if (!layers.length || !Number.isFinite(slope) || (radiusM !== undefined &&
      (!(radiusM > 0 && Number.isFinite(radiusM)) || slope !== 0 || layers.length !== 1 || layers[0]!.thicknessM !== 2 * radiusM))) {
    return failed({ kind: 'invalid-walk', says: 'Give ordered layers or one sphere with its diameter as thickness.' });
  }
  let depthM = 0;
  const sections = [];
  for (const [i, medium] of layers.entries()) {
    const { index, scatterPerM, lossPerM, asymmetryG, thicknessM } = medium;
    const extinctionPerM = scatterPerM + lossPerM;
    const last = i === layers.length - 1;
    if (!(index >= 1 && Number.isFinite(index) && Math.abs(asymmetryG) < 1 && scatterPerM >= 0 && lossPerM >= 0
        && Number.isFinite(extinctionPerM) && thicknessM > 0 && (Number.isFinite(depthM + thicknessM)
          || (last && thicknessM === Infinity && slope === 0 && extinctionPerM > 0)))) {
      return failed({ kind: 'invalid-walk', says: 'Supply physical optical coefficients and positive depths. Only the last layer may extend to infinity.' });
    }
    sections.push({ topM: depthM, bottomM: depthM + thicknessM, slope: last ? slope : 0, radiusM, extinctionPerM });
    depthM += thicknessM;
  }
  const word = mulberryWords(seed);
  const uniform = () => (word() + 0.5) / 4294967296;
  const front = emptyExit(), rear = emptyExit();
  const firstIndex = layers[0]!.index;
  front.ballistic = fresnel(cosine, firstIndex);
  const energy = (1 - front.ballistic) / packets;
  const initial = transmit([Math.sqrt(1 - cosine * cosine), 0, cosine], [0, 0, 1], firstIndex);
  let absorbed = 0, events = 0, unfinished = 0;
  packetsLoop: for (let packet = 0; packet < packets; packet++) {
    let ray = initial;
    let pointM: Vector3 = [0, 0, 0];
    let layer = 0, order = 0;
    for (let event = 0; event < maxEvents; event++) {
      events++;
      const section = sections[layer]!;
      const medium = layers[layer]!;
      const face = boundary(section, layer, pointM, ray);
      const pathM = -log(uniform()) / section.extinctionPerM;
      if (pathM < face.distanceM) {
        if (uniform() * section.extinctionPerM < medium.lossPerM) {
          absorbed += energy;
          continue packetsLoop;
        }
        pointM = add(pointM, ray, pathM);
        ray = turn(ray, medium.asymmetryG, uniform(), uniform());
        order++;
        continue;
      }
      if (!Number.isFinite(face.distanceM)) break;
      pointM = add(pointM, ray, face.distanceM);
      const neighbour = layers[face.next];
      const ratio = (neighbour?.index ?? 1) / medium.index;
      const incidence = dot(ray, face.outward);
      if (uniform() < fresnel(incidence, ratio)) {
        ray = unit(add(ray, face.outward, -2 * incidence));
      } else if (neighbour) {
        layer = face.next;
        ray = transmit(ray, face.outward, ratio);
      } else {
        tally(face.next < 0 ? front : rear, order, pointM, energy);
        continue packetsLoop;
      }
    }
    unfinished++;
  }
  if (unfinished) return failed({ kind: 'unfinished-walk', unfinished, packets, maxEvents });
  return succeeded({ front, rear, absorbed, events });
}
