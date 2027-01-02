import type { Metres, Source, Ears, UnitVec3 as Vec3 } from '../faces';
import type { SoundWorld } from '../../world';
import { type TracedPath, metresIn, dopplerShift } from './straight';
import { len, sub, add as along, dot, type Vector3, scale as mul } from '../../../../core/math/vec';
import { cellSeed } from '../cells';
import { cartesianCell } from '../../../../core/math/geometry/voxel';
import { cellRayDirections } from './rays';
import { asV3, discoverPlanesAndProbes, type PlaneCandidate, validateMultiBounce } from './reflections';
import { specular } from './specular';
import { octavePower } from '../interference';
import { keeps } from '../../medium/index';
import { BAND_HZ, bandsOf } from '../../../../makers/shared/sound/wave/bands';
import { overGround, thrownBack, mirrored } from '../surface';

export interface BounceOptions {
  seed?: number;
  cellM?: Metres;
  probeRays?: number;
  maxOrder?: number;
  coarsenessM?: Metres;
  minGain?: number;
  includeRoughScatter?: boolean;
  groundEffect?: boolean;
}

export function traceBouncePaths(
  world: SoundWorld,
  source: Source,
  ears: Ears,
  directPaths: readonly TracedPath[] = [],
  options: BounceOptions = {},
): { direct: readonly TracedPath[]; bounced: TracedPath[] } {
  const src = metresIn(world, source.place), ear = metresIn(world, ears.place), srcPos = src, direct0 = [...directPaths], none = { direct: directPaths, bounced: [] };
  const med = world.medium(ear);
  if (!med || !world.medium(src)) return none;
  const directM = len(sub(ear, src));
  if (directM > source.reach) return none;

  const maxOrder = Math.max(1, Math.min(3, options.maxOrder ?? 2));
  const coarsenessM = options.coarsenessM ?? Math.max(0.25, Math.min(4, Math.max(directM, 10) / 300));
  const minGain = options.minGain ?? 1e-14;
  const cellM = options.cellM ?? 4;
  const raysSeed = cellSeed(options.seed ?? 1, world.frame.id, cartesianCell(ear, cellM), cellM);
  const probeCount = options.probeRays ?? 72;
  const dirs = cellRayDirections(raysSeed, probeCount);

  const up = asV3(med.up);
  const maxProbeM = Math.min(source.reach, Math.max(60, 1.5 * directM + 40));
  const { planes, hits } = discoverPlanesAndProbes(world, ear, up, maxProbeM, dirs, coarsenessM);
  if (!planes.length) return none;

  const out: TracedPath[] = [];
  const seen1: Vector3[] = [];

  for (const pl of planes) {
    const exact = specular(world, med, src, ear, pl, coarsenessM);
    if (!exact || exact.totalM > source.reach) continue;
    const hitAt = asV3(exact.hit.at);
    if (seen1.some(p => len(sub(p, hitAt)) < 0.12)) continue;
    seen1.push(hitAt);

    const { launchDir, arriveTravelDir, cos: effCos } = exact;
    const direction = mul(arriveTravelDir, -1);
    const isGroundLike = dot(exact.hit.normal, up) > 0.7;
    const spread = 1 / (4 * Math.PI * exact.totalM * exact.totalM);
    const useGroundWave = options.groundEffect !== false && isGroundLike && effCos < 0.4;

    const ground = exact.hit.surface;
    const direct = useGroundWave && ground.flowResistivityPaSM2 && med.kind === 'gas'
      ? direct0.find(p => p.order === 0 && (p.way === 'straight' || p.way === 'bent')) : undefined;
    const gain = bandsOf(b => {
      const received = spread * keeps(med, b, exact.totalM);
      const reflected = (hz: number) => {
        const pressure = Math.sqrt(received * mirrored(ground, med.soundMps / hz, effCos));
        const q = overGround(med, ground, hz, exact.totalM, effCos);
        return { re: pressure * q.re, im: pressure * q.im };
      };
      const hz = BAND_HZ[b]!;
      if (direct) return octavePower(hz, direct.gain[b]!, exact.delayS - direct.delay, reflected);
      if (useGroundWave) {
        const { re, im } = reflected(hz);
        return re * re + im * im;
      }
      return thrownBack(med, ground, hz, effCos) * received * mirrored(ground, med.soundMps / hz, effCos);
    });
    if (direct) {
      direct0[direct0.indexOf(direct)] = { ...direct, gain, why: `${direct.why}, interference from ${exact.hit.what}` };
      continue;
    }

    if (Math.max(...gain) < minGain) continue;

    let wallApproach = 0;
    if (exact.hit.velocityMps) {
      const vWall = asV3(exact.hit.velocityMps), n = asV3(exact.hit.normal);
      wallApproach = 2 * dot(vWall, n) * effCos;
    }
    const baseShift = dopplerShift(med, source.velocity, ears.velocity, launchDir, arriveTravelDir);
    const shift = baseShift * ((med.soundMps + 0.5 * wallApproach) / Math.max(10, med.soundMps - 0.5 * wallApproach));
    out.push({
      from: source.address,
      delay: exact.delayS,
      gain,
      direction,
      shift,
      order: 1,
      way: 'bounce',
      stuffs: [exact.hit.what],
      points: exact.points,
      why: `exact mirror bounce off ${exact.hit.what} (cos=${effCos.toFixed(2)})`,
    });
  }

  if (options.includeRoughScatter !== false && hits.length > 0) {
    const clusters = new Map<number, { gain: number[]; delaySum: number; weightSum: number; dirSum: Vector3; ptSum: Vector3; what: string }>();
    for (const { hit, solidAngleSr } of hits) {
      if (hit.surface.reliefM <= 1e-5) continue;
      const p = asV3(hit.at), n = asV3(hit.normal);
      const toSrcVec = sub(src, p), dSrc = len(toSrcVec);
      if (!(dSrc > 0.05) || dSrc + hit.distanceM > source.reach) continue;
      const toSrc = mul(toSrcVec, 1 / dSrc);
      const cosIn = dot(toSrc, n);
      if (!(cosIn > 0.02)) continue;
      if (world.ray(along(p, n, 0.004), toSrc, dSrc - 0.02, coarsenessM) !== null) continue;

      const toEar = mul(sub(ear, p), 1 / Math.max(1e-6, hit.distanceM));
      const cosOut = Math.max(0.02, dot(toEar, n));
      const cosMean = 0.5 * (cosIn + cosOut);
      const totalM = dSrc + hit.distanceM;
      // source: Lambertian surface patch dA = d_ear^2 dOmega / cosOut -> dI = (1 / 4 pi d_src^2) cosIn R (1 - coh) (cosOut / pi d_ear^2) dA = dOmega / (4 pi^2 d_src^2) cosIn R (1 - coh).
      const geomFactor = solidAngleSr * cosIn / (4 * Math.PI * Math.PI * Math.max(0.25, dSrc * dSrc));

      let pIdx = planes.findIndex(pl => dot(pl.normal, n) > 0.96 && Math.abs(dot(sub(p, pl.point), pl.normal)) < 0.5);
      if (pIdx < 0) pIdx = 0;
      let cl = clusters.get(pIdx);
      if (!cl) clusters.set(pIdx, cl = { gain: [0, 0, 0, 0, 0, 0, 0, 0], delaySum: 0, weightSum: 0, dirSum: [0, 0, 0], ptSum: [0, 0, 0], what: hit.what });

      let bandSum = 0;
      for (let b = 0; b < 8; b++) {
        const fHz = BAND_HZ[b]!, waveM = med.soundMps / fHz;
        const coh = mirrored(hit.surface, waveM, cosMean);
        const refl = thrownBack(med, hit.surface, fHz, cosMean);
        const g = geomFactor * refl * (1 - coh) * keeps(med, b, totalM);
        cl.gain[b]! += g;
        bandSum += g;
      }
      if (bandSum > 0) {
        const fromEarToHit = mul(toEar, -1);
        cl.delaySum += (totalM / med.soundMps) * bandSum;
        cl.weightSum += bandSum;
        cl.dirSum = along(cl.dirSum, fromEarToHit, bandSum);
        cl.ptSum = along(cl.ptSum, p, bandSum);
      }
    }
    for (const cl of clusters.values()) {
      if (!(cl.weightSum > 0) || Math.max(...cl.gain) < minGain) continue;
      const dLen = len(cl.dirSum);
      const direction: Vec3 = dLen > 0 ? [cl.dirSum[0] / dLen, cl.dirSum[1] / dLen, cl.dirSum[2] / dLen] : [0, 0, 1];
      const repPt: Vec3 = [cl.ptSum[0] / cl.weightSum, cl.ptSum[1] / cl.weightSum, cl.ptSum[2] / cl.weightSum];
      const launchVec = sub(asV3(repPt), src), launchDir = mul(launchVec, 1 / Math.max(1e-9, len(launchVec)));
      const arriveVec = sub(ear, asV3(repPt)), arriveDir = mul(arriveVec, 1 / Math.max(1e-9, len(arriveVec)));
      out.push({
        from: source.address,
        delay: cl.delaySum / cl.weightSum,
        gain: bandsOf(b => cl.gain[b]!),
        direction,
        shift: dopplerShift(med, source.velocity, ears.velocity, launchDir, arriveDir),
        order: 1,
        way: 'bounce',
        stuffs: [cl.what],
        points: [srcPos, repPt, ear],
        why: `rough scatter off ${cl.what}`,
      });
    }
  }

  if (maxOrder >= 2 && planes.length >= 2) {
    const seenMulti: string[] = [];
    const sequences: PlaneCandidate[][] = [];
    const buildSeq = (cur: PlaneCandidate[], lastIdx: number) => {
      if (cur.length >= 2) sequences.push([...cur]);
      if (cur.length >= maxOrder) return;
      for (let i = 0; i < planes.length; i++) {
        if (i === lastIdx) continue;
        cur.push(planes[i]!);
        buildSeq(cur, i);
        cur.pop();
      }
    };
    const cappedPlanes = planes.slice(0, 14);
    const savedLen = planes.length;
    planes.length = cappedPlanes.length;
    buildSeq([], -1);
    planes.length = savedLen;

    for (const seq of sequences) {
      const valid = validateMultiBounce(world, src, ear, seq, source.reach, coarsenessM);
      if (!valid) continue;
      const key = valid.points.map(p => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`).join('|');
      if (seenMulti.includes(key)) continue;
      seenMulti.push(key);

      const firstPt = valid.points[0]!, lastPt = valid.points[valid.points.length - 1]!;
      const launchVec = sub(firstPt, src), launchDir = mul(launchVec, 1 / Math.max(1e-9, len(launchVec)));
      const arriveVec = sub(ear, lastPt), arriveTravelDir = mul(arriveVec, 1 / Math.max(1e-9, len(arriveVec)));
      const direction: Vec3 = [-arriveTravelDir[0], -arriveTravelDir[1], -arriveTravelDir[2]];
      const spread = 1 / (4 * Math.PI * valid.totalM * valid.totalM);

      const gain = bandsOf(b => {
      const fHz = BAND_HZ[b]!;
        const waveM = med.soundMps / fHz;
        let reflProd = 1;
        for (let j = 0; j < valid.hits.length; j++) {
          const h = valid.hits[j]!, c = valid.cosines[j]!;
          reflProd *= thrownBack(med, h.surface, fHz, c) * mirrored(h.surface, waveM, c);
        }
        return reflProd * spread * keeps(med, b, valid.totalM);
      });
      if (Math.max(...gain) < minGain) continue;

      out.push({
        from: source.address,
        delay: valid.totalM / med.soundMps,
        gain,
        direction,
        shift: dopplerShift(med, source.velocity, ears.velocity, launchDir, arriveTravelDir),
        order: seq.length,
        way: 'bounce',
        stuffs: valid.hits.map(h => h.what),
        points: [srcPos, ...valid.points, ear],
        why: `order-${seq.length} exact mirror bounce (${valid.hits.map(h => h.what).join(' -> ')})`,
      });
    }
  }

  out.sort((a, b) => a.order - b.order || a.delay - b.delay || (a.why < b.why ? -1 : Number(a.why > b.why)));
  return { direct: direct0, bounced: out };
}
