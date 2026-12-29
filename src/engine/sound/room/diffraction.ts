import { add as along, cross, dot, len, scale as mul, sub, type Vector3 } from '../../../core/math/vec';
import { BAND_HZ, bandsOf } from '../../../makers/shared/sound/wave/bands';
import type { Bands, Metres, UnitVec3 as Vec3 } from './faces';
import type { SoundWorld } from '../world';

// source: Abramowitz & Stegun 1964, 7.3.11-7.3.13 Taylor series for |x| <= 2 and 7.3.27-7.3.33 auxiliary rational functions for |x| > 2 (Heald 1985).
export function fresnelCS(x: number): [C: number, S: number] {
  const sign = x < 0 ? -1 : 1, ax = Math.abs(x);
  if (ax === 0) return [0, 0];
  if (ax <= 2.0) {
    const z = 0.5 * Math.PI * ax * ax, z2 = -z * z;
    let termC = ax, sumC = ax;
    let termS = ax * z, sumS = termS / 3;
    for (let n = 1; n <= 18; n++) {
      termC *= z2 / ((2 * n - 1) * (2 * n));
      sumC += termC / (4 * n + 1);
      termS *= z2 / ((2 * n) * (2 * n + 1));
      sumS += termS / (4 * n + 3);
    }
    return [sign * sumC, sign * sumS];
  }
  const phi = 0.5 * Math.PI * ax * ax, sn = Math.sin(phi), cs = Math.cos(phi);
  const f = (1 + 0.926 * ax) / (2 + 1.792 * ax + 3.104 * ax * ax);
  const g = 1 / (2 + 4.142 * ax + 3.492 * ax * ax + 6.670 * ax ** 3);
  return [sign * (0.5 + f * sn - g * cs), sign * (0.5 - f * cs - g * sn)];
}

// source: Born & Wolf, Principles of Optics, 8.7 Eq. 25; Pierce 1974, JASA 55:941.
export function halfPlaneExact(nu: number): number {
  const [c, s] = fresnelCS(nu);
  return 0.5 * ((0.5 - c) ** 2 + (0.5 - s) ** 2);
}

// source: Sommerfeld's half plane for a thin sharp edge. In the light its ripples lie closer than an octave is wide: they are left out for their mean, which meets the shadow's side at a quarter with the same slope.
export function pastEdge(nu: number): number {
  return nu >= 0 ? halfPlaneExact(nu) : 1 - 0.75 * Math.exp(2 / 3 * nu);
}

// source: Pierce 1981, Acoustics, Eq. 9-4.10 Fresnel-Kirchhoff diffraction parameter.
export function fresnelNu(detourM: Metres, waveM: Metres, blocked: boolean): number {
  if (!(waveM > 0)) return blocked ? 1e6 : -1e6;
  const mag = Math.sqrt(4 * Math.max(0, Math.abs(detourM)) / waveM);
  return blocked ? mag : -mag;
}

export function edgeBands(detourM: Metres, soundMps: number, blocked: boolean): Bands {
  return bandsOf(b => pastEdge(fresnelNu(detourM, soundMps / BAND_HZ[b]!, blocked)));
}

