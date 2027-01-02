import { starFieldPacked } from '../../../cosmos/magnetism/star/law';
import type { ArcMagneticField, Vec3 } from '../growth/surface-noise';
import { PcgGenerator, clampRange } from '../random';

export const dot3 = (left: Vec3, right: Vec3): number => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
export const length3 = (vec: Vec3): number => Math.sqrt(dot3(vec, vec));

export function unit3(vec: Vec3): Vec3 {
  const norm = Math.max(length3(vec), 1e-30);
  return [vec[0] / norm, vec[1] / norm, vec[2] / norm];
}

export const cross3 = (left: Vec3, right: Vec3): Vec3 => [
  left[1] * right[2] - left[2] * right[1],
  left[2] * right[0] - left[0] * right[2],
  left[0] * right[1] - left[1] * right[0],
];

export const addScaled3 = (base: Vec3, scale: number, dir: Vec3): Vec3 => [
  base[0] + scale * dir[0],
  base[1] + scale * dir[1],
  base[2] + scale * dir[2],
];

export const makeList = <T>(count: number, fn: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => fn(index));

export const SOURCE_SURFACE_RADII = 2.5;

// source: potential-field source-surface (PFSS) dipole + active-region bipoles with method-of-images return poles on r = rss so B_tan(r = rss) = 0.
export function seededStarArcField(star: {
  readonly starSeed: number;
  readonly magneticDipoleG: number;
  readonly spotCoverShare: number;
}): ArcMagneticField {
  const gen = new PcgGenerator([star.starSeed >>> 0, 0x50657472]);
  const dipoleScale = Math.max(0.5, Math.min(20, 0.5 * star.magneticDipoleG));
  const tilt = 0.08 + 0.14 * gen.random();
  const tiltAz = 2 * Math.PI * gen.random();
  const dipole: Vec3 = [
    dipoleScale * Math.sin(tilt) * Math.cos(tiltAz),
    dipoleScale * Math.sin(tilt) * Math.sin(tiltAz),
    dipoleScale * Math.cos(tilt),
  ];
  const activeCount = Math.max(6, Math.min(18, Math.round(6 + 120 * star.spotCoverShare)));
  const poles: number[][] = [];
  const twists: number[][] = [];
  const srcRadius = 0.97;
  const imageRadius = (SOURCE_SURFACE_RADII * SOURCE_SURFACE_RADII) / srcRadius;
  const imageChargeRatio = SOURCE_SURFACE_RADII / srcRadius;
  for (let i = 0; i < activeCount; i++) {
    const hemi = i % 2 === 0 ? 1 : -1;
    const lat = hemi * (0.12 + 0.28 * gen.random());
    const lon = 2 * Math.PI * gen.random();
    const strength = (0.15 + 0.9 * gen.random()) * dipoleScale;
    const sep = 0.04 + 0.06 * gen.random();
    const lead: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
    const trail: Vec3 = [Math.cos(lat) * Math.cos(lon + sep), Math.cos(lat) * Math.sin(lon + sep), Math.sin(lat)];
    poles.push([lead[0] * srcRadius, lead[1] * srcRadius, lead[2] * srcRadius, hemi * strength]);
    poles.push([trail[0] * srcRadius, trail[1] * srcRadius, trail[2] * srcRadius, -hemi * strength]);
    poles.push([lead[0] * imageRadius, lead[1] * imageRadius, lead[2] * imageRadius, -hemi * strength * imageChargeRatio]);
    poles.push([trail[0] * imageRadius, trail[1] * imageRadius, trail[2] * imageRadius, hemi * strength * imageChargeRatio]);
    twists.push([lead[0], lead[1], lead[2], (gen.random() < 0.5 ? -1 : 1) * (0.6 + 0.8 * gen.random()), 0.03 + 0.04 * gen.random(), 0.015 + 0.02 * gen.random()]);
  }
  return { m: dipole, rss: SOURCE_SURFACE_RADII, poles, twists };
}

