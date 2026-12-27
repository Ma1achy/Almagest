import { BAND_HZ, bandsOf } from '../../../makers/sound/wave/bands';
import { convert, PC_PER_KM, type FramePosition } from '../../../core/camera/frames';
import { along, dot, len, mul, sub, type Vector3 } from '../../solid/vec';
import { clearanceBands, edgeBands, findDiffractionDetour } from './diffraction';
import type { Ears, Metres, Path, Source, UnitVec3 as Vec3 } from './faces';
import { bendPerM, keeps, type LayeredMedium } from '../medium/index';
import { letThrough, type Surface } from './surface';
import type { RayHit, SoundWorld } from '../world';

const TOUCHES_HULL_M = 0.3;
export interface StraightOptions {
  coarsenessM?: Metres;
  minGain?: number;
}

const asV3 = (v: Vec3): Vector3 => [v[0], v[1], v[2]];

export const METRES_PER_PC = 1000 / PC_PER_KM;
export interface TracedPath extends Path { readonly points: readonly Vec3[]; readonly stuffs: readonly string[]; readonly why: string }
export function metresIn(world: SoundWorld, place: FramePosition): Vector3 {
  const { cell, offset, frame } = convert(place, world.frame), unitM = frame.unitPc * METRES_PER_PC;
  return [0, 1, 2].map(i => (cell[i]! * frame.cellSize + offset[i]!) * unitM) as Vector3;
}

// source: Pierce 1981, Acoustics, Eq. 8-6.6 moving-medium Doppler frequency ratio (c - v_ear) / (c - v_source).
export function dopplerShift(medium: LayeredMedium, sourceVelocity: Vec3, earVelocity: Vec3, launchDir: Vec3, travelToEarDir: Vec3): number {
  const c = medium.soundMps, w = medium.windMps;
  const vSrc = (sourceVelocity[0] - w[0]) * launchDir[0] + (sourceVelocity[1] - w[1]) * launchDir[1] + (sourceVelocity[2] - w[2]) * launchDir[2];
  const vEar = (earVelocity[0] - w[0]) * travelToEarDir[0] + (earVelocity[1] - w[1]) * travelToEarDir[1] + (earVelocity[2] - w[2]) * travelToEarDir[2];
  const clampV = (v: number) => Math.max(-0.9 * c, Math.min(0.9 * c, v));
  return (c - clampV(vEar)) / (c - clampV(vSrc));
}

function buildRefractedArc(from: Vector3, to: Vector3, up: Vector3, kappa: number): { points: Vector3[]; arcLengthM: number; midSagM: number; launchDir: Vector3; arriveTravelDir: Vector3 } {
  const chord = sub(to, from), directM = len(chord);
  const vertical = dot(chord, up), horizVec = along(chord, up, -vertical), horizM = len(horizVec);
  const midSagM = 0.125 * kappa * horizM * horizM;
  if (Math.abs(midSagM) < 0.02 || horizM < 1) {
    const dir = mul(chord, 1 / Math.max(1e-9, directM));
    return { points: [from, to], arcLengthM: directM, midSagM: 0, launchDir: dir, arriveTravelDir: dir };
  }
  const segs = Math.min(16, Math.max(4, Math.ceil(horizM / 25)));
  const points: Vector3[] = [];
  let arcLengthM = 0;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    // source: Circular-arc ray trajectory z(u) = z_chord(u) + 1/2 kappa X^2 u(1 - u) in constant sound-speed gradient.
    const arch = 0.5 * kappa * horizM * horizM * u * (1 - u);
    const pt = along(along(from, chord, u), up, arch);
    if (i > 0) arcLengthM += len(sub(pt, points[i - 1]!));
    points.push(pt);
  }
  const d0 = sub(points[1]!, points[0]!), dn = sub(points[points.length - 1]!, points[points.length - 2]!);
  return {
    points,
    arcLengthM,
    midSagM,
    launchDir: mul(d0, 1 / Math.max(1e-9, len(d0))),
    arriveTravelDir: mul(dn, 1 / Math.max(1e-9, len(dn))),
  };
}

function tracePolyline(world: SoundWorld, points: readonly Vector3[], coarsenessM: number): RayHit | null {
  let walked = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!, b = points[i + 1]!, seg = sub(b, a), segLen = len(seg);
    if (!(segLen > 0.01)) continue;
    const hit = world.ray(a, mul(seg, 1 / segLen), segLen - (i === points.length - 2 ? 0.015 : 0), coarsenessM);
    if (hit) return { ...hit, distanceM: walked + hit.distanceM };
    walked += segLen;
  }
  return null;
}

