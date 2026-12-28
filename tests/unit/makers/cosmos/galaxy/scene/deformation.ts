import { VolumeKind } from '../../../../../../src/makers/cosmos/galaxy/types';
import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { generateGalaxySplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import {
  canonicalToDiscBasis,
  deformSplatRange,
  newMapSample,
  RigidMap,
  symEigen3,
  type DeformationMap,
  type MapSample,
} from '../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { DEFORM_ANISOTROPY_MAX } from '../../../../../../src/makers/cosmos/galaxy/scene/tides/axes';
import { DUST_TAU_GAIN_MAX } from '../../../../../../src/makers/cosmos/galaxy/scene/tides/dust';
import { buildGalaxyScene, simPerCanonical } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { evaluateDynamicalMerger } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { SplatArchetype, SplatComponent } from '../../../../../../src/makers/cosmos/galaxy/types';
import { F, softplus, covariance, f16, frob } from './covariance';

export function checkDeformation() {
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

  it('Sigma\' = J Sigma J^T: a constant shear inside the clamp is exact unless it would make a needle; dust follows the stretch and keeps its mass', () => {
    const src = generateProceduralSplats({ ...PRESETS.spiral, nStellar: 600, nDustEmit: 120 });
    const A = new Float64Array([1.6, 0.35, 0.0, -0.2, 0.8, 0.1, 0.05, 0.0, 1.0]);
    const shear: DeformationMap = {
      kind: 'tidal',
      scale: 1,
      tailAgeYr: 0,
      map(px: number, py: number, pz: number, hot: boolean, out: MapSample): void {
        const M = hot ? new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) : A;
        for (let a = 0; a < 3; a++) out.x[a] = M[a * 3]! * px + M[a * 3 + 1]! * py + M[a * 3 + 2]! * pz;
        out.J.set(M);
        out.stretch = 1;
        out.unbound = false;
      },
    };
    const buf = new Float32Array(src.splats);
    const words = new Uint32Array(buf.buffer);
    deformSplatRange(buf, words, 0, src.count, shear);
    let checked = 0;
    let bounded = 0;
    let turned = 0;
    const dustAngles: number[] = [];
    let massChecked = 0;
    const A2 = new Float64Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) A2[r * 3 + c] = A[r * 3]! * A[c * 3]! + A[r * 3 + 1]! * A[c * 3 + 1]!;
    const stretchDir = (() => {
      const V = new Float64Array(9), w = new Float64Array(3);
      symEigen3(A2, V, w);
      const k = [0, 1, 2].sort((a, b) => w[b]! - w[a]!)[0]!;
      return [V[k]!, V[3 + k]!, V[6 + k]!];
    })();
    // source: Higham polar iteration R ← (R + R⁻ᵀ)/2.
    let Rp = new Float64Array(A);
    for (let it = 0; it < 60; it++) {
      const m = Rp;
      const c00 = m[4]! * m[8]! - m[5]! * m[7]!, c01 = m[5]! * m[6]! - m[3]! * m[8]!, c02 = m[3]! * m[7]! - m[4]! * m[6]!;
      const c10 = m[2]! * m[7]! - m[1]! * m[8]!, c11 = m[0]! * m[8]! - m[2]! * m[6]!, c12 = m[1]! * m[6]! - m[0]! * m[7]!;
      const c20 = m[1]! * m[5]! - m[2]! * m[4]!, c21 = m[2]! * m[3]! - m[0]! * m[5]!, c22 = m[0]! * m[4]! - m[1]! * m[3]!;
      const det = m[0]! * c00 + m[1]! * c01 + m[2]! * c02;
      const invT = [c00, c01, c02, c10, c11, c12, c20, c21, c22].map((v) => v / det);
      Rp = Rp.map((v, k) => 0.5 * (v + invT[k]!));
    }
    const eig = (S: Float64Array): { w: number[]; v: number[] } => {
      const V = new Float64Array(9);
      const w = new Float64Array(3);
      symEigen3(new Float64Array(S), V, w);
      const order = [0, 1, 2].sort((a, b) => w[b]! - w[a]!);
      return { w: order.map((k) => w[k]!), v: [V[order[0]!]!, V[3 + order[0]!]!, V[6 + order[0]!]!] };
    };
    for (let i = 0; i < src.count; i++) {
      const pop = words[i * F + 3]!;
      const comp = (pop >>> 8) & 0xf;
      const arch = (pop >>> 20) & 7;
      if (comp === SplatComponent.BULGE || comp === SplatComponent.HALO || (arch !== VolumeKind.STELLAR && arch !== SplatArchetype.FRACTAL_DUST)) continue;
      if (arch === 1) {
        const e1 = eig(covariance(buf, i));
        const cos = Math.abs(e1.v[0]! * stretchDir[0]! + e1.v[1]! * stretchDir[1]! + e1.v[2]! * stretchDir[2]!);
        dustAngles.push((Math.acos(Math.min(1, cos)) * 180) / Math.PI);
        const t0 = f16(new Uint32Array(src.splats.buffer, src.splats.byteOffset)[i * F + 14]! & 0xffff);
        const t1 = f16(words[i * F + 14]! & 0xffff);
        const area = (b: Float32Array) => {
          const s = [b[i * F + 4]!, b[i * F + 5]!, b[i * F + 6]!].sort((a, c) => c - a);
          return s[0]! * s[1]!;
        };
        if (t0 > 0) {
          expect(Math.abs((t1 * area(buf)) / (t0 * area(src.splats)) - 1)).toBeLessThan(2e-3);
          massChecked++;
        }
        expect(t1).toBeLessThanOrEqual(DUST_TAU_GAIN_MAX * t0 * 1.001);
        turned++;
        continue;
      }
      const S0 = covariance(src.splats, i);
      const S1 = covariance(buf, i);
      const E = new Float64Array(9);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          let acc = 0;
          for (let k = 0; k < 3; k++) for (let l = 0; l < 3; l++) acc += A[r * 3 + k]! * S0[k * 3 + l]! * A[c * 3 + l]!;
          E[r * 3 + c] = acc;
        }
      }
      const s0 = [src.splats[i * F + 4]!, src.splats[i * F + 5]!, src.splats[i * F + 6]!].sort((a, b) => b - a);
      const limit = Math.max(s0[0]! / s0[1]!, DEFORM_ANISOTROPY_MAX);
      const eE = eig(E);
      if (Math.sqrt(eE.w[0]! / eE.w[1]!) <= limit * (1 - 1e-3)) {
        const diff = E.map((v, k) => v - S1[k]!);
        expect(frob(diff) / frob(E)).toBeLessThan(2e-3);
        checked++;
      } else {
        const e1 = eig(S1);
        expect(Math.abs(e1.w[0]! / eE.w[0]! - 1)).toBeLessThan(2e-3);
        expect(Math.abs(e1.v[0]! * eE.v[0]! + e1.v[1]! * eE.v[1]! + e1.v[2]! * eE.v[2]!)).toBeGreaterThan(0.999);
        expect(Math.abs(Math.sqrt(e1.w[0]! / e1.w[1]!) / limit - 1)).toBeLessThan(2e-3);
        bounded++;
      }
    }
    const medianDust = [...dustAngles].sort((a, b) => a - b)[Math.floor(dustAngles.length / 2)]!;
    console.log(`shear: ${checked} exact, ${bounded} needle-bounded, ${turned} dust packets (${massChecked} with tau), median angle to the stretch ${medianDust.toFixed(1)} deg`);
    expect(checked).toBeGreaterThan(100);
    expect(turned).toBeGreaterThan(20);
    expect(medianDust).toBeLessThan(15);
    expect(massChecked).toBeGreaterThan(20);
  });

  it.each([
    { mTime: 0, posTol: 1e-4, covTol: 1e-3 },
    { mTime: 1, posTol: 0.005, covTol: 0.005 },
  ])('t0 isolation: a widely separated progenitor matches its spec rendered alone and placed rigidly (mTime $mTime)', ({ mTime, posTol, covTol }) => {
    const p = { ...findScenario('antennae_merger').params, mPeri: 3.2, mTime };
    const scene = buildGalaxyScene(p);
    const st = scene.dynamics!;
    expect(st.unframedSep).toBeGreaterThan(30 * st.gals[0].rd);
    const merged = generateProceduralSplats(p);
    const overrides = { exactBudgetMode: Math.round(p.nStellar) <= 1800, starburstGain: scene.starburstGain };

    let offset = 0;
    for (let gi = 0; gi < 2; gi++) {
      const g = scene.galaxies[gi]!;
      const G = st.gals[gi as 0 | 1];
      const alone = generateGalaxySplats(g.spec.params, undefined, {
        ...overrides,
        dustBudget: g.spec.params.nDustEmit,
      });
      const rigid = new RigidMap(
        gi === 0 ? st.core0 : st.core1,
        canonicalToDiscBasis(G.e1, G.e2, G.n, (g.spec.params.winding ?? 1) < 0 ? -1 : 1),
        st.scaleFactor * simPerCanonical(G.rd),
      );
      const ref = new Float32Array(alone.splats);
      deformSplatRange(ref, new Uint32Array(ref.buffer), 0, alone.count, rigid);

      let wSum = 0;
      let dPos2 = 0;
      let r2 = 0;
      let dCov = 0;
      let cov = 0;
      const c = gi === 0 ? st.core0 : st.core1;
      for (let i = 0; i < alone.count; i++) {
        const o = i * F;
        const m = (offset + i) * F;
        const w = softplus(alone.splats[o + 12]!);
        wSum += w;
        dPos2 += w * ((merged.splats[m]! - ref[o]!) ** 2 + (merged.splats[m + 1]! - ref[o + 1]!) ** 2 + (merged.splats[m + 2]! - ref[o + 2]!) ** 2);
        r2 += w * ((ref[o]! - c[0]) ** 2 + (ref[o + 1]! - c[1]) ** 2 + (ref[o + 2]! - c[2]) ** 2);
        const Sm = covariance(merged.splats, offset + i);
        const Sr = covariance(ref, i);
        dCov += w * frob(Sm.map((v, k) => v - Sr[k]!));
        cov += w * frob(Sr);
        expect(merged.splats[m + 12]).toBe(alone.splats[o + 12]);
      }
      const posErr = Math.sqrt(dPos2 / wSum) / Math.sqrt(r2 / wSum);
      const covErr = dCov / cov;
      console.log(
        `t0 isolation mTime ${mTime} g${gi}: sep ${(st.unframedSep / G.rd).toFixed(1)} r_d, position error ${(posErr * 100).toFixed(3)}% of r_rms, covariance error ${(covErr * 100).toFixed(3)}%`
      );
      expect(posErr).toBeLessThan(posTol);
      expect(covErr).toBeLessThan(covTol);
      offset += alone.count;
    }
  });

  it('rigid placement keeps axis order and scales sizes by the map scale exactly (hot spheroids)', () => {
    const src = generateProceduralSplats({ ...PRESETS.elliptical, nStellar: 400 });
    const rot = canonicalToDiscBasis([0, 0.6, 0.8], [1, 0, 0], [0, 0.8, -0.6], 1);
    const map = new RigidMap([1, -2, 0.5], rot, 1.7);
    const buf = new Float32Array(src.splats);
    deformSplatRange(buf, new Uint32Array(buf.buffer), 0, src.count, map);
    const smp = newMapSample();
    for (let i = 0; i < src.count; i++) {
      const o = i * F;
      for (let k = 4; k < 7; k++) expect(buf[o + k]! / src.splats[o + k]!).toBeCloseTo(1.7, 4);
      map.map(src.splats[o]!, src.splats[o + 1]!, src.splats[o + 2]!, true, smp);
      for (let a = 0; a < 3; a++) expect(buf[o + a]).toBeCloseTo(smp.x[a]!, 4);
    }
  });
}
