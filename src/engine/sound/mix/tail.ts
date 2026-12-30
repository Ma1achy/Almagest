import { draw } from '../../../core/random/chain';
import { add as along, across, cross, dot, len, scale as mul, sub, type Vector3 } from '../../../core/math/vec';
import { cellRayDirections } from '../room/paths/rays';
import { BAND_HZ, bandsOf } from '../../../makers/shared/sound/wave/bands';
import type { Bands, Metres, Seconds, Tail, UnitVec3 as Vec3 } from '../room/faces';
import { keeps } from '../medium/index';
import { mirrored, thrownBack } from '../room/surface';
import type { SoundWorld } from '../world';

export interface TailOptions {
  rays?: number;
  maxBounces?: number;
  fromOrder?: number;
  stepS?: Seconds;
  horizonS?: Seconds;
  maxSegmentM?: Metres;
  coarsenessM?: Metres;
  receiverRadiusM?: Metres;
}

export interface TailDetail {
  tail: Tail;
  hitsByStuff: Readonly<Record<string, number>>;
  raysTraced: number;
  segmentsTraced: number;
}

const asV3 = (v: Vec3): Vector3 => [v[0], v[1], v[2]];

// source: Malley 1988 cosine-weighted hemisphere sampling p(theta) = cos(theta) / pi.
function cosineHemisphere(normal: Vector3, u1: number, u2: number): Vector3 {
  const r = Math.sqrt(Math.max(0, Math.min(1, u1))), phi = 2 * Math.PI * u2;
  const x = r * Math.cos(phi), y = r * Math.sin(phi), z = Math.sqrt(Math.max(0, 1 - u1));
  const t1 = across(normal), t2 = cross(normal, t1);
  return [
    x * t1[0] + y * t2[0] + z * normal[0],
    x * t1[1] + y * t2[1] + z * normal[1],
    x * t1[2] + y * t2[2] + z * normal[2],
  ];
}

const SILENT: Bands = [0, 0, 0, 0, 0, 0, 0, 0], STEP_S = 0.02, HORIZON_S = 2.4;
export const emptyTail = (stepS: Seconds = STEP_S, horizonS: Seconds = HORIZON_S): Tail => ({ stepS, energy: Array.from({ length: Math.round(horizonS / stepS) }, () => SILENT), directionShare: 0, size: 0 });
export const pointing = (sum: Vector3, all: number): Pick<Tail, 'directionShare' | 'direction'> => {
  const much = len(sum);
  return much > 0 && all > 0 ? { directionShare: much / all, direction: mul(sum, 1 / much) } : { directionShare: 0 };
};

