import { legacyCatalogueBytes } from '../../engine/volume/catalogue';
import { VolumeKind } from '../../../../src/makers/galaxy/types';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { findScenario } from '../../../../src/makers/galaxy/presets/index';
import { generateGalaxySplats, generateProceduralSplats, PRESETS } from '../../../../src/makers/galaxy/presets/procedural/index';
import {
  canonicalToDiscBasis,
  clampDeformation,
  deformSplatRange,
  newMapSample,
  quatToMat3,
  RigidMap,
  symEigen3,
  DEFORM_ANISOTROPY_MAX,
  DUST_TAU_GAIN_MAX,
  type DeformationMap,
  type MapSample,
} from '../../../../src/makers/galaxy/scene/deformation';
import { buildGalaxyScene, simPerCanonical } from '../../../../src/makers/galaxy/scene/galaxy-spec';
import {
  evaluateDynamicalMerger,
  GAS_DEPLETION_TIME_MYR,
  MERGER_TIME_UNIT_MYR,
} from '../../../../src/makers/galaxy/sim/merger/sim';
import { tierBudgets } from '../../../../src/makers/galaxy/subsystems/galaxy-field';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, SplatComponent } from '../../../../src/makers/galaxy/types';

const F = RADIATIVE_SPLAT_3D_FLOATS;
const softplus = (x: number): number => (x > 20 ? x : Math.log1p(Math.exp(x)));

/** Covariance of splat i (row-major 3x3). */
function covariance(buf: Float32Array, i: number): Float64Array {
  const o = i * F;
  const R = quatToMat3(buf[o + 8]!, buf[o + 9]!, buf[o + 10]!, buf[o + 11]!, new Float64Array(9));
  const s = [buf[o + 4]!, buf[o + 5]!, buf[o + 6]!];
  const S = new Float64Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = 0; k < 3; k++) acc += R[r * 3 + k]! * s[k]! * s[k]! * R[c * 3 + k]!;
      S[r * 3 + c] = acc;
    }
  }
  return S;
}

const f16 = (h: number): number => {
  const s = h & 0x8000 ? -1 : 1, e = (h >>> 10) & 31, m = h & 1023;
  return e === 0 ? s * 2 ** -14 * m / 1024 : e === 31 ? NaN : s * 2 ** (e - 15) * (1 + m / 1024);
};

const frob = (A: Float64Array): number => Math.sqrt(A.reduce((a, v) => a + v * v, 0));

// These pre-G2 byte/height oracles describe the explicit g2=0 control.
vi.mock('../../../../src/makers/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../src/makers/galaxy/physics/galaxy-model')>(), USE_GAS_FIELD: false,
}));

