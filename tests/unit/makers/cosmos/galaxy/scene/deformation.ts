import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { generateGalaxySplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { canonicalToDiscBasis, newMapSample, quatToMat3, RigidMap } from '../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { covarianceOf, mul3 } from '../../../../../../src/makers/cosmos/galaxy/scene/tides/matrix';
import { buildGalaxyScene, simPerCanonical } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { evaluateDynamicalMerger } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
const frob = (matrix: Float64Array) => Math.sqrt(matrix.reduce((sum, x) => sum + x * x, 0));

export function checkDeformation() {
  it('takes carried cluster births from their placed frame once', () => {
    const params = { ...PRESETS.cartwheel_ring, nStellar: 1200, smallNebulae: false, generator: 'measured' as const };
    const scene = generateProceduralSplats(params);
    const maps = buildGalaxyScene(params).galaxies;
    const index = scene.galaxies!.findIndex(part => part.carried?.born);
    expect(index).toBeGreaterThanOrEqual(0);
    const part = scene.galaxies![index]!;
    const clusters = part.ctx.clusters!;
    expect(clusters.length).toBeGreaterThan(0);
    const map = maps[index]!.map!;
    const sample = newMapSample();
    for (const cluster of clusters) {
      const placed = scene.structureCtx.clusters!.find(row => row.seed === (cluster.seed + (index << 24)) >>> 0)!;
      map.map(...cluster.center, true, sample);
      expect(placed.center).toEqual(sample.x);
    }
  });

  it('zero companion force: every flow map is the identity to round-off (J = I, D = 0)', () => {
    for (const id of ['antennae_merger', 'merger_parallel_tails', 'merger_minor']) {
      const p = findScenario(id).params;
      for (const mTime of [4, 10, 18]) {
        const st = evaluateDynamicalMerger({ ...p, mTime }, { isolate: true });
        for (const f of st.flows) {
          if (!f) continue;
          const rd = st.gals[f.gal].rd;
          let maxD = 0;
          for (const v of f.disp) maxD = Math.max(maxD, Math.abs(v));
          expect(maxD).toBeLessThan(1e-3 * rd);
        }
      }
    }
  });

  it.each([
    { mTime: 0, posTol: 1e-4, covTol: 1e-3 },
    { mTime: 1, posTol: 0.005, covTol: 0.005 },
  ])('places a widely separated progenitor’s clusters nearly rigidly (mTime $mTime)', ({ mTime, posTol, covTol }) => {
    const params = { ...findScenario('antennae_merger').params, mPeri: 3.2, mTime, nStellar: 2400, smallNebulae: false };
    const scene = buildGalaxyScene(params), state = scene.dynamics!;
    expect(state.unframedSep).toBeGreaterThan(30 * state.gals[0].rd);
    const merged = generateProceduralSplats(params).structureCtx.clusters!;
    let offset = 0;
    for (const [index, { spec }] of scene.galaxies.entries()) {
      const galaxy = state.gals[index as 0 | 1]!;
      const centre = index === 0 ? state.core0 : state.core1;
      const basis = canonicalToDiscBasis(galaxy.e1, galaxy.e2, galaxy.n, spec.params.winding === -1 ? -1 : 1);
      const scale = state.scaleFactor * simPerCanonical(galaxy.rd);
      const rigid = new RigidMap(centre, basis, scale);
      const { structureCtx } = generateGalaxySplats(spec.params, undefined, {
        exactBudgetMode: false, starburstGain: scene.starburstGain, dustBudget: spec.params.nDustEmit,
      });
      const clusters = structureCtx.clusters!;
      expect(clusters.length).toBeGreaterThan(0);
      let displacement = 0, radius = 0, covarianceError = 0, covarianceNorm = 0;
      const sample = newMapSample();
      for (const before of clusters) {
        const after = merged[offset++]!;
        expect(after.seed).toBe((before.seed + (index << 24)) >>> 0);
        expect(after.lum1e6LsunR).toBe(before.lum1e6LsunR);
        rigid.map(...before.center, true, sample);
        displacement += before.lum1e6LsunR * after.center.reduce((sum, x, i) => sum + (x - sample.x[i]!) ** 2, 0);
        radius += before.lum1e6LsunR * sample.x.reduce((sum, x, i) => sum + (x - centre[i]!) ** 2, 0);
        const rot = mul3(basis, quatToMat3(...before.quat, new Float64Array(9)), new Float64Array(9));
        const [a, b, c] = before.tidal;
        const expected = covarianceOf(rot, a * scale, b * scale, c * scale, new Float64Array(9));
        const actual = covarianceOf(quatToMat3(...after.quat, new Float64Array(9)), ...after.tidal, new Float64Array(9));
        covarianceError += before.lum1e6LsunR * frob(actual.map((x, i) => x - expected[i]!));
        covarianceNorm += before.lum1e6LsunR * frob(expected);
      }
      expect(Math.sqrt(displacement / radius)).toBeLessThan(posTol);
      expect(covarianceError / covarianceNorm).toBeLessThan(covTol);
    }
    expect(offset).toBe(merged.length);
  });
}
