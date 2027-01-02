import { describe, expect, it } from 'vitest';
import { Mesh, Rand, Scene, cross, dot, len, sub, transformPoint } from '../../../../../src/makers/life/flora/growth/kit';
import {
  TABLE_SPRIG_RADIUS_M,
  buildCoralColony,
  buildDrifter,
  buildKelpPlant,
  buildRubbleChip,
  buildSeagrassTuft,
  buildSmokeVolume,
  buildTubeWorms,
  buildVentChimney,
  buildVentShrimp,
  buildWhiteAnemone,
  crowd,
  growBranchSkeleton,
  growOrganism,
  shapedCoral,
} from '../../../../../src/makers/life/reef/grow';
import { BENTHIC_RECORDS, CORALS, CORAL_RECORDS, imaginedReefKinds } from '../../../../../src/makers/life/reef/records';
import { buildReferenceParityView } from '../../../../../src/makers/life/reef/proof';
import { PIG } from '../../../../../src/makers/life/reef/stuff';
import { waveShiftM, type SwellSpec } from '../../../../../src/makers/life/reef/surge';

const signedVolume = (mesh: Mesh): number => {
  let vol = 0;
  for (let i = 0; i < mesh.nt; i++) {
    const a = mesh.at(mesh.f.a[3 * i]!);
    const b = mesh.at(mesh.f.a[3 * i + 1]!);
    const c = mesh.at(mesh.f.a[3 * i + 2]!);
    vol += dot(a, cross(b, c)) / 6;
  }
  return vol;
};

