import { reefPlaceColonies, type ReefPlace } from './places';
import { shapesOf } from '../../shared/laid/shapes';
import { Scene, type Mesh, type Part, UNIT } from '../flora/growth/kit';
import { buildKelpPlant, growOrganism, type GrowthOrder } from './grow';
import { table, stuffToLaidMaterial } from './stuff';
import type { LaidScene, LaidMesh } from '../../shared/laid/scene';
import { fish, type Fish } from '../fauna/reef/swim';
import { waveShiftM, type SwellSpec } from './surge';

export function meshToLaid(mesh: Mesh): LaidMesh {
  return {
    corners: mesh.nv,
    triangles: mesh.nt,
    p: mesh.p.get(),
    n: mesh.q.get(),
    t: mesh.t.get(),
    c: mesh.c.get(),
    f: mesh.f.get(),
    m: mesh.m,
  };
}

export type ReefForm =
  | { readonly colony: GrowthOrder }
  | { readonly kelp: { seed: number; depthM: number; stipes: number; level: number; swell: SwellSpec; timeS: number } }
  | { readonly swimmer: { species: Fish; face: number; phase01: number; level: number } };

function grow(scene: Scene, form: ReefForm): readonly Part[] {
  if ('colony' in form) return growOrganism(scene, form.colony).parts;
  if ('kelp' in form) {
    const { seed, depthM, stipes, level, swell, timeS } = form.kelp;
    return buildKelpPlant(scene, seed, depthM, stipes, level,
      p => waveShiftM(swell, p[0], p[1], p[2] - depthM, timeS)).parts;
  }
  const { species, face, phase01, level } = form.swimmer;
  return [{ mesh: scene.add(fish(scene, species, face, phase01, level)), m: UNIT }];
}

export function reefForm(form: ReefForm, incidentByBandWm2?: readonly number[]): LaidScene {
  const scene = new Scene();
  const parts = grow(scene, form);
  return {
    meshes: scene.mesh.map(meshToLaid),
    materials: table(scene).map(({ s }) => stuffToLaidMaterial(s, incidentByBandWm2)),
    copies: parts.flatMap(({ mesh, m, tint }) => mesh === undefined ? [] : [{ mesh, m, tint: tint ?? [1, 1, 1] }]),
  };
}

export interface ReefRequest {
  readonly form: ReefForm;
  readonly incidentByBandWm2: readonly number[];
}

export const reefJobs = {
  id: 'reef',
  jobs: {
    // source: garden-2m took 6544 ms on one thread of the cloud machine
    settle: { estimateMs: 6500, keep: 'reef-settle-1', run: ({ place }: { readonly place: ReefPlace }) => reefPlaceColonies(place) },
    // source: standing.test.ts, first inhabited site with schooling fish took 764 ms on the sandbox Mac.
    grow: { estimateMs: 764, keep: 'reef-grow-3', run: ({ form, incidentByBandWm2 }: ReefRequest) =>
      shapesOf({ reef: form }, reefForm(form, incidentByBandWm2)) },
  },
};
