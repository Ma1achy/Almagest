import { direction, nodeAt, texelM } from '../../../../../../core/math/geometry/cube';
import { add, len, scale, type Vector3 } from '../../../../../../core/math/vec';
import type { Planet } from '../../../living/record';
import { listOf, matter, sheet, world, type Land, type Matter, type Sheet } from '../relief';
import { hashSheet, type SheetDigest } from './hash';

export interface GroundProbeSpec {
  readonly name: string;
  readonly land: Land;
  readonly radiusM: number;
  readonly face: number;
  readonly level: number;
  readonly x0: number;
  readonly y0: number;
  readonly nx: number;
  readonly ny: number;
}

export interface GroundProbeResult {
  readonly name: string;
  readonly face: number;
  readonly level: number;
  readonly x0: number;
  readonly y0: number;
  readonly nx: number;
  readonly ny: number;
  readonly digest: SheetDigest;
}

export interface ProbeDifference {
  readonly name: string;
  readonly field: 'missing' | 'heightCrc' | 'fieldsCrc' | 'matterCrc' | 'combinedCrc';
  readonly left: string | null;
  readonly right: string | null;
}

const DRY_LAND: Land = {
  seed: 4,
  gravity: 3.71,
  oldestGyr: 3.85,
};

const SMALL_LAND: Land = {
  seed: 409,
  gravity: 0.004,
  oldestGyr: 4.4,
  small: {
    body: {
      seed: 409,
      massKg: 1e15,
      radiusM: 6000,
      dayS: 24000,
      ageGyr: 4.4,
      from: 'belt',
      icy: false,
    },
    stuff: 'S',
  },
};

const LIVING_PLANET: Planet = {
  seed: 11,
  gravity: 9.6,
  age: 4.4,
  water: 0.68,
  warmth: 288,
  pressure: 101325,
  gases: { o2: 0.2, co2: 0.0004 },
  haze: 0.1,
  hazeKind: 'salt',
  day: 86164,
  tilt: 0.4,
  rivers: false,
};

const LIVING_LAND: Land = {
  seed: LIVING_PLANET.seed,
  gravity: LIVING_PLANET.gravity,
  oldestGyr: 3.9,
  planet: LIVING_PLANET,
};

export const DEFAULT_GROUND_PROBES: readonly GroundProbeSpec[] = [
  { name: 'dry-cratered-l0', land: DRY_LAND, radiusM: 3_389_500, face: 0, level: 0, x0: 16, y0: 20, nx: 9, ny: 9 },
  { name: 'dry-cratered-l5', land: DRY_LAND, radiusM: 3_389_500, face: 2, level: 5, x0: 64, y0: 96, nx: 9, ny: 9 },
  { name: 'small-body-l0', land: SMALL_LAND, radiusM: 6000, face: 1, level: 0, x0: 12, y0: 18, nx: 9, ny: 9 },
  { name: 'small-body-l3', land: SMALL_LAND, radiusM: 6000, face: 4, level: 3, x0: 32, y0: 48, nx: 9, ny: 9 },
  { name: 'living-world-l0', land: LIVING_LAND, radiusM: 6_371_000, face: 0, level: 0, x0: 24, y0: 24, nx: 9, ny: 9 },
];

function patchSlope(radiusM: number, face: number, level: number, patch: Sheet, x: number, y: number): Vector3 {
  const at = (a: number, b: number) => scale(direction(face, nodeAt(level, patch.x0 + a), nodeAt(level, patch.y0 + b)), radiusM);
  const height = (a: number, b: number) => patch.h[b * patch.nx + a]!;
  const along = add(at(x + 1, y), scale(at(x - 1, y), -1));
  const across = add(at(x, y + 1), scale(at(x, y - 1), -1));
  const lengthA = len(along);
  const lengthB = len(across);
  const slopeA = (height(x + 1, y) - height(x - 1, y)) / lengthA;
  const slopeB = (height(x, y + 1) - height(x, y - 1)) / lengthB;
  const cosine = (along[0] * across[0] + along[1] * across[1] + along[2] * across[2]) / (lengthA * lengthB);
  const denom = 1 - cosine * cosine;
  return add(
    scale(along, (slopeA - cosine * slopeB) / (lengthA * denom)),
    scale(across, (slopeB - cosine * slopeA) / (lengthB * denom)),
  );
}

export function runGroundProbe(probe: GroundProbeSpec): GroundProbeResult {
  const built = world(probe.land, probe.radiusM);
  const patch = sheet(built, probe.face, probe.level, probe.x0, probe.y0, probe.nx, probe.ny);
  const texel = texelM(probe.radiusM, probe.level);
  const substanceCount = listOf(built).length;
  const samples: Matter[] = [];
  for (let y = 1; y < probe.ny - 1; y++) {
    for (let x = 1; x < probe.nx - 1; x++) {
      const index = y * probe.nx + x;
      const dir = direction(probe.face, nodeAt(probe.level, probe.x0 + x), nodeAt(probe.level, probe.y0 + y));
      const rise = patchSlope(probe.radiusM, probe.face, probe.level, patch, x, y);
      const out: Matter = { share: new Float64Array(substanceCount), loose: 0, cover: [0, 0, 0, 0] };
      matter(built, dir, patch, index, rise, texel, out);
      samples.push(out);
    }
  }
  return {
    name: probe.name,
    face: probe.face,
    level: probe.level,
    x0: probe.x0,
    y0: probe.y0,
    nx: probe.nx,
    ny: probe.ny,
    digest: hashSheet(patch, samples),
  };
}

export function runGroundProbes(probes: readonly GroundProbeSpec[] = DEFAULT_GROUND_PROBES): GroundProbeResult[] {
  return probes.map(runGroundProbe);
}

export function compareProbeRuns(
  left: readonly GroundProbeResult[],
  right: readonly GroundProbeResult[],
): ProbeDifference[] {
  const byName = new Map(right.map(item => [item.name, item]));
  const diffs: ProbeDifference[] = [];
  const seen = new Set<string>();
  for (const a of left) {
    seen.add(a.name);
    const b = byName.get(a.name);
    if (!b) {
      diffs.push({ name: a.name, field: 'missing', left: a.digest.combinedCrc, right: null });
      continue;
    }
    for (const field of ['heightCrc', 'fieldsCrc', 'matterCrc', 'combinedCrc'] as const) {
      if (a.digest[field] !== b.digest[field]) {
        diffs.push({ name: a.name, field, left: a.digest[field], right: b.digest[field] });
      }
    }
  }
  for (const b of right) {
    if (!seen.has(b.name)) {
      diffs.push({ name: b.name, field: 'missing', left: null, right: b.digest.combinedCrc });
    }
  }
  return diffs;
}
