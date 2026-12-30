import { shapesOf } from '../../shared/laid/shapes';
import { Scene, type Mesh, type Part, UNIT } from '../flora/growth/kit';
import { buildKelpPlant, growOrganism, type GrowthOrder } from './grow';
import { reflectance, threeBandRgb, table, stuffToLaidMaterial } from './stuff';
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
  const entries = table(scene);
  const meshes = scene.mesh.map(mesh => {
    const raw = meshToLaid(mesh);
    const colour = new Float32Array(3 * raw.corners);
    const seen = new Uint8Array(raw.corners);
    for (let i = 0; i < raw.triangles; i++) {
      const material = entries[raw.m[i]!]!.s;
      for (let k = 0; k < 3; k++) {
        const index = raw.f[3 * i + k]!;
        if (seen[index]) continue;
        seen[index] = 1;
        const offset = 3 * index;
        colour.set(threeBandRgb(reflectance(material, raw.c[offset]!, raw.c[offset + 1]!)), offset);
      }
    }
    return { ...raw, c: colour };
  });
  return {
    meshes,
    materials: entries.map(({ s }) => {
      const { rough, f0, bump, emit } = stuffToLaidMaterial(s, incidentByBandWm2);
      // source: matter/dress/stuff.wgsl, diffuse vertex reflectance in the standing material layout.
      return { kind: 11, refl: [1, 1, 1], rough, f0, bump, emit };
    }),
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
    // source: standing.test.ts, first inhabited site with schooling fish took 764 ms on the sandbox Mac.
    grow: { estimateMs: 764, keep: 'reef-grow-1', run: ({ form, incidentByBandWm2 }: ReefRequest) =>
      shapesOf({ reef: form }, reefForm(form, incidentByBandWm2)) },
  },
};