describe('N galaxies, one system: GalaxySpec progenitors placed by deformation maps', () => {
  it('shares light across three independently seeded rigid placements', () => {
    const p = PRESETS.spiral;
    const placements = [-1, 0, 1].map(x => ({
      centre: [x, 0, 0] as [number, number, number], angleDeg: x * 90, scale: .4,
    }));
    const { galaxies } = buildGalaxyScene({ ...p, placements });
    expect(galaxies).toHaveLength(3);
    expect(new Set(galaxies.map(g => g.spec.params.seed)).size).toBe(3);
    const sum = galaxies.reduce((a, g) => a + g.spec.params.intrinsicLum1e6LsunR, 0);
    expect(sum).toBeCloseTo(p.intrinsicLum1e6LsunR);
    galaxies.forEach(({ map, spec }, i) => {
      const out = newMapSample();
      map!.map(0, 0, 0, false, out);
      expect(Array.from(out.x)).toEqual(placements[i]!.centre);
      expect(spec.params.placements).toBeUndefined();
    });
  });

  it('a single isolated galaxy is one spec with no map (the emitted buffer is used as is)', () => {
    for (const p of [PRESETS.spiral, PRESETS.barred, PRESETS.elliptical]) {
      const scene = buildGalaxyScene(p);
      expect(scene.galaxies).toHaveLength(1);
      expect(scene.galaxies[0]!.map).toBeNull();
      expect(scene.galaxies[0]!.spec.params).toBe(p);
      expect(scene.dynamics).toBeNull();
    }
  });

  // SHA-256 of the emitted bytes after changing the SSP allocation and arm geometry,
  // with no Milky Way overlay, including the packed flags and seed words.
  it.each([
    ['spiral', '03d1970771f681c1e1061a410643d4e926fff79ae0582e36316ee4abb5cd76cf'],
    ['barred', '1329cd258b8b7a360e69c468f2e0d9f6cf67fd8e073aff2a5a220ff802c8c2fc'],
  ] as const)('preserves isolated %s splats byte for byte', (preset, hash) => {
    const { splats: records } = generateProceduralSplats({ ...PRESETS[preset], generator: 'measured', seed: 7319, nFgStars: 2 });
    const splats = legacyCatalogueBytes(records);
    // Reconstruct the original wire image, including the pre-J4 layout conversion.
    const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
    for (let i = 3; i < words.length; i += 16) {
      const meta = words[i]!;
      if ((meta >>> 23) !== ((meta >>> 14) & 1)) throw Error('Unexpected family or frame');
      const level = (meta >>> 17) & 7;
      words[i] = (meta & 0x71ffff) | ((level & 3) << 18) | ((level >>> 2) << 23);
    }
    expect(createHash('sha256').update(splats).digest('hex')).toBe(hash);
  });

  it('repairs a rank-deficient shear despite round-off in the smallest eigenvalue', () => {
    const J = new Float64Array([10, 17, 0, 0, 0, 0, 0, 0, 1]);
    expect(clampDeformation(J, 1)).toBe(true);
    // The stretch cap and anisotropy limit give singular values 3, 1, 1.
    const covariance = new Float64Array(9);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        for (let k = 0; k < 3; k++) {
          covariance[3 * r + c] = covariance[3 * r + c]! + J[3 * r + k]! * J[3 * c + k]!;
        }
      }
    }
    const w = new Float64Array(3);
    symEigen3(covariance, new Float64Array(9), w);
    w.sort();
    expect(w[0]).toBeCloseTo(1, 10);
    expect(w[1]).toBeCloseTo(1, 10);
    expect(w[2]).toBeCloseTo(9, 10);
  });

  it.each([0, 4600])('shares one desktop dust pool in an equal-mass merger with nDustEmit=%i', (nDustEmit) => {
    const qualityTier = 'desktop_96k';
    const { nStellarMacro, nDustMacro } = tierBudgets(qualityTier);
    const { splats, count } = generateProceduralSplats({
      ...PRESETS.antennae_merger,
      qualityTier,
      nStellar: nStellarMacro,
      nDustEmit,
      dust: 0.92,
      mergerMassRatio: 1,
    });
    const words = new Uint32Array(splats.buffer);
    let dust = 0;
    for (let i = 0; i < count; i++) {
      if (((words[i * F + 3]! >>> 20) & 7) === SplatArchetype.FRACTAL_DUST) dust++;
    }
    expect(dust).toBe(nDustMacro);
  });

  it('keeps the tier dust floor for an isolated galaxy that starts with nDustEmit=0', () => {
    const qualityTier = 'desktop_96k';
    const { nStellarMacro, nDustMacro } = tierBudgets(qualityTier);
    const { splats, count } = generateProceduralSplats({
      ...PRESETS.spiral,
      qualityTier,
      nStellar: nStellarMacro,
      nDustEmit: 0,
      dust: 0.92,
    });
    const words = new Uint32Array(splats.buffer);
    let dust = 0;
    for (let i = 0; i < count; i++) {
      if (((words[i * F + 3]! >>> 20) & 7) === SplatArchetype.FRACTAL_DUST) dust++;
    }
    expect(dust).toBe(nDustMacro);
  });

  it('keeps foreground luminosities independent of the primary mass share', () => {
    const foreground = (mergerActive: boolean): number[] => {
      const { splats, count } = generateProceduralSplats({
        ...PRESETS.antennae_merger,
        mergerActive,
        mergerMassRatio: 1,
        nStellar: 600,
        nDustEmit: 0,
        nFgStars: 2,
      });
      const words = new Uint32Array(splats.buffer);
      const light: number[] = [];
      for (let i = 0; i < count; i++) {
        if (((words[i * F + 3]! >>> 8) & 0xf) === SplatComponent.FOREGROUND_STAR) light.push(splats[i * F + 12]!);
      }
      return light;
    };
    const isolated = foreground(false);
    expect(isolated).toHaveLength(2);
    expect(foreground(true)).toEqual(isolated);
  });

  it('integrates excess star formation over elapsed physical time', () => {
    const at = (mTime: number) => evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime });
    let previous = at(0);
    let consumed = 0;
    // Trapezoidal quadrature over interpolated snapshots is independent of the collision
    // cadence. Use physical time because the timeline changes speed at the chosen stage.
    for (let i = 1; i <= 120; i++) {
      const current = at(i / 5);
      const dt = (current.timeSincePericentre - previous.timeSincePericentre) * MERGER_TIME_UNIT_MYR;
      consumed += (0.5 * (previous.sfrEnhancement + current.sfrEnhancement) - 1) * dt;
      previous = current;
    }
    const reference = Math.exp(-consumed / GAS_DEPLETION_TIME_MYR);
    expect(reference).toBeLessThan(0.9);
    expect(Math.abs(previous.gasFraction - reference)).toBeLessThan(0.02);
  });

  it('a merger preset is two ordinary specs that split light and budget by mass', () => {
    const p = findScenario('antennae_merger').params;
    const scene = buildGalaxyScene(p);
    expect(scene.galaxies).toHaveLength(2);
    const [a, b] = scene.galaxies.map((g) => g.spec.params);
    expect(a!.mergerActive).toBe(false);
    expect(b!.mergerActive).toBe(false);
    expect(a!.seed).not.toBe(b!.seed);
    expect(a!.intrinsicLum1e6LsunR + b!.intrinsicLum1e6LsunR).toBeCloseTo(p.intrinsicLum1e6LsunR, 6);
    expect(Math.abs(a!.nStellar + b!.nStellar - p.nStellar)).toBeLessThanOrEqual(1);

    // Flux: the map moves light and never changes it, so the scene carries exactly its specs' light
    // (each emitted at the scene's budget mode and starburst gain).
    const lum = (g: { splats: Float32Array; count: number }): number => {
      let s = 0;
      for (let i = 0; i < g.count; i++) s += softplus(g.splats[i * F + 12]!);
      return s;
    };
    const merged = generateProceduralSplats(p);
    const overrides = { exactBudgetMode: Math.round(p.nStellar) <= 1800, starburstGain: scene.starburstGain };
    const parts = scene.galaxies.map(({ spec }) =>
      generateGalaxySplats(spec.params, undefined, { ...overrides, dustBudget: spec.params.nDustEmit }),
    );
    expect(merged.count).toBe(parts[0]!.count + parts[1]!.count);
    expect(Math.abs(lum(merged) - lum(parts[0]!) - lum(parts[1]!)) / lum(merged)).toBeLessThan(1e-6);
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
          // f32 storage over ~600 KDK steps; 1e-3 r_d is far below a splat.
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
    // Principal stretch of A on the canonical plane: top eigenvector of A2 A2^T, A2 = A's x and y columns.
    const A2 = new Float64Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) A2[r * 3 + c] = A[r * 3]! * A[c * 3]! + A[r * 3 + 1]! * A[c * 3 + 1]!;
    const stretchDir = (() => {
      const V = new Float64Array(9), w = new Float64Array(3);
      symEigen3(A2, V, w);
      const k = [0, 1, 2].sort((a, b) => w[b]! - w[a]!)[0]!;
      return [V[k]!, V[3 + k]!, V[6 + k]!];
    })();
    // Polar rotation of A by Higham's iteration R <- (R + R^-T) / 2, independent of the code under test.
    let Rp = new Float64Array(A);
    for (let it = 0; it < 60; it++) {
      const m = Rp;
      const c00 = m[4]! * m[8]! - m[5]! * m[7]!, c01 = m[5]! * m[6]! - m[3]! * m[8]!, c02 = m[3]! * m[7]! - m[4]! * m[6]!;
      const c10 = m[2]! * m[7]! - m[1]! * m[8]!, c11 = m[0]! * m[8]! - m[2]! * m[6]!, c12 = m[1]! * m[6]! - m[0]! * m[7]!;
      const c20 = m[1]! * m[5]! - m[2]! * m[4]!, c21 = m[2]! * m[3]! - m[0]! * m[5]!, c22 = m[0]! * m[4]! - m[1]! * m[3]!;
      const det = m[0]! * c00 + m[1]! * c01 + m[2]! * c02;
      // R^-T = cofactor / det.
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
        // Dust shares the flow: in a sheared region its emitted (isolated-disc) elongation is
        // replaced by the flow's, so its long axis lies along A's principal in-plane stretch, and
        // its mass (tau times the projected cross-section) is conserved.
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
      // expected = A S0 A^T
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
        // Needle bound active: same major axis (length and direction), middle axis thickened to the limit.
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

  // Widest pericentre. At the first timeline instant the companion is ~33 r_d away and no step has
  // been taken (the scene must be its isolated specs to round-off); one time unit later (~86 Myr) the
  // tide has had time to act but is still weak at ~31 r_d.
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
      // The same spec, isolated, then the rigid part of its map (core, disc basis, scale) only.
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

      // Light-weighted position error over the light-weighted RMS radius, and covariance error.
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
        expect(merged.splats[m + 12]).toBe(alone.splats[o + 12]); // flux untouched, bit for bit
      }
      const posErr = Math.sqrt(dPos2 / wSum) / Math.sqrt(r2 / wSum);
      const covErr = dCov / cov;
      console.log(`t0 isolation mTime ${mTime} g${gi}: sep ${(st.unframedSep / G.rd).toFixed(1)} r_d, position error ${(posErr * 100).toFixed(3)}% of r_rms, covariance error ${(covErr * 100).toFixed(3)}%`);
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
});