const UNTOUCHED: Bands = [1, 1, 1, 1, 1, 1, 1, 1], MOST_LOOKS = 96, NEAR_END_M = 0.15;
interface NearMiss { readonly alongM: Metres; readonly gapM: Metres }
const placeAt = (points: readonly Vec3[], reached: readonly number[], s: number): Vec3 => {
  let i = 1;
  while (i < points.length - 1 && reached[i]! < s) i++;
  const from = points[i - 1]!, to = points[i]!, part = (s - reached[i - 1]!) / (reached[i]! - reached[i - 1]!);
  return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part, from[2] + (to[2] - from[2]) * part];
};
function nearMisses(gapAt: (s: number) => Metres, wayM: Metres): NearMiss[] {
  const looks: NearMiss[] = [], least = wayM / MOST_LOOKS;
  for (let s = NEAR_END_M; s < wayM - NEAR_END_M;) { const gapM = gapAt(s); looks.push({ alongM: s, gapM }); s += Math.max(least, 0.5 * gapM); }
  const stands = ({ alongM, gapM }: NearMiss) => [-1, 1].every(side => { const beside = alongM + side * Math.max(1, gapM); return beside > 0 && beside < wayM && gapAt(beside) > 1.2 * gapM; });
  return looks.filter((look, i) => look.gapM <= (looks[i - 1]?.gapM ?? Infinity) && look.gapM <= (looks[i + 1]?.gapM ?? Infinity) && stands(look));
}
export function clearanceBands(world: SoundWorld, points: readonly Vec3[], soundMps: number): { gain: Bands; minClearanceM: Metres } {
  const { clearance } = world, reached = points.reduce<number[]>((all, p, i) => { const before = points[i - 1]; return [...all, before ? all[i - 1]! + Math.hypot(p[0] - before[0], p[1] - before[1], p[2] - before[2]) : 0]; }, []), wayM = reached.at(-1)!;
  if (!clearance || wayM <= 2 * NEAR_END_M) return { gain: UNTOUCHED, minClearanceM: Infinity };
  const misses = nearMisses(s => Math.max(0, clearance(placeAt(points, reached, s))), wayM);
  const detours = misses.map(({ alongM, gapM }) => Math.hypot(alongM, gapM) + Math.hypot(wayM - alongM, gapM) - wayM), closest = Math.min(...detours);
  if (!detours.length) return { gain: UNTOUCHED, minClearanceM: Infinity };
  return { gain: edgeBands(closest, soundMps, false), minClearanceM: misses[detours.indexOf(closest)]!.gapM };
}

export interface Detour {
  detourM: Metres;
  lengthM: Metres;
  points: readonly Vec3[];
  arrivalDir: Vec3;
  launchDir: Vec3;
  stuff: string;
}

const asV3 = (v: Vec3): Vector3 => [v[0], v[1], v[2]];

function segmentClear(world: SoundWorld, a: Vec3, b: Vec3, coarsenessM: number): boolean {
  const d = sub(asV3(b), asV3(a)), l = len(d);
  if (l <= 0.02) return true;
  const hit = world.ray(a, mul(d, 1 / l), l - 0.015, coarsenessM);
  return hit === null;
}

