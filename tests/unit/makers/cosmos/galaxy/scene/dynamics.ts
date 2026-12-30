import { impliedPhotons, HA_PER_PHOTON } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/light/ionisation';
import { tidalLight } from './tidal-light';
import { galaxyLight } from './light';
import { describe, expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { generateGalaxySplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { buildGalaxyScene } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { findScenario, withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { evaluateDynamicalMerger, isDynamicalMergerEnabled, MERGER_SFR_ENHANCEMENT_CAP } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { SHEET_OUTER } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/tracers';
import { MERGER_TIME_UNIT_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/dynamics/collisions';
import { type EvaluatedMergerState } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/records';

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
        const params = { ...PRESETS.antennae_merger, nStellar: 2800, nDustEmit: 600, mTime };
        const { structureCtx } = generateProceduralSplats(params);
        const clusterLight = (structureCtx.clusters ?? []).filter(cluster => cluster.logAgeYr < 7.48)
          .reduce((sum, cluster) => sum + cluster.lum1e6LsunR, 0);
        const nebularLight = structureCtx.anchors.filter(region => region.kind === 2 && region.logAge < 7.48)
          .reduce((sum, region) => sum + region.lum1e6Lsun, 0);
        return { youngBurstLum: clusterLight + nebularLight, ...tidalLight(buildGalaxyScene(params)) };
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
      expect(activeCollision.tidal).toBeGreaterThan(0);
      expect(activeCollision.youngest).toBeGreaterThanOrEqual(Math.log10(tailAgeYr) - 0.01);
      expect(activeCollision.releaseAgeError).toBeLessThan(1e-12);

      const drySc = findScenario('Merger: dry (two ellipticals)');
      const dryState = evaluateDynamicalMerger(drySc.params);
      expect(dryState.flows.every((f) => f === null)).toBe(true);
      const dryGen = generateProceduralSplats({ ...drySc.params, nStellar: 1600, nDustEmit: 0 });
      expect(dryGen.dustColumnBudget).toBe(0);
      expect(dryGen.structureCtx.anchors.filter(region => region.kind === 2)).toHaveLength(0);
    });

    const keepsFlux = (generator: 'accepted' | 'measured') => () => {
      expect(PRESETS.antennae_merger.mergerActive).toBe(true);
      expect(isDynamicalMergerEnabled(PRESETS.spiral)).toBe(false);

      const progenitorLight = (scene: ReturnType<typeof buildGalaxyScene>, gain: number) =>
        scene.galaxies.map(({ spec: { params } }) => {
          const made = generateGalaxySplats(params, undefined, {
            exactBudgetMode: false, starburstGain: gain, dustBudget: params.nDustEmit,
          });
          const gas = made.structureCtx.gas!;
          const light = galaxyLight(made);
          expect(gas.ionised.ha).toBeGreaterThanOrEqual(0);
          expect(gas.ionised.ha).toBeLessThanOrEqual(impliedPhotons(gas, 1) * HA_PER_PHOTON);
          expect(Math.abs((light.all - light.lines) / params.intrinsicLum1e6LsunR - 1)).toBeLessThan(2e-5);
          return light;
        });
      const total = (lights: ReturnType<typeof progenitorLight>) => lights.reduce((sum, light) => sum + light.all, 0);
      for (const scName of ['Merger: long tails', 'Merger: parallel tails', 'Merger: coalescing']) {
        const params = withGenerator(findScenario(scName).params, generator);
        const p = { ...params, nStellar: 2400, nDustEmit: 480 };
        const scene = buildGalaxyScene(p);
        const quiet = progenitorLight(scene, 1);
        const lumBase = total(quiet);
        expect(quiet.some(light => light.lines > 0)).toBe(true);
        const lumNoKnots = total(progenitorLight(buildGalaxyScene({ ...p, knots: 0 }), 1));
        expect(Math.abs(lumNoKnots - lumBase) / lumBase).toBeLessThan(0.015);

        const base = generateProceduralSplats(p);
        const noDust = generateProceduralSplats({ ...p, nDustEmit: 0, dust: 0 });
        const lumSceneBase = galaxyLight(base).all;
        const lumSceneNoDust = galaxyLight(noDust).all;
        expect(Math.abs(lumSceneNoDust - lumSceneBase) / lumSceneBase).toBeLessThan(0.015);

        for (const gain of [2, 3]) {
          for (const [i, burst] of progenitorLight(scene, gain).entries()) {
            expect(burst.clusters).toBeGreaterThan(quiet[i]!.clusters);
            expect(burst.diffuse).toBeLessThan(quiet[i]!.diffuse);
          }
        }
        const lumComposed = galaxyLight(base).all;
        expect(Math.abs(lumComposed - total(progenitorLight(scene, scene.starburstGain))) / lumComposed).toBeLessThan(1e-5);
      }
    };
    it('Test 4: preserves PRESETS.antennae_merger.mergerActive === true & <= 1.5% module-toggle flux conservation across mergers', keepsFlux('measured'));
    it('Test 4: preserves PRESETS.antennae_merger.mergerActive === true & <= 1.5% module-toggle flux conservation across mergers (accepted look)', keepsFlux('accepted'));
  });
}
