import { FISH, school, swimmerPose } from '../fauna/reef/swim';
import { phase, rate } from '../../../universe/time/clock';
import { Rand, TAU, type Vector3 } from '../flora/growth/kit';
import type { ReefForm } from './standing';

import type { CoverSummary, SeaHabitat } from './habitat';

// source: reef-life scenes.ts, schools by habitat.
export function defaultFishCounts(habitat: SeaHabitat, cover: CoverSummary): Readonly<Record<string, number>> {
  if (!habitat.submerged || !habitat.habitable || habitat.depthM > 65) return {};
  if (cover.community === 'kelp-forest') return { silverside: 36, snapper: 4, anthias: 8 };
  if (cover.community === 'seagrass-meadow') return { silverside: 40, wrasse: 3, parrot: 1 };
  if (cover.community === 'coral-reef') {
    if (habitat.depthM < 3.5) return { surgeon: 8, sergeant: 8, chromis: 14 };
    if (habitat.depthM > 16) return { anthias: 32, chromis: 14, fusilier: 18, butterfly: 2, grouper: 1 };
    return { chromis: 22, anthias: 16, butterfly: 2, sergeant: 4, wrasse: 2, surgeon: 2 };
  }
  return { silverside: 12 };
}

// source: reef-life scenes.ts, school spread, speed, settling interval and phase window.
export const SCHOOL_RADIUS_M = 2.4;
export function* schools(fishMap: Readonly<Record<string, number>>, fishSeed: number, centre: Vector3,
  radiusM: number, groundZ: (x: number, y: number) => number, timeS: number) {
  const rng = new Rand(fishSeed);
  for (const spec of Object.values(FISH)) {
    const count = fishMap[spec.name] ?? 0;
    if (count <= 0) continue;
    const groups = Math.max(1, Math.round(count / Math.min(count, spec.school * 1.3)));
    for (let g = 0; g < groups; g++) {
      const angle = rng.u() * TAU;
      const dist = radiusM * Math.sqrt(rng.u());
      const groupCount = Math.max(1, Math.round(count / groups));
      const c: Vector3 = [centre[0] + dist * Math.cos(angle), centre[1] + dist * Math.sin(angle), 0];
      c[2] = Math.min(
        -0.6,
        Math.max(centre[2], groundZ(c[0], c[1]) + (radiusM < 1 ? 0.12 + 0.15 * rng.u() : 0.35 + 1.0 * rng.u())),
      );
      const wide = Math.max(0.25, spec.size * 1.15 * Math.cbrt(groupCount));
      const swimmers = school(groupCount, spec.size, {
        at: c,
        spread: [wide * 1.5, wide * 1.5, wide * 0.6],
        head: [Math.cos(angle + 2), Math.sin(angle + 2), 0],
        seconds: 6 + (timeS % 10),
        seed: fishSeed * 31 + g,
        ground: groundZ,
        speed: groupCount > 20 ? 1.0 : 0.6,
        goal: () => c,
      })[0]!;
      yield { species: spec, swimmers };
    }
  }
}

export function* reefSchool(habitat: SeaHabitat, cover: CoverSummary, eye: Vector3, pixelRad: number) {
  const counts = defaultFishCounts(habitat, cover);
  const seed = habitat.seed * 41 + 4;
  const timeS = phase(habitat.moment, rate(10)) * 10;
  const bed = -habitat.depthM;
  for (const { species, swimmers } of schools(counts, seed, [0, 0, bed], SCHOOL_RADIUS_M, () => bed, timeS)) {
    for (const [i, swimmer] of swimmers.entries()) {
      if (swimmer.p[2] <= bed || swimmer.p[2] >= 0) continue;
      const { matrix, pose, face, fine } = swimmerPose(swimmer, i, eye, pixelRad, seed, species.size);
      const form: ReefForm = { swimmer: { species, level: fine, face, phase01: pose / 8 } };
      yield { form, matrix };
    }
  }
}
