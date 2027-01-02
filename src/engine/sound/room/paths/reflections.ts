import { type Vector3, dot, sub, add as along, scale as mul, len } from '../../../../core/math/vec';
import type { Surface } from '../surface';
import type { UnitVec3 as Vec3 } from '../faces';
import type { RayHit, SoundWorld } from '../../world';

export interface PlaneCandidate {
  point: Vector3;
  normal: Vector3;
  what: string;
  surface: Surface;
  velocityMps?: Vec3;
}

type Solid = RayHit & { readonly surface: Surface };
const isTold = (hit: RayHit | null): hit is Solid => !!hit?.surface;

export const asV3 = (v: Vec3): Vector3 => [v[0], v[1], v[2]];

function reflectPoint(p: Vector3, planePoint: Vector3, planeNormal: Vector3): Vector3 {
  const h = dot(sub(p, planePoint), planeNormal);
  return along(p, planeNormal, -2 * h);
}

export function discoverPlanesAndProbes(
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

export function validateAndRefineSingleBounce(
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

export function validateMultiBounce(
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