interface Wall { readonly hit: RayHit; readonly surface: Surface; readonly thickM: Metres; readonly cos: number }
function collectThinWalls(
  world: SoundWorld,
  from: Vector3,
  dir: Vector3,
  directM: number,
  coarsenessM: number,
): { walls: Wall[]; blockedSolid: boolean } {
  const walls: Wall[] = [];
  let offset = 0;
  for (let count = 0; count < 4 && offset < directM - 0.03; count++) {
    const start = along(from, dir, offset);
    const hit = world.ray(start, dir, directM - offset - 0.02, coarsenessM);
    if (!hit) return { walls, blockedSolid: false };
    if (hit.thickM === undefined || hit.thickM <= 0 || !hit.surface) return { walls: [], blockedSolid: true };
    const cos = Math.max(0.05, Math.abs(dot(hit.normal as Vector3, dir)));
    walls.push({ hit, cos, thickM: hit.thickM, surface: hit.surface });
    const stepPast = hit.distanceM + hit.thickM / cos + 0.04;
    offset += stepPast;
  }
  const restStart = along(from, dir, Math.min(offset, directM));
  const restLen = directM - offset - 0.02;
  if (restLen > 0.02 && world.ray(restStart, dir, restLen, coarsenessM) !== null) return { walls: [], blockedSolid: true };
  return { walls, blockedSolid: false };
}

