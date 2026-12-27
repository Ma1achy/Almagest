import { along, dot, len, mul, sub, type Vector3 } from '../../solid/vec';
import { BAND_HZ, bandsOf } from '../../../makers/sound/wave/bands';
import type { Ears, Metres, Source, UnitVec3 as Vec3 } from './faces';
import { cellRayDirections } from './rays';
import { cellOf, cellSeed } from './cells';
import { bendPerM, keeps } from '../medium/index';
import { dopplerShift, metresIn, type TracedPath } from './straight';
import { mirrored, overGround, thrownBack, type Surface } from './surface';
import type { RayHit, SoundWorld } from '../world';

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

interface PlaneCandidate {
  point: Vector3;
  normal: Vector3;
  what: string;
  surface: Surface;
  velocityMps?: Vec3;
}

type Solid = RayHit & { readonly surface: Surface };
const isTold = (hit: RayHit | null): hit is Solid => !!hit?.surface;

const asV3 = (v: Vec3): Vector3 => [v[0], v[1], v[2]];

function reflectPoint(p: Vector3, planePoint: Vector3, planeNormal: Vector3): Vector3 {
  const h = dot(sub(p, planePoint), planeNormal);
  return along(p, planeNormal, -2 * h);
}

function discoverPlanesAndProbes(
  world: SoundWorld,
  earPos: Vector3,
  up: Vector3,
  maxProbeM: number,
  dirs: readonly Vector3[],
  coarsenessM: number,
): { planes: PlaneCandidate[]; hits: { hit: Solid; solidAngleSr: number }[] } {
  const planes: PlaneCandidate[] = [];
  const hits: { hit: Solid; solidAngleSr: number }[] = [];

  const addPlane = (hit: Solid) => {
    const n = asV3(hit.normal), p = asV3(hit.at);
    for (const pl of planes) {
      if (dot(pl.normal, n) > 0.996 && Math.abs(dot(sub(p, pl.point), pl.normal)) < 0.08) return;
    }
    planes.push({ point: p, normal: n, what: hit.what, surface: hit.surface, velocityMps: hit.velocityMps });
  };

  const sideA: Vector3 = Math.abs(up[2]) < 0.9 ? unitCross([0, 0, 1], up) : unitCross([1, 0, 0], up);
  const sideB: Vector3 = unitCross(up, sideA);
  const cardinals: Vector3[] = [up, mul(up, -1), sideA, mul(sideA, -1), sideB, mul(sideB, -1)];
  for (const dir of cardinals) {
    const hit = world.ray(earPos, dir, maxProbeM, coarsenessM);
    if (isTold(hit)) addPlane(hit);
  }

  const solidAngleSr = dirs.length > 0 ? (4 * Math.PI) / dirs.length : 0;
  for (const dir of dirs) {
    const hit = world.ray(earPos, dir, maxProbeM, coarsenessM);
    if (!isTold(hit)) continue;
    addPlane(hit);
    hits.push({ hit, solidAngleSr });
  }
  return { planes, hits };
}

function unitCross(a: Vector3, b: Vector3): Vector3 {
  const c: Vector3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const l = len(c);
  return l > 0 ? mul(c, 1 / l) : [1, 0, 0];
}

function validateAndRefineSingleBounce(
  world: SoundWorld,
  src: Vector3,
  ear: Vector3,
  plane: PlaneCandidate,
  coarsenessM: number,
): { hit: Solid; cos: number; totalM: number } | null {
  let pt = plane.point, n = plane.normal;
  for (let iter = 0; iter < 3; iter++) {
    const hs = dot(sub(src, pt), n), he = dot(sub(ear, pt), n);
    if (!(hs > 1e-3 && he > 1e-3)) return null;
    const img = along(src, n, -2 * hs);
    const seg = sub(img, ear), totalM = len(seg);
    if (!(totalM > 1e-3)) return null;
    const t = he / (he + hs);
    const targetDist = t * totalM, dir = mul(seg, 1 / totalM);
    const hit = world.ray(ear, dir, targetDist + Math.max(0.5, 2 * coarsenessM), coarsenessM);
    if (!isTold(hit)) return null;
    const hitAt = asV3(hit.at), hitN = asV3(hit.normal);
    const err = Math.abs(hit.distanceM - targetDist);
    const toEar = mul(sub(ear, hitAt), 1 / Math.max(1e-9, len(sub(ear, hitAt))));
    const toSrcVec = sub(src, hitAt), dSrc = len(toSrcVec);
    if (!(dSrc > 1e-3)) return null;
    const toSrc = mul(toSrcVec, 1 / dSrc);
    const bisector = [toEar[0] + toSrc[0], toEar[1] + toSrc[1], toEar[2] + toSrc[2]] as Vector3;
    const bLen = len(bisector);
    if (bLen > 1e-6 && dot(mul(bisector, 1 / bLen), hitN) > 0.9985 && err < Math.max(0.12, 1.5 * coarsenessM)) {
      const occ = world.ray(along(hitAt, hitN, 0.004), toSrc, dSrc - 0.02, coarsenessM);
      if (occ) return null;
      const cos = Math.max(0, Math.min(1, dot(toEar, hitN)));
      return { hit, cos, totalM: len(sub(ear, hitAt)) + dSrc };
    }
    pt = hitAt;
    n = hitN;
  }
  return null;
}