// source: Deygout 1966 / Tsingos et al. 2001 (SIGGRAPH) / Svensson et al. 1999 convex-hull edge detour in transverse planes.
export function findDiffractionDetour(
  world: SoundWorld,
  fromM: Vec3,
  toM: Vec3,
  up: Vec3,
  firstHitStuff: string,
  coarsenessM = 0.25,
): Detour | null {
  const s = asV3(fromM), e = asV3(toM), chord = sub(e, s), directM = len(chord);
  if (!(directM > 0.05)) return null;
  const axis = mul(chord, 1 / directM);
  let side = cross(axis, asV3(up)), sideLen = len(side);
  if (sideLen < 1e-5) {
    side = cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    sideLen = len(side);
  }
  side = mul(side, 1 / sideLen);
  const perpUp = cross(side, axis);

  const maxSearchH = Math.min(Math.max(30, 0.6 * directM), 200);
  const planes: Vector3[] = [perpUp, side, mul(side, -1), mul(perpUp, -1)];
  let best: Detour | null = null;

  for (const transverse of planes) {
    const chain: Vector3[] = [s, e];
    let possible = true;

    for (let subdiv = 0; subdiv < 5; subdiv++) {
      let splitIdx = -1;
      let hitFwdAt: Vector3 | null = null;
      let hitBackAt: Vector3 | null = null;
      let hitNormal: Vector3 | null = null;
      for (let k = 0; k < chain.length - 1; k++) {
        const a = chain[k]!, b = chain[k + 1]!, seg = sub(b, a), segLen = len(seg);
        if (segLen <= 0.02) continue;
        const dirAB = mul(seg, 1 / segLen);
        const hit = world.ray(a, dirAB, segLen - 0.015, coarsenessM);
        if (hit) {
          splitIdx = k;
          hitFwdAt = asV3(hit.at);
          hitNormal = asV3(hit.normal);
          const back = world.ray(b, mul(dirAB, -1), segLen - 0.015, coarsenessM);
          hitBackAt = back ? asV3(back.at) : hitFwdAt;
          break;
        }
      }
      if (splitIdx < 0) break;

      const a = chain[splitIdx]!, b = chain[splitIdx + 1]!;
      const hitMid: Vector3 = [
        0.5 * (hitFwdAt![0] + hitBackAt![0]),
        0.5 * (hitFwdAt![1] + hitBackAt![1]),
        0.5 * (hitFwdAt![2] + hitBackAt![2]),
      ];
      const spanBlocked = len(sub(hitBackAt!, hitFwdAt!));
      const nDotT = dot(hitNormal!, transverse);
      const alongFace = spanBlocked < 0.8 && Math.abs(nDotT) < 0.85 ? along(transverse, hitNormal!, -nDotT) : transverse;
      const liftLen = len(alongFace);
      const liftDir = liftLen > 1e-4 ? mul(alongFace, 1 / liftLen) : transverse;

      const bothClear = (pt: Vector3) =>
        world.medium(pt) !== null &&
        (!world.clearance || world.clearance(pt) > 0.01) &&
        segmentClear(world, a, pt, coarsenessM) &&
        segmentClear(world, pt, b, coarsenessM);

      const leftClear = (pt: Vector3) =>
        world.medium(pt) !== null &&
        (!world.clearance || world.clearance(pt) > 0.01) &&
        segmentClear(world, a, pt, coarsenessM);

      let hiBoth = -1, hiLeft = -1;
      for (let step = 0.08; step <= maxSearchH; step = step < 1.5 ? step + 0.25 : step * 1.45) {
        const cand = along(hitMid, liftDir, step);
        if (hiLeft < 0 && leftClear(cand)) hiLeft = step;
        if (bothClear(cand)) { hiBoth = step; break; }
      }

      let apex: Vector3 | null = null;
      if (hiBoth > 0) {
        let lo = 0, hi = hiBoth;
        for (let iter = 0; iter < 11; iter++) {
          const mid = 0.5 * (lo + hi), cand = along(hitMid, liftDir, mid);
          if (bothClear(cand)) hi = mid; else lo = mid;
        }
        apex = along(hitMid, liftDir, hi + 0.02);
      } else if (hiLeft > 0 && subdiv < 4) {
        let lo = 0, hi = hiLeft;
        for (let iter = 0; iter < 8; iter++) {
          const mid = 0.5 * (lo + hi), cand = along(hitMid, liftDir, mid);
          if (leftClear(cand)) hi = mid; else lo = mid;
        }
        apex = along(hitMid, liftDir, hi + 0.15);
      }

      if (!apex) { possible = false; break; }
      chain.splice(splitIdx + 1, 0, apex);
    }

    if (!possible || chain.length < 3) continue;
    let allClear = true;
    for (let k = 0; k < chain.length - 1; k++) {
      if (!segmentClear(world, chain[k]!, chain[k + 1]!, coarsenessM)) { allClear = false; break; }
    }
    if (!allClear) continue;

    for (let i = 0; i < chain.length - 2; ) {
      if (chain.length > 3 && segmentClear(world, chain[i]!, chain[i + 2]!, coarsenessM)) chain.splice(i + 1, 1);
      else i++;
    }

    let lengthM = 0;
    for (let k = 0; k < chain.length - 1; k++) lengthM += len(sub(chain[k + 1]!, chain[k]!));
    const detourM = Math.max(0, lengthM - directM);
    if (best && detourM >= best.detourM) continue;

    const firstSeg = sub(chain[1]!, chain[0]!), lastSeg = sub(chain[chain.length - 1]!, chain[chain.length - 2]!);
    const launchDir = mul(firstSeg, 1 / Math.max(1e-9, len(firstSeg)));
    const arrivalTravel = mul(lastSeg, 1 / Math.max(1e-9, len(lastSeg)));
    const arrivalDir: Vec3 = [-arrivalTravel[0], -arrivalTravel[1], -arrivalTravel[2]];
    best = {
      detourM,
      lengthM,
      points: chain,
      arrivalDir,
      launchDir,
      stuff: firstHitStuff,
    };
  }
  return best;
}

