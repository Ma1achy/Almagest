import { VolumeKind } from '../../../../../../src/makers/cosmos/galaxy/types';
import { describe, expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { generateGalaxySplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { buildGalaxyScene } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { findScenario, withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { evaluateDynamicalMerger, isDynamicalMergerEnabled, MERGER_SFR_ENHANCEMENT_CAP } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { SHEET_OUTER } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/tracers';
import { MERGER_TIME_UNIT_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/dynamics/collisions';
import { type EvaluatedMergerState } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/records';
import { SplatArchetype, SplatComponent, SplatFlags } from '../../../../../../src/makers/cosmos/galaxy/types';

export function checkDynamics() {
  describe('Iteration 16 merger dynamics: two-galaxy integration feeding per-progenitor flow maps', () => {
    const latticeNodes = (st: EvaluatedMergerState): { gal: 0 | 1; dCore: number; stretch: number }[] => {
      const out: { gal: 0 | 1; dCore: number; stretch: number }[] = [];
      for (const f of st.flows) {
        if (!f) continue;
        const G = st.gals[f.gal];
        for (let ir = 0; ir < f.nR - SHEET_OUTER; ir++) {
          for (let ip = 0; ip < f.nPhi; ip++) {
            const node = ir * f.nPhi + ip;
            const th = (2 * Math.PI * ip) / f.nPhi + f.refPhase[ir]!;
            let r2 = 0;
            for (let a = 0; a < 3; a++) {
              const ref = f.refR[ir]! * (Math.cos(th) * G.e1[a]! + Math.sin(th) * G.e2[a]!) + f.refZ[ir]! * G.n[a]!;
              const rel = ref + f.disp[node * 3 + a]!;
              r2 += rel * rel;
            }
            out.push({ gal: f.gal, dCore: Math.sqrt(r2), stretch: f.stretch[node]! });
          }
        }
      }
      return out;
    };
    const softplus = (x: number): number => (x > 20 ? x : Math.log1p(Math.exp(x)));
    const decodeF16Low = (packedF32: number): number => {
      const fbuf = new Float32Array([packedF32]);
      const h = new Uint32Array(fbuf.buffer)[0]! & 0xffff;
      const s = (h & 0x8000) ? -1 : 1;
      const e = (h >>> 10) & 0x1f;
      const m = h & 0x3ff;
      if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
      if (e === 31) return m === 0 ? s * Infinity : NaN;
      return s * Math.pow(2, e - 15) * (1 + m / 1024);
    };

    it('Test 1: prograde vs retrograde Toomre & Toomre (1972) spin-orbit resonance & deterministic spin-inclination invariant', () => {
      const baseOrb = {
        ...PRESETS.antennae_merger,
        mergerActive: true,
        mergerMassRatio: 1.0,
        mPeri: 1.05,
        mStage: 1.95,
        mTilt: 16,
        mEcc: 0.98,
        mFriction: 0.28,
        mTime: 10.0,
      };
      const prog = evaluateDynamicalMerger({ ...baseOrb, mSpin1: 15, mSpin2: 15 });
      const retro = evaluateDynamicalMerger({ ...baseOrb, mSpin1: 165, mSpin2: 165 });

      const tailMetrics = (st: ReturnType<typeof evaluateDynamicalMerger>): { tailFrac: number; r98: number } => {
        const dists: number[] = [];
        let stripped = 0;
        const nodes = latticeNodes(st);
        for (const nd of nodes) {
          dists.push(nd.dCore);
          if (nd.stretch > 1.75 && nd.dCore > 2.55) stripped++;
        }
        dists.sort((a, b) => a - b);
        return {
          tailFrac: stripped / Math.max(nodes.length, 1),
          r98: dists[Math.floor(dists.length * 0.98)] ?? 0,
        };
      };

      const mProg = tailMetrics(prog);
      const mRetro = tailMetrics(retro);
      expect(mProg.tailFrac).toBeGreaterThanOrEqual(3.0 * Math.max(mRetro.tailFrac, 1e-4));
      expect(mProg.r98).toBeGreaterThanOrEqual(1.40 * mRetro.r98);
      expect(mProg.r98 - 2.35).toBeGreaterThanOrEqual(2.2 * Math.max(mRetro.r98 - 2.35, 0.05));

      for (const seed of [101, 202, 303]) {
        const sCheck = evaluateDynamicalMerger({ ...baseOrb, seed, mSpin1: 37.5, mSpin2: 142.0 });
        const dot0 =
          sCheck.gals[0].n[0] * sCheck.orbitNormal[0] +
          sCheck.gals[0].n[1] * sCheck.orbitNormal[1] +
          sCheck.gals[0].n[2] * sCheck.orbitNormal[2];
        const dot1 =
          sCheck.gals[1].n[0] * sCheck.orbitNormal[0] +
          sCheck.gals[1].n[1] * sCheck.orbitNormal[1] +
          sCheck.gals[1].n[2] * sCheck.orbitNormal[2];
        expect(Math.abs(dot0 - Math.cos((37.5 * Math.PI) / 180))).toBeLessThan(1e-5);
        expect(Math.abs(dot1 - Math.cos((142.0 * Math.PI) / 180))).toBeLessThan(1e-5);
      }
    });

    it('Test 2: unequal mass-ratio Jacobi stripping asymmetry, <1e-5 barycentre conservation & Chandrasekhar apocentre decay', () => {
      const unequal = evaluateDynamicalMerger({
        ...PRESETS.antennae_merger,
        mergerActive: true,
        mergerMassRatio: 0.25,
        mPeri: 1.02,
        mStage: 2.6,
        mSpin1: 20,
        mSpin2: 20,
        mEcc: 0.92,
        mFriction: 0.36,
        mTime: 10.0,
      });

      let strip0 = 0;
      let tot0 = 0;
      let strip1 = 0;
      let tot1 = 0;
      for (const nd of latticeNodes(unequal)) {
        if (nd.gal === 0) {
          tot0++;
          if (nd.stretch > 1.55) strip0++;
        } else {
          tot1++;
          if (nd.stretch > 1.55) strip1++;
        }
      }
      const f0 = strip0 / Math.max(tot0, 1);
      const f1 = strip1 / Math.max(tot1, 1);
      expect(f1 / Math.max(f0, 1e-4)).toBeGreaterThan(2.0);

      for (const mt of [0, 4, 8, 12, 18, 24]) {
        const st = evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime: mt });
        const bDrift = Math.hypot(
          st.unframedBarycentre[0],
          st.unframedBarycentre[1],
          st.unframedBarycentre[2],
        );
        expect(bDrift).toBeLessThan(1e-5);
      }

      const ant = evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime: 24.0 });
      expect(ant.apoRadii.length).toBeGreaterThanOrEqual(2);
      expect(ant.apoRadii[1]!).toBeLessThan(0.55 * ant.apoRadii[0]!);
      expect(ant.unframedSep).toBeLessThan(0.20);

      const minorSc = findScenario('Merger: minor, a stream');
      const minorSt = evaluateDynamicalMerger({ ...minorSc.params, mTime: 10.0 });
      expect(minorSt.apoRadii.length).toBeGreaterThanOrEqual(1);
      expect(minorSt.unframedSep).toBeLessThan(3.5);
    });

    it('Test 3: causal shock starburst bounded at x3.5 galaxy-wide, zero dry-merger gas & aged ivory stellar tails', () => {
      const measureYoungAndTail = (mTime: number) => {
        const gen = generateProceduralSplats({
          ...PRESETS.antennae_merger,
          nStellar: 2800,
          nDustEmit: 600,
          mTime,
        });
        const u32 = new Uint32Array(gen.splats.buffer, gen.splats.byteOffset, gen.splats.length);
        let youngBurstLum = 0;
        let totalStellarLum = 0;
        let tailTotalLum = 0;
        let tailLogAgeLum = 0;
        let tailMinLogAge = Infinity;
        let discTotalLum = 0;
        let discLogAgeLum = 0;
        for (let i = 0; i < gen.count; i++) {
          const o = i * 16;
          const popU = u32[o + 3] ?? 0;
          const comp = (popU >>> 8) & 0xf;
          const flags = (popU >>> 14) & 0x3ffff;
          if ((flags & SplatFlags.IS_DUST_EMISSION) !== 0) continue;
          const arch = (flags >>> 6) & 7;
          const lum = softplus(gen.splats[o + 12] ?? -20);
          const logAge = decodeF16Low(gen.splats[o + 13] ?? 0);
          totalStellarLum += lum;
          if ((arch === SplatArchetype.HII_NEBULA || arch === VolumeKind.CLUSTER) && logAge < 7.48) {
            youngBurstLum += lum;
          }
          if (arch === VolumeKind.STELLAR && comp === SplatComponent.TIDAL) {
            tailTotalLum += lum;
            tailLogAgeLum += lum * logAge;
            tailMinLogAge = Math.min(tailMinLogAge, logAge);
          }
          if (arch === VolumeKind.STELLAR && comp === SplatComponent.DISC) {
            discTotalLum += lum;
            discLogAgeLum += lum * logAge;
          }
        }
        return {
          youngBurstLum,
          totalStellarLum,
          tailTotalLum,
          tailMinLogAge,
          tailMeanLogAge: tailLogAgeLum / Math.max(tailTotalLum, 1e-12),
          discMeanLogAge: discLogAgeLum / Math.max(discTotalLum, 1e-12),
        };
      };

      const preInfall = measureYoungAndTail(1.0);
      const activeCollision = measureYoungAndTail(10.0);

      const stInfall = evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime: 1.0 });
      const stActive = evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime: 10.0 });
      expect(stInfall.sfrEnhancement).toBeCloseTo(1.0, 6);
      expect(stActive.sfrEnhancement).toBeGreaterThan(1.5);
      for (const mt of [0, 3, 6, 9, 12, 15, 18, 21, 24]) {
        expect(evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime: mt }).sfrEnhancement)
          .toBeLessThanOrEqual(MERGER_SFR_ENHANCEMENT_CAP);
      }
      let lastGas = 1.0;
      for (const mt of [0, 3, 6, 9, 12, 15, 18, 21, 24]) {
        const st = evaluateDynamicalMerger({ ...PRESETS.antennae_merger, mTime: mt });
        expect(st.gasFraction).toBeGreaterThan(0);
        expect(st.gasFraction).toBeLessThanOrEqual(lastGas + 1e-6);
        expect(st.starburstGain).toBeCloseTo(st.sfrEnhancement * st.gasFraction, 6);
        lastGas = st.gasFraction;
      }
      expect(stInfall.gasFraction).toBeCloseTo(1.0, 6);
      const burstRatio = activeCollision.youngBurstLum / Math.max(preInfall.youngBurstLum, 1e-6);
      expect(burstRatio).toBeGreaterThan(1.3);
      expect(burstRatio).toBeLessThanOrEqual(stActive.sfrEnhancement + 1e-6);

      const tailAgeYr = Math.max(stActive.timeSincePericentre, 0) * MERGER_TIME_UNIT_MYR * 1e6;
      expect(tailAgeYr).toBeGreaterThan(5e7);
      expect(activeCollision.tailTotalLum).toBeGreaterThan(0);
      expect(activeCollision.tailMinLogAge).toBeGreaterThanOrEqual(Math.log10(tailAgeYr) - 0.01);
      expect(activeCollision.tailMeanLogAge).toBeGreaterThan(activeCollision.discMeanLogAge + 0.05);

      const drySc = findScenario('Merger: dry (two ellipticals)');
      const dryState = evaluateDynamicalMerger(drySc.params);
      expect(dryState.flows.every((f) => f === null)).toBe(true);
      const dryGen = generateProceduralSplats({ ...drySc.params, nStellar: 1600, nDustEmit: 0 });
      const dryU32 = new Uint32Array(dryGen.splats.buffer, dryGen.splats.byteOffset, dryGen.splats.length);
      let dryHiiOrDust = 0;
      for (let i = 0; i < dryGen.count; i++) {
        const flags = ((dryU32[i * 16 + 3] ?? 0) >>> 14) & 0x3ffff;
        const arch = (flags >>> 6) & 7;
        if (arch === SplatArchetype.HII_NEBULA || arch === SplatArchetype.FRACTAL_DUST) dryHiiOrDust++;
      }
      expect(dryHiiOrDust).toBe(0);
    });

    const keepsFlux = (generator: 'accepted' | 'measured') => () => {
      expect(PRESETS.antennae_merger.mergerActive).toBe(true);
      expect(isDynamicalMergerEnabled(PRESETS.spiral)).toBe(false);

      const sumIntrinsicStellarLum = (splats: Float32Array, count: number): number => {
        const u32 = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
        let sum = 0;
        for (let i = 0; i < count; i++) {
          const flags = ((u32[i * 16 + 3] ?? 0) >>> 14) & 0x3ffff;
          if ((flags & SplatFlags.IS_DUST_EMISSION) !== 0) continue;
          sum += softplus(splats[i * 16 + 12] ?? -20);
        }
        return sum;
      };

      const existingLum = (p: typeof PRESETS.antennae_merger, gain: number): number => {
        let sum = 0;
        for (const g of buildGalaxyScene(p).galaxies) {
          const gen = generateGalaxySplats(g.spec.params, undefined, { exactBudgetMode: false, starburstGain: gain, dustBudget: g.spec.params.nDustEmit });
          sum += sumIntrinsicStellarLum(gen.splats, gen.count) + gen.resolvedStarLum1e6LsunR + gen.mappedLineLum1e6LsunR + gen.mappedStarLum1e6LsunR;
        }
        return sum;
      };
      for (const scName of ['Merger: long tails', 'Merger: parallel tails', 'Merger: coalescing']) {
        const sc = { params: withGenerator(findScenario(scName).params, generator) };
        const lumBase = existingLum({ ...sc.params, nStellar: 2400, nDustEmit: 480 }, 1);
        const lumNoKnots = existingLum({ ...sc.params, nStellar: 2400, nDustEmit: 480, knots: 0 }, 1);
        expect(Math.abs(lumNoKnots - lumBase) / lumBase).toBeLessThan(0.015);

        const base = generateProceduralSplats({ ...sc.params, nStellar: 2400, nDustEmit: 480 });
        const noDust = generateProceduralSplats({ ...sc.params, nStellar: 2400, nDustEmit: 0, dust: 0 });
        const lumSceneBase = sumIntrinsicStellarLum(base.splats, base.count) + base.resolvedStarLum1e6LsunR + base.mappedLineLum1e6LsunR + base.mappedStarLum1e6LsunR;
        const lumSceneNoDust = sumIntrinsicStellarLum(noDust.splats, noDust.count) + noDust.resolvedStarLum1e6LsunR + noDust.mappedLineLum1e6LsunR + noDust.mappedStarLum1e6LsunR;
        expect(Math.abs(lumSceneNoDust - lumSceneBase) / lumSceneBase).toBeLessThan(0.015);

        const p = { ...sc.params, nStellar: 2400, nDustEmit: 480 };
        const add2 = existingLum(p, 2) - lumBase;
        const add3 = existingLum(p, 3) - lumBase;
        expect(add2).toBeGreaterThan(0);
        expect(Math.abs(add3 / add2 - 2) ).toBeLessThan(1e-3);
        const scene = buildGalaxyScene(p);
        const composed = generateProceduralSplats(p);
        const lumComposed = sumIntrinsicStellarLum(composed.splats, composed.count) + composed.resolvedStarLum1e6LsunR + composed.mappedLineLum1e6LsunR + composed.mappedStarLum1e6LsunR;
        expect(Math.abs(lumComposed - existingLum(p, scene.starburstGain)) / lumComposed).toBeLessThan(1e-5);
      }
    };
    it('Test 4: preserves PRESETS.antennae_merger.mergerActive === true & <= 1.5% module-toggle flux conservation across mergers', keepsFlux('measured'));
    it('Test 4: preserves PRESETS.antennae_merger.mergerActive === true & <= 1.5% module-toggle flux conservation across mergers (accepted look)', keepsFlux('accepted'));
  });
}