interface MultiBounceHit {
  points: Vector3[];
  hits: Solid[];
  cosines: number[];
  totalM: number;
}

function validateMultiBounce(
  world: SoundWorld,
  src: Vector3,
  ear: Vector3,
  sequence: readonly PlaneCandidate[],
  maxReachM: number,
  coarsenessM: number,
): MultiBounceHit | null {
  const k = sequence.length;
  const images: Vector3[] = [src];
  for (let i = 0; i < k; i++) {
    const prev = images[i]!, pl = sequence[i]!;
    const h = dot(sub(prev, pl.point), pl.normal);
    if (!(h > 1e-3)) return null;
    images.push(reflectPoint(prev, pl.point, pl.normal));
  }
  const finalImg = images[k]!;
  const totalEstM = len(sub(finalImg, ear));
  if (!(totalEstM > 1e-3) || totalEstM > maxReachM) return null;

  const bouncePts: Vector3[] = new Array(k);
  const hits: Solid[] = new Array(k);
  const cosines: number[] = new Array(k);
  let fromPt = ear;
  let totalM = 0;

  for (let i = k - 1; i >= 0; i--) {
    const pl = sequence[i]!, targetImg = images[i + 1]!;
    const hFrom = dot(sub(fromPt, pl.point), pl.normal);
    const seg = sub(targetImg, fromPt), segLen = len(seg);
    if (!(hFrom > 1e-3 && segLen > 1e-3)) return null;
    const denom = -dot(seg, pl.normal);
    if (!(denom > 1e-6)) return null;
    const t = (hFrom * segLen) / denom;
    if (!(t > 1e-3 && t < segLen - 1e-3)) return null;
    const dir = mul(seg, 1 / segLen);
    const hit = world.ray(fromPt, dir, t + Math.max(0.25, coarsenessM), coarsenessM);
    if (!isTold(hit) || Math.abs(hit.distanceM - t) > Math.max(0.1, 1.5 * coarsenessM)) return null;
    const hitN = asV3(hit.normal);
    if (dot(hitN, pl.normal) < 0.99) return null;
    const hitAt = asV3(hit.at);
    bouncePts[i] = hitAt;
    hits[i] = hit;
    cosines[i] = Math.max(0, Math.min(1, -dot(dir, hitN)));
    totalM += hit.distanceM;
    fromPt = along(hitAt, hitN, 0.004);
  }

  const lastToSrc = sub(src, fromPt), dSrc = len(lastToSrc);
  if (!(dSrc > 1e-3)) return null;
  if (world.ray(fromPt, mul(lastToSrc, 1 / dSrc), dSrc - 0.02, coarsenessM) !== null) return null;
  totalM += len(sub(src, bouncePts[0]!));
  if (totalM > maxReachM) return null;
  return { points: bouncePts, hits, cosines, totalM };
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
  const raysSeed = cellSeed(options.seed ?? 1, world.frame.id, cellOf(ear, cellM), cellM);
  const probeCount = options.probeRays ?? 72;
  const dirs = cellRayDirections(raysSeed, probeCount);

  const up = asV3(med.up);
  const maxProbeM = Math.min(source.reach, Math.max(60, 1.5 * directM + 40));
  const { planes, hits } = discoverPlanesAndProbes(world, ear, up, maxProbeM, dirs, coarsenessM);
  if (!planes.length) return none;

  const chord = sub(ear, src);
  const horizRaw = along(chord, up, -dot(chord, up)), horizLen = len(horizRaw);
  const horizDir: Vector3 = horizLen > 1e-5 ? mul(horizRaw, 1 / horizLen) : [1, 0, 0];
  const kappa = bendPerM(med, horizDir);

  const out: TracedPath[] = [];
  const seen1: Vector3[] = [];

  for (const pl of planes) {
    const exact = validateAndRefineSingleBounce(world, src, ear, pl, coarsenessM);
    if (!exact || exact.totalM > source.reach) continue;
    const hitAt = asV3(exact.hit.at);
    if (seen1.some(p => len(sub(p, hitAt)) < 0.12)) continue;
    seen1.push(hitAt);

    const launchVec = sub(hitAt, src), launchDir = mul(launchVec, 1 / Math.max(1e-9, len(launchVec)));
    const arriveVec = sub(ear, hitAt), arriveTravelDir = mul(arriveVec, 1 / Math.max(1e-9, len(arriveVec)));
    const direction: Vec3 = [-arriveTravelDir[0], -arriveTravelDir[1], -arriveTravelDir[2]];

    const isGroundLike = dot(asV3(exact.hit.normal), up) > 0.7;
    const ductAngleBoost = isGroundLike && kappa > 0 ? 0.25 * kappa * horizLen : 0;
    const effCos = Math.min(1, Math.sin(Math.asin(Math.max(0, Math.min(1, exact.cos))) + ductAngleBoost));
    const spread = 1 / (4 * Math.PI * exact.totalM * exact.totalM);
    const useGroundWave = options.groundEffect !== false && isGroundLike && effCos < 0.4;

    const qByBand = BAND_HZ.map(fHz =>
      useGroundWave
        ? overGround(med, exact.hit.surface, fHz, exact.totalM, effCos)
        : { re: Math.sqrt(thrownBack(med, exact.hit.surface, fHz, effCos)), im: 0 },
    );

    let gain = bandsOf(b => {
      const fHz = BAND_HZ[b]!;
      const waveM = med.soundMps / fHz;
      const coh = mirrored(exact.hit.surface, waveM, effCos);
      const q = qByBand[b]!;
      const reflEnergy = Math.min(1, q.re * q.re + q.im * q.im);
      return reflEnergy * coh * spread * keeps(med, b, exact.totalM);
    });

    if (useGroundWave && exact.hit.surface.flowResistivityPaSM2 && direct0.length > 0) {
      const direct = direct0.find(p => p.order === 0 && (p.way === 'straight' || p.way === 'bent'));
      if (direct) {
        const deltaR = Math.max(0, exact.totalM - directM);
        const r1 = Math.max(0.05, directM), r2 = Math.max(0.05, exact.totalM);
        const ratios = bandsOf(b => {
      const fHz = BAND_HZ[b]!;
          const waveM = med.soundMps / fHz, k = (2 * Math.PI) / waveM;
          // source: Octave-band coherence sinc((sqrt(2) - 1/sqrt(2))/2 * k * deltaR) with fractional half-bandwidth 0.35355 (Embleton 1996).
          const arg = 0.35355 * k * deltaR;
          const sinc = arg < 1e-4 ? 1 : Math.sin(arg) / arg;
          const coh = Math.sqrt(mirrored(exact.hit.surface, waveM, effCos));
          const q = qByBand[b]!;
          const cPhase = Math.cos(k * deltaR), sPhase = Math.sin(k * deltaR);
          const crossTerm = (2 / (r1 * r2)) * coh * sinc * (q.re * cPhase + q.im * sPhase);
          const incoherent = 1 / (r1 * r1) + (coh * coh * (q.re * q.re + q.im * q.im)) / (r2 * r2);
          return Math.min(1, Math.max(0.02, (incoherent + Math.min(0, crossTerm)) / incoherent));
        });
        gain = bandsOf(b => gain[b]! * ratios[b]!);
        const idx = direct0.indexOf(direct);
        direct0[idx] = {
          ...direct,
          gain: bandsOf(b => direct.gain[b]! * ratios[b]!),
          why: `${direct.why}, less by the soft ground (cos=${effCos.toFixed(3)})`,
        };
      }
    }

    if (Math.max(...gain) < minGain) continue;

    let wallApproach = 0;
    if (exact.hit.velocityMps) {
      const vWall = asV3(exact.hit.velocityMps), n = asV3(exact.hit.normal);
      wallApproach = 2 * dot(vWall, n) * effCos;
    }
    const baseShift = dopplerShift(med, source.velocity, ears.velocity, launchDir, arriveTravelDir);
    const shift = baseShift * ((med.soundMps + 0.5 * wallApproach) / Math.max(10, med.soundMps - 0.5 * wallApproach));
    const windAlong = 0.5 * (dot(asV3(med.windMps), launchDir) + dot(asV3(med.windMps), arriveTravelDir));

    out.push({
      from: source.address,
      delay: exact.totalM / Math.max(10, med.soundMps + windAlong),
      gain,
      direction,
      shift,
      order: 1,
      way: 'bounce',
      stuffs: [exact.hit.what],
      points: [srcPos, exact.hit.at, ear],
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