describe('reef design records and compositional organism makers', () => {
  it('defines all 19 stony coral kinds and 23 benthic soft/sponge/invert/weed kinds', () => {
    expect(CORAL_RECORDS).toHaveLength(19);
    expect(BENTHIC_RECORDS).toHaveLength(23);
    for (const coral of CORAL_RECORDS) {
      expect(coral.sizeM[0]).toBeGreaterThan(0);
      expect(coral.sizeM[1]).toBeGreaterThanOrEqual(coral.sizeM[0]);
      expect(coral.hues.length).toBeGreaterThan(0);
    }
  });

  it('grows stout and low in surf, thin and open in calm water, with spaced branch tips and valid table sprigs', () => {
    const base = CORALS.corymb!;
    const surf = shapedCoral(base, { light: 0.8, flow: 0.95 });
    const calm = shapedCoral(base, { light: 0.2, flow: 0.1 });
    const measure = (coral: typeof base): [number, number] => {
      const limbs = growBranchSkeleton(coral, new Rand(5), 0.3);
      const radii = limbs.flatMap(l => l.radiiM);
      const meanRadius = radii.reduce((a, b) => a + b, 0) / radii.length;
      const maxZ = Math.max(...limbs.flatMap(l => l.points.map(p => p[2])));
      return [meanRadius, maxZ];
    };
    const [surfR, surfH] = measure(surf);
    const [calmR, calmH] = measure(calm);
    expect(surfR).toBeGreaterThan(1.4 * calmR);
    expect(surfH).toBeLessThan(0.8 * calmH);

    const staghorn = CORALS.staghorn!;
    const limbs = growBranchSkeleton(staghorn, new Rand(3), 0.7).filter(l => l.points.length > 6);
    const tips = limbs.map(l => l.points[l.points.length - 1]!);
    let crowded = 0;
    for (const a of tips) {
      const nearest = Math.min(...tips.filter(b => b !== a).map(b => len(sub(a, b))));
      if (nearest < 0.3 * staghorn.gapM!) crowded++;
    }
    expect(crowded / tips.length).toBeLessThan(0.12);

    const sprigDiamMm = 2 * TABLE_SPRIG_RADIUS_M * 1000;
    expect(sprigDiamMm).toBeGreaterThanOrEqual(2.5);
    expect(sprigDiamMm).toBeLessThanOrEqual(4.9);
  });

  it('builds outward-facing, finite, deterministic stony corals across levels and preserves size/tone', () => {
    for (const name of ['cauliflower', 'honeycomb', 'boulder'] as const) {
      for (const level of [1, 2, 3]) {
        const make = (): Mesh => {
          const sc = new Scene();
          const colony = buildCoralColony(sc, CORALS[name]!, 4, 0.25, undefined, level);
          return sc.mesh[colony.parts[0]!.mesh!]!;
        };
        const first = make();
        const second = make();
        expect(first.nt, `${name} L${level}`).toBeGreaterThan(100);
        expect(first.p.get().every(Number.isFinite), `${name} L${level}`).toBe(true);
        expect(first.q.get().every(Number.isFinite), `${name} L${level}`).toBe(true);
        expect(signedVolume(first), `${name} L${level} volume`).toBeGreaterThan(0);
        expect(first.p.get().slice(0, 300)).toEqual(second.p.get().slice(0, 300));
      }
    }

    const measureColony = (fine: number): [number, number, number] => {
      const sc = new Scene();
      const colony = buildCoralColony(sc, CORALS.cauliflower!, 4, 0.3, undefined, fine);
      const mesh = sc.mesh[colony.parts[0]!.mesh!]!;
      let topZ = 0;
      let pigmentSum = 0;
      for (let i = 0; i < mesh.nv; i++) {
        topZ = Math.max(topZ, mesh.p.a[3 * i + 2]!);
        pigmentSum += mesh.c.a[3 * i]! / mesh.nv;
      }
      const grid = new Uint8Array(4096);
      for (let i = 0; i < mesh.nt; i++) {
        for (let k = 0; k < 24; k++) {
          const u = Math.sqrt((k * 0.618) % 1);
          const v = (k * 0.755) % 1;
          const w = [1 - u, u * (1 - v), u * v];
          let x = 0;
          let y = 0;
          for (let c = 0; c < 3; c++) {
            const q = mesh.at(mesh.f.a[3 * i + c]!);
            x += w[c]! * q[0];
            y += w[c]! * q[1];
          }
          const gx = Math.floor((x / 0.5 + 0.5) * 64);
          const gy = Math.floor((y / 0.5 + 0.5) * 64);
          if (gx >= 0 && gy >= 0 && gx < 64 && gy < 64) grid[gx * 64 + gy] = 1;
        }
      }
      return [topZ, pigmentSum, grid.reduce((a, b) => a + b, 0)];
    };
    const near = measureColony(1);
    const far = measureColony(3);
    expect(Math.abs(near[0] / far[0] - 1)).toBeLessThan(0.08);
    expect(Math.abs(near[1] / far[1] - 1)).toBeLessThan(0.15);
    expect(Math.abs(near[2] / far[2] - 1)).toBeLessThan(0.30);
  });

  it('builds all 19 coral kinds and all 23 benthic kinds cleanly and preserves far-form outline and tone', () => {
    for (const coral of CORAL_RECORDS) {
      const sc = new Scene();
      const colony = growOrganism(sc, { record: coral, seed: 3, sizeM: coral.sizeM[0], level: 2 });
      expect(colony.triangles, coral.name).toBeGreaterThan(20);
      for (const m of sc.mesh) expect(m.p.get().every(Number.isFinite), coral.name).toBe(true);
    }
    for (const benthic of BENTHIC_RECORDS) {
      for (const level of [1, 2, 3]) {
        const sc = new Scene();
        const colony = growOrganism(sc, { record: benthic, seed: 2, sizeM: benthic.sizeM[0], level });
        expect(colony.triangles, `${benthic.name} L${level}`).toBeGreaterThan(10);
        for (const m of sc.mesh) expect(m.p.get().every(Number.isFinite), `${benthic.name} L${level}`).toBe(true);
      }
    }

    for (const name of ['corymb', 'boulder', 'staghorn', 'sea-fan'] as const) {
      const record = CORALS[name] ?? BENTHIC_RECORDS.find(b => b.name === name)!;
      const sampleLod = (level: number): [number, number, number] => {
        const sc = new Scene();
        const colony = growOrganism(sc, { record, seed: 4, sizeM: 0.3, level, env: { light: 0.4, flow: 0.5 } });
        const grid = new Uint8Array(400);
        let pigSum = 0;
        let vertCount = 0;
        for (const part of colony.parts) {
          const m = sc.mesh[part.mesh!]!;
          for (let i = 0; i < m.nt; i++) {
            for (let j = 0; j < 12; j++) {
              const u = Math.sqrt((j * 0.618) % 1);
              const v = (j * 0.755) % 1;
              const w = [1 - u, u * (1 - v), u * v];
              const pt = [0, 0, 0];
              for (let c = 0; c < 3; c++) {
                const e = transformPoint(part.m, m.at(m.f.a[3 * i + c]!));
                for (let axis = 0; axis < 3; axis++) pt[axis]! += w[c]! * e[axis]!;
              }
              const gx = Math.floor((pt[0]! / 0.4 + 0.5) * 20);
              const gz = Math.floor(pt[2]! / 0.4 * 20);
              if (gx >= 0 && gz >= 0 && gx < 20 && gz < 20) grid[gx * 20 + gz] = 1;
            }
          }
          for (let i = 0; i < m.nv; i++) {
            pigSum += m.c.a[3 * i]! * (part.tint?.[0] ?? 1);
            vertCount++;
          }
        }
        return [grid.reduce((a, b) => a + b, 0), pigSum / vertCount, colony.triangles];
      };
      const near = sampleLod(2);
      const far = sampleLod(4);
      expect(Math.abs(far[0] / near[0] - 1), `${name} outline`).toBeLessThan(0.25);
      expect(Math.abs(far[1] / near[1] - 1), `${name} tone`).toBeLessThan(0.25);
      expect(far[2], `${name} triangles`).toBeLessThan(1500);
    }
  });

  it('handles broken limbs, bleaching state, swaying kelp, seagrass, vents, drifters, and imagined relatives off by default', () => {
    const areaOf = (broken: number): number => {
      const sc = new Scene();
      const colony = buildCoralColony(sc, CORALS.cauliflower!, 4, 0.35, undefined, 2, { broken, dead: 0 });
      return sc.mesh[colony.parts[0]!.mesh!]!.area(() => true);
    };
    const whole = areaOf(0);
    const brokenArea = areaOf(0.5);
    expect(brokenArea).toBeLessThan(0.97 * whole);
    expect(brokenArea).toBeGreaterThan(0.35 * whole);

    const sc = new Scene();
    const swell: SwellSpec = { heightM: 1.5, periodS: 10, headingRad: 0.3, bedDepthM: 10 };
    const kelpT0 = buildKelpPlant(sc, 1, 8, 5, 2, p => waveShiftM(swell, 0, 0, p[2] - 8, 0));
    const kelpT4 = buildKelpPlant(sc, 1, 8, 5, 2, p => waveShiftM(swell, 0, 0, p[2] - 8, 4));
    expect(kelpT0.triangles).toBeGreaterThan(200);
    const stipe0 = sc.mesh[kelpT0.parts[0]!.mesh!]!.p.get();
    const stipe4 = sc.mesh[kelpT4.parts[0]!.mesh!]!.p.get();
    let maxShift = 0;
    for (let i = 0; i < stipe0.length; i += 3) {
      maxShift = Math.max(maxShift, Math.hypot(stipe0[i]! - stipe4[i]!, stipe0[i + 1]! - stipe4[i + 1]!));
    }
    expect(maxShift).toBeGreaterThan(0.15);

    const grass = buildSeagrassTuft(sc, 2, 0.4, 16, 1, p => p);
    expect(grass.nt).toBeGreaterThan(80);

    const chimney = buildVentChimney(sc, 3, 3.2, 2);
    expect(chimney.mesh.nt).toBeGreaterThan(100);
    expect(chimney.mouths.length).toBeGreaterThanOrEqual(3);
    const smoke = buildSmokeVolume(sc, 2, 4.0, 0.055, 1.5, [16, 16, 24]);
    expect(smoke.volume.dens.some(d => d > 0.1)).toBe(true);
    expect(buildTubeWorms(sc, 1, 20, 0.25, 0.8, 1).nt).toBeGreaterThan(100);
    expect(buildVentShrimp(sc).nt).toBeGreaterThan(50);
    expect(buildWhiteAnemone(sc, 1, 1).nt).toBeGreaterThan(50);
    expect(crowd(sc, 'mussel', 0, 1).nt).toBeGreaterThan(50);
    expect(crowd(sc, 'barnacle', 0, 1).nt).toBeGreaterThan(30);
    expect(buildRubbleChip(sc, 1).nt).toBeGreaterThan(30);
    for (const dk of ['comb', 'chain', 'spark'] as const) {
      expect(buildDrifter(sc, 2, dk).nt, dk).toBeGreaterThan(20);
    }

    const pigKeysBefore = Object.keys(PIG).sort();
    expect(imaginedReefKinds({ imaginedLife: false, starWarmthK: 3200, gravityMS2: 9.81, seed: 1 })).toHaveLength(0);
    const alien = imaginedReefKinds({ imaginedLife: true, starWarmthK: 3200, gravityMS2: 14, seed: 1 }, 6);
    expect(alien).toHaveLength(6);
    expect(Object.keys(PIG).sort()).toEqual(pigKeysBefore);
    const alienColony = buildCoralColony(sc, alien[0]!, 1, 0.3, undefined, 2);
    expect(alienColony.triangles).toBeGreaterThan(50);
  });

  it('carves Turing valleys on foreground 0.64m brain coral at level 1, Voronoi walls on honeycomb, and unit-scaled vent smoke', () => {
    const scBrain = new Scene();
    const brain = buildCoralColony(scBrain, CORALS.brain!, 41, 0.64, { light: 0.5, flow: 0.3 }, 1);
    const brainMesh = scBrain.mesh[brain.parts[0]!.mesh!]!;
    let steepValleyWalls = 0;
    for (let i = 0; i < brainMesh.nv; i++) {
      const px = brainMesh.p.a[3 * i]!;
      const py = brainMesh.p.a[3 * i + 1]!;
      const pz = brainMesh.p.a[3 * i + 2]!;
      if (pz <= 0.12) continue;
      const rLen = Math.hypot(px, py, pz);
      const nx = brainMesh.q.a[3 * i]!;
      const ny = brainMesh.q.a[3 * i + 1]!;
      const nz = brainMesh.q.a[3 * i + 2]!;
      const align = (px * nx + py * ny + pz * nz) / Math.max(1e-6, rLen);
      if (align < 0.72) steepValleyWalls++;
    }
    expect(steepValleyWalls).toBeGreaterThan(2000);

    const scStar = new Scene();
    const starA = buildCoralColony(scStar, CORALS.honeycomb!, 41, 0.42, { light: 0.5, flow: 0.3 }, 1);
    const scStar2 = new Scene();
    const starB = buildCoralColony(scStar2, CORALS.honeycomb!, 41, 0.42, { light: 0.5, flow: 0.3 }, 1);
    expect(starA.triangles).toBe(starB.triangles);
    expect(scStar.mesh[starA.parts[0]!.mesh!]!.p.get().slice(0, 600)).toEqual(
      scStar2.mesh[starB.parts[0]!.mesh!]!.p.get().slice(0, 600),
    );

    const vent = buildReferenceParityView('vent-colony', { renderCpu: false, detailedProps: false });
    const smokeVols = vent.packet.volumes.filter(v => v.kind === 'vent-smoke');
    expect(smokeVols.length).toBeGreaterThanOrEqual(1);
    for (const vol of smokeVols) {
      expect(vol.attenuationPerM).toBe(1.0);
    }
  });
});