export function traceTail(
  world: SoundWorld,
  originM: Vec3,
  cellSeed: number,
  options: TailOptions = {},
): TailDetail {
  const stepS = options.stepS ?? STEP_S;
  const horizonS = options.horizonS ?? HORIZON_S;
  const steps = Math.round(horizonS / stepS);
  const med = world.medium(originM);
  if (!med) {
    return { tail: emptyTail(stepS, horizonS), hitsByStuff: {}, raysTraced: 0, segmentsTraced: 0 };
  }

  const rays = Math.max(8, options.rays ?? 256);
  const maxBounces = Math.max(2, options.maxBounces ?? 64);
  const fromOrder = Math.max(1, options.fromOrder ?? 2);
  const maxSegmentM = options.maxSegmentM ?? Math.min(4000, med.soundMps * horizonS);
  const coarsenessM = options.coarsenessM ?? 0.5;
  const r0Sq = (options.receiverRadiusM ?? 0.25) ** 2;

  const energy = Array.from({ length: 8 }, () => new Float64Array(steps));
  let heardFrom: Vector3 = [0, 0, 0], heardAll = 0;
  const hitsByStuff: Record<string, number> = {};
  const origin = asV3(originM);
  const dirs = cellRayDirections(cellSeed, rays);

  let chordWeightedSum = 0, chordWeight = 0, segmentsTraced = 0;
  const invRays = 1 / rays;
  const rayEnergy = new Float64Array(8);

  for (let i = 0; i < rays; i++) {
    let pos: Vector3 = [origin[0], origin[1], origin[2]];
    let dir: Vector3 = dirs[i]!;
    let elapsedS = 0;
    rayEnergy.fill(invRays);

    for (let bounce = 1; bounce <= maxBounces; bounce++) {
      const remainingM = Math.min(maxSegmentM, (horizonS - elapsedS) * med.soundMps);
      if (!(remainingM > 0.02)) break;

      const hit = world.ray(pos, dir, remainingM, coarsenessM);
      segmentsTraced++;
      if (!hit?.surface) break;
      const { surface } = hit;

      elapsedS += hit.distanceM / med.soundMps;
      if (elapsedS >= horizonS) break;

      const hitAt = asV3(hit.at), n = asV3(hit.normal);
      const cosIn = Math.max(0.01, Math.min(1, -dot(dir, n)));
      if (bounce >= fromOrder) hitsByStuff[hit.what] = (hitsByStuff[hit.what] ?? 0) + 1;

      let maxBandE = 0;
      for (let b = 0; b < 8; b++) {
        const atten = keeps(med, b, hit.distanceM);
        const refl = thrownBack(med, surface, BAND_HZ[b]!, cosIn);
        const nextE = rayEnergy[b]! * atten * refl;
        rayEnergy[b] = nextE;
        if (nextE > maxBandE) maxBandE = nextE;
      }
      if (maxBandE < invRays * 1e-7) break;

      if (bounce >= 2) {
        chordWeightedSum += maxBandE * hit.distanceM;
        chordWeight += maxBandE;
      }

      // source: Siltanen et al. 2007 acoustic radiance next-event estimation; Gauss solid-angle theorem int (cos / pi d^2) dS = 4 -> diffuse room intensity 4 / (S alpha).
      if (bounce >= fromOrder) {
        const toOrigin = sub(origin, hitAt), distBack = len(toOrigin);
        if (distBack > 1e-3) {
          const arriveS = elapsedS + distBack / med.soundMps;
          const bin = Math.floor(arriveS / stepS);
          if (bin >= 0 && bin < steps) {
            const wBack = mul(toOrigin, 1 / distBack);
            const cosOut = dot(wBack, n);
            if (cosOut > 0.01) {
              const clear = world.ray(along(hitAt, n, 0.005), wBack, distBack - 0.02, coarsenessM) === null;
              if (clear) {
                const reflDir = along(dir, n, -2 * dot(dir, n));
                const specCos = Math.max(0, dot(reflDir, wBack));
                const geom = cosOut / (distBack * distBack + r0Sq);
                let totalHere = 0;
                for (let b = 0; b < 8; b++) {
                  const waveM = med.soundMps / BAND_HZ[b]!;
                  const coh = mirrored(surface, waveM, 0.5 * (cosIn + cosOut));
                  const sharp = Math.min(48, Math.max(2, 4 / waveM));
                  const brdf = (1 - coh) / Math.PI + coh * ((sharp + 2) / (2 * Math.PI)) * (specCos ** sharp);
                  const contrib = rayEnergy[b]! * brdf * geom * keeps(med, b, distBack);
                  energy[b]![bin]! += contrib;
                  totalHere += contrib;
                }
                if (totalHere > 0) {
                  heardFrom = along(heardFrom, wBack, -totalHere);
                  heardAll += totalHere;
                }
              }
            }
          }
        }
      }

      const drawIdx = i * (maxBounces + 1) + bounce;
      const u1 = draw(cellSeed, 'sound.bounce-u', drawIdx);
      const u2 = draw(cellSeed, 'sound.bounce-v', drawIdx);
      const uMode = draw(cellSeed, 'sound.bounce-mode', drawIdx);
      const coh1k = mirrored(surface, med.soundMps / 1000, cosIn);
      const reflDir = along(dir, n, -2 * dot(dir, n));
      dir = uMode < coh1k ? reflDir : cosineHemisphere(n, u1, u2);
      pos = along(hitAt, n, 0.004);
    }
  }

  return {
    tail: {
      stepS,
      energy: Array.from({ length: steps }, (_, t) => bandsOf(b => energy[b]![t]!)),
      ...pointing(heardFrom, heardAll),
      size: chordWeight > 0 ? chordWeightedSum / chordWeight : 0,
    },
    hitsByStuff,
    raysTraced: rays,
    segmentsTraced,
  };
}

const WINDOW_S = 0.1, LEAST_SHARE = 1e-7;
// source: least squares on the logarithm of the energy in windows of a tenth of a second, 60 dB over the slope (ISO 3382-1 has the time so); of the energy and not of its sum to come, which ends where the tail is cut.
export function ringsFor(tail: Tail): Bands {
  const wide = Math.max(1, Math.round(WINDOW_S / tail.stepS)), windows = Array.from({ length: Math.floor(tail.energy.length / wide) }, (_, w) => tail.energy.slice(w * wide, (w + 1) * wide));
  return bandsOf(b => {
    const sums = windows.map(steps => steps.reduce((sum, step) => sum + step[b]!, 0)), loudest = Math.max(...sums), first = sums.indexOf(loudest);
    const points = sums.flatMap((sum, w) => w > first && sum > LEAST_SHARE * loudest ? [{ t: (w + 0.5) * wide * tail.stepS, db: 10 * Math.log10(sum) }] : []);
    if (points.length < 2) return 0;
    const t = points.reduce((sum, p) => sum + p.t, 0) / points.length, db = points.reduce((sum, p) => sum + p.db, 0) / points.length;
    const slope = points.reduce((sum, p) => sum + (p.t - t) * (p.db - db), 0) / points.reduce((sum, p) => sum + (p.t - t) ** 2, 0);
    return slope < 0 ? -60 / slope : Infinity;
  });
}