export function traceStraightPaths(world: SoundWorld, source: Source, ears: Ears, options: StraightOptions = {}): TracedPath[] {
  const s = metresIn(world, source.place), e = metresIn(world, ears.place), srcPos = s, earPos = e;
  const chord = sub(e, s), directM = len(chord);
  if (!(directM > 1e-4) || directM > source.reach) return [];

  const medEar = world.medium(e), medSrc = world.medium(s);
  if (!medEar && !medSrc) return [];
  if (!medEar) return [];
  const onHull = !medSrc && !!world.clearance && world.clearance(s) < TOUCHES_HULL_M;
  if (!medSrc && !onHull) return [];

  const activeMedium = medEar;
  const coarsenessM = options.coarsenessM ?? Math.max(0.25, Math.min(8, directM / 250));
  const minGain = options.minGain ?? 1e-14;

  const up = asV3(activeMedium.up);
  const chordDir = mul(chord, 1 / directM);
  const horizRaw = along(chord, up, -dot(chord, up)), horizLen = len(horizRaw);
  const horizDir: Vector3 = horizLen > 1e-5 ? mul(horizRaw, 1 / horizLen) : chordDir;

  const kappa = medSrc ? bendPerM(activeMedium, horizDir) : 0;
  const arc = buildRefractedArc(s, e, up, kappa);
  const isBent = Math.abs(arc.midSagM) >= 0.05;

  const windAlong = dot(asV3(activeMedium.windMps), chordDir);
  const effectiveSpeed = Math.max(10, activeMedium.soundMps + windAlong);
  const shift = dopplerShift(activeMedium, source.velocity, ears.velocity, arc.launchDir, arc.arriveTravelDir);

  if (!medSrc) {
    const { walls, blockedSolid } = collectThinWalls(world, s, chordDir, directM, coarsenessM);
    if (blockedSolid || !walls.length) return [];
    const gain = bandsOf(b => {
      let trans = 1;
      for (const w of walls) trans *= letThrough(medEar, medEar, w.surface, w.thickM, BAND_HZ[b]!, w.cos);
      const spread = 1 / (4 * Math.PI * directM * directM);
      return trans * spread * keeps(medEar, b, directM);
    });
    if (Math.max(...gain) < minGain) return [];
    return [{
      from: source.address,
      delay: directM / effectiveSpeed,
      gain,
      direction: [-chordDir[0], -chordDir[1], -chordDir[2]],
      shift,
      order: 0,
      way: 'through',
      stuffs: walls.map(w => w.hit.what),
      points: [srcPos, ...walls.map(w => w.hit.at), earPos],
      why: `hull-borne through ${walls.map(w => `${w.thickM.toFixed(2)} m ${w.hit.what}`).join(', ')}`,
    }];
  }

  const arcHit = tracePolyline(world, arc.points, coarsenessM);
  if (!arcHit) {
    const { gain: fresnelGain, minClearanceM } = clearanceBands(world, arc.points, activeMedium.soundMps);
    const spread = 1 / (4 * Math.PI * arc.arcLengthM * arc.arcLengthM);
    const gain = bandsOf(b =>
      fresnelGain[b]! * spread * keeps(activeMedium, b, arc.arcLengthM),
    );
    if (Math.max(...gain) < minGain) return [];
    const direction: Vec3 = [-arc.arriveTravelDir[0], -arc.arriveTravelDir[1], -arc.arriveTravelDir[2]];
    const grazed = fresnelGain[0]! < 0.96;
    return [{
      from: source.address,
      delay: arc.arcLengthM / effectiveSpeed,
      gain,
      direction,
      shift,
      order: 0,
      way: isBent ? 'bent' : 'straight',
      stuffs: [],
      points: arc.points,
      why: isBent
        ? `bent ${arc.midSagM > 0 ? 'downward over ground' : 'upward'} (arch ${arc.midSagM.toFixed(2)} m)`
        : grazed
          ? `clear line with Fresnel grazing (${minClearanceM.toFixed(2)} m clearance)`
          : 'unobstructed straight way',
    }];
  }

  const out: TracedPath[] = [];

  const { walls, blockedSolid } = collectThinWalls(world, s, chordDir, directM, coarsenessM);
  if (!blockedSolid && walls.length > 0) {
    const spread = 1 / (4 * Math.PI * directM * directM);
    const gain = bandsOf(b => {
      let trans = 1;
      for (const w of walls) trans *= letThrough(medSrc, medEar, w.surface, w.thickM, BAND_HZ[b]!, w.cos);
      return trans * spread * keeps(activeMedium, b, directM);
    });
    if (Math.max(...gain) >= minGain) {
      const mass = walls.reduce((acc, w) => acc + w.surface.densityKgM3 * w.thickM, 0);
      out.push({
        from: source.address,
        delay: directM / effectiveSpeed,
        gain,
        direction: [-chordDir[0], -chordDir[1], -chordDir[2]],
        shift,
        order: 0,
        way: 'through',
        stuffs: walls.map(w => w.hit.what),
        points: [srcPos, ...walls.map(w => w.hit.at), earPos],
        why: `through ${walls.map(w => `${w.thickM.toFixed(2)} m ${w.hit.what}`).join(', ')} (${mass.toFixed(1)} kg/m2)`,
      });
    }
  }

  const detour = findDiffractionDetour(world, srcPos, earPos, activeMedium.up, arcHit.what, coarsenessM);
  const straightBlocked = world.ray(s, chordDir, directM - 0.02, coarsenessM) !== null;
  if (detour || (!straightBlocked && arc.midSagM < 0)) {
    const midChord: Vector3 = [0.5 * (s[0] + e[0]), 0.5 * (s[1] + e[1]), 0.5 * (s[2] + e[2])];
    const groundClearM = world.clearance ? Math.max(0, world.clearance(midChord)) : 0;
    const penetrationM = arc.midSagM < 0 ? Math.max(0.05, Math.abs(arc.midSagM) - groundClearM) : 0;
    const refractiveExtraDetourM = arc.midSagM < 0
      ? Math.hypot(0.5 * directM, penetrationM) * 2 - directM
      : 0;
    const totalDetourM = (detour?.detourM ?? 0) + refractiveExtraDetourM;
    const totalLengthM = directM + totalDetourM;
    const diffGain = edgeBands(totalDetourM, activeMedium.soundMps, true);
    const spread = 1 / (4 * Math.PI * totalLengthM * totalLengthM);
    const launchDir = detour?.launchDir ?? arc.launchDir;
    const arrivalDir: Vec3 = detour?.arrivalDir ?? [-arc.arriveTravelDir[0], -arc.arriveTravelDir[1], -arc.arriveTravelDir[2]];
    const arriveTravel: Vec3 = [-arrivalDir[0], -arrivalDir[1], -arrivalDir[2]];
    const diffShift = dopplerShift(activeMedium, source.velocity, ears.velocity, launchDir, arriveTravel);
    const gain = bandsOf(b =>
      diffGain[b]! * spread * keeps(activeMedium, b, totalLengthM),
    );
    if (Math.max(...gain) >= minGain) {
      const nu1k = Math.sqrt(4 * totalDetourM / (activeMedium.soundMps / BAND_HZ[4]));
      const pureRefractiveShadow = !detour;
      out.push({
        from: source.address,
        delay: totalLengthM / effectiveSpeed,
        gain,
        direction: arrivalDir,
        shift: diffShift,
        order: 0,
        way: pureRefractiveShadow ? 'bent' : 'edge',
        stuffs: [detour?.stuff ?? arcHit.what],
        points: detour?.points ?? arc.points,
        why: pureRefractiveShadow
          ? `upwind or warm-ground refractive shadow over ${arcHit.what} (Fresnel nu=${nu1k.toFixed(2)} at 1 kHz)`
          : `diffracted past ${detour.stuff} (detour ${totalDetourM.toFixed(2)} m, Fresnel nu=${nu1k.toFixed(2)} at 1 kHz)`,
      });
    }
  }

  return out;
}
