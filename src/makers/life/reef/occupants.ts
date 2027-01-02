import { phase, rate } from '../../../universe/time/clock';
import { Rand, along, TAU, type Vector3 } from '../flora/growth/kit';
import { bleachingAndAgeState, coverAtSpot, ecologicalLiking, habitatOrganisms, habitatSpot, levelOfColony,
  type PlacementWant, type SeaHabitat } from './habitat';
import { KELP_RECORD } from './records';
import { reefSchool } from './schools';
import type { ReefForm } from './standing';

export function* occupants(habitat: SeaHabitat, want: PlacementWant, schoolSite: boolean) {
  if (!habitat.submerged || !habitat.habitable || !habitat.lifeStage || habitat.lifeStage === 'lifeless' || habitat.lifeStage === 'slime') return;
  const organisms = habitatOrganisms(habitat);
  const cover = coverAtSpot(habitat, organisms);
  const pixelRad = 2 * Math.tan(want.fovDeg * Math.PI / 360) / want.widthPx;
  if (schoolSite) yield* reefSchool(habitat, cover, want.eye, pixelRad);
  const { seed, swell, depthM } = habitat;
  const rng = new Rand(seed);
  const spot = habitatSpot(habitat);
  const phase01 = phase(habitat.moment, rate(swell.periodS));
  const spinRad = TAU * rng.u();
  const direction: Vector3 = [Math.cos(spinRad), Math.sin(spinRad), 0];
  const matrix = along(spot.n, direction, spot.p);
  if (rng.u() < cover.kelpCover) {
    const [least, most] = KELP_RECORD.stipeCountRange;
    const stipes = least + Math.floor(rng.u() * (most - least + 1));
    // source: reef-life scenes.ts, kelp stand growth and coarse frond distance in metres.
    const level = Math.hypot(want.eye[0], want.eye[1]) > 12 ? 2 : 0;
    const form: ReefForm = { kelp: { seed, depthM: Math.min(depthM, 12), stipes, level, swell, timeS: phase01 * swell.periodS } };
    yield { form, matrix };
  }
  if (rng.u() >= cover.coralCover + cover.weedCover + cover.spongeCover + cover.softCover) return;
  const weights = organisms.map(record => ecologicalLiking(record, spot));
  let pick = rng.u() * weights.reduce((sum, score) => sum + score, 0);
  for (const [index, record] of organisms.entries()) {
    pick -= weights[index]!;
    if (pick >= 0) continue;
    const sizeM = record.sizeM[0];
    const env = { light: spot.light, flow: spot.flow };
    const level = levelOfColony({ record, seed, sizeM, env, spinRad, p: spot.p, n: spot.n, alongM: 0, acrossM: 0 }, want);
    const state = bleachingAndAgeState(habitat, seed, record).state;
    const form: ReefForm = { colony: { record, seed, sizeM, level, state, env, swell, depthM, phase01 } };
    yield { form, matrix };
    break;
  }
}