// source: cloud/stars-look-3 solar.h Bfield and untwist potential-field source-surface line tracer.
export class Lines {
  private readonly flatPoles: Float64Array;

  constructor(private readonly starField: ArcMagneticField) {
    this.flatPoles = Float64Array.from(starField.poles.flat());
  }

  at(point: Vec3): Vec3 {
    return starFieldPacked(this.starField.m, this.starField.rss, this.flatPoles, point[0], point[1], point[2]);
  }

  private twistPoint(initial: Vec3, sign: 1 | -1): Vec3 {
    let current = initial;
    const twists = this.starField.twists;
    for (let idx = 0; idx < twists.length; idx++) {
      const twist = twists[sign < 0 ? idx : twists.length - 1 - idx]!;
      const axis: Vec3 = [twist[0]!, twist[1]!, twist[2]!];
      const along = dot3(current, axis);
      if (along <= 0) continue;
      const perpSq = Math.max(dot3(current, current) - along * along, 0);
      if (perpSq > 9 * twist[4]! ** 2) continue;
      const heightRatio = Math.max(along - 1, 0) / twist[5]!;
      const angle = sign * twist[3]! * Math.exp(-perpSq / twist[4]! ** 2) * heightRatio / (1 + heightRatio * heightRatio);
      if (Math.abs(angle) <= 1e-4) continue;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const perp = cross3(axis, current);
      const axial = along * (1 - cosA);
      current = [
        current[0] * cosA + perp[0] * sinA + axis[0] * axial,
        current[1] * cosA + perp[1] * sinA + axis[1] * axial,
        current[2] * cosA + perp[2] * sinA + axis[2] * axial,
      ];
    }
    return current;
  }

  line(seedPoint: Vec3, sampleCount: number): { readonly at: Vec3[]; readonly open: boolean } {
    const start = this.twistPoint(seedPoint, -1);
    const branches: [Vec3[], Vec3[]] = [[], []];
    const closedEnds: [boolean, boolean] = [false, false];
    for (const dirIndex of [0, 1] as const) {
      let cursor = start;
      for (let step = 0; step < 1500; step++) {
        const radius = length3(cursor);
        const altitude = radius - 1;
        if (altitude <= 0 && step) {
          branches[dirIndex].push([cursor[0] / radius, cursor[1] / radius, cursor[2] / radius]);
          closedEnds[dirIndex] = true;
          break;
        }
        branches[dirIndex].push(cursor);
        if (radius > this.starField.rss) break;
        const stepLen = clampRange(0.10 * altitude + 0.0010, 0.0010, 0.03) * (dirIndex ? 1 : -1);
        const midB = unit3(this.at(addScaled3(cursor, 0.5 * stepLen, unit3(this.at(cursor)))));
        cursor = addScaled3(cursor, stepLen, midB);
      }
    }
    let combined = [...branches[0].reverse(), ...branches[1].slice(1)];
    if (!closedEnds[0] && closedEnds[1]) combined.reverse();
    combined = combined.map(pt => this.twistPoint(pt, 1));
    const arcLengths = [0];
    for (let i = 1; i < combined.length; i++) {
      arcLengths.push(arcLengths[i - 1]! + length3(addScaled3(combined[i]!, -1, combined[i - 1]!)));
    }
    const resampled: Vec3[] = [];
    const totalLength = arcLengths[arcLengths.length - 1]!;
    for (let i = 0, seg = 0; i < sampleCount; i++) {
      const targetS = totalLength * i / (sampleCount - 1);
      while (seg + 2 < combined.length && arcLengths[seg + 1]! < targetS) seg++;
      const nextPt = combined[seg + 1];
      const frac = clampRange((targetS - arcLengths[seg]!) / Math.max(arcLengths[seg + 1]! - arcLengths[seg]!, 1e-9), 0, 1);
      resampled.push(nextPt ? addScaled3(combined[seg]!, frac, addScaled3(nextPt, -1, combined[seg]!)) : combined[0]!);
    }
    return { at: resampled, open: !(closedEnds[0] && closedEnds[1]) };
  }
}
