import { galaxyLightPlan } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { cameraRotationMatrix, defaultCamera, enterFlyFromOrbit } from '../../../../../../src/engine/render/camera/flight/state';
import { stepFlyCamera, zoomOrbitAtScreenPoint } from '../../../../../../src/engine/render/camera/flight/steering';
import { compileLensAndSkyUniforms } from '../../../../../../src/engine/render/light/lens/lensing';
import { defaultParams, makeGalaxyPopulation, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { ciottiSersicBn, evalMgeSurfaceBrightness, solveSersicMge15 } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/diffuse/profile';
import { barTipRadius, buildGalaxyStructureContext, spiralArmAngleAtR } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { barTipAngle } from '../../../../../../src/makers/cosmos/galaxy/subsystems/disc/features';
import { ALL_SCENARIOS, findScenario, ORIGIN_SCENARIOS } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { REAL_GALAXIES } from '../../../../../../src/makers/cosmos/galaxy/catalogue/real-galaxies';
import { generateSurpriseGalaxy } from '../../../../../../src/makers/cosmos/galaxy/surprise';
import { evaluateDynamicalMerger } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { type EvaluatedMergerState } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/records';
import type { ObsState } from '../../../../../../src/makers/cosmos/galaxy/obs';
import { makeTestObs } from './observation';

export function checkOrbits() {
  describe('Stage S0 v4 Horizon-Stabilized Fly Camera, 15-Shell MGE, C1 Bar Join, 63 Scenarios & Calibrated Lensing', () => {
    it('fixes Fly mouse-look yaw sign (+dx turns right), eliminates SO(3) circular-mouse roll drift, and bounds close approach', () => {
      const cam = defaultCamera(800, 800);
      cam.inclDeg = 55.0;
      cam.azDeg = 25.0;
      enterFlyFromOrbit(cam);

      const r0 = cameraRotationMatrix(cam);
      const right0: [number, number, number] = [r0[0] ?? 1, r0[1] ?? 0, r0[2] ?? 0];
      stepFlyCamera(
        cam,
        {
          forward: 0,
          right: 0,
          up: 0,
          roll: 0,
          yawDeltaRad: 0.12,
          pitchDeltaRad: 0.0,
        },
        0.016,
      );
      const r1 = cameraRotationMatrix(cam);
      const fwd1: [number, number, number] = [-(r1[6] ?? 0), -(r1[7] ?? 0), -(r1[8] ?? 1)];
      const dotRight = fwd1[0] * right0[0] + fwd1[1] * right0[1] + fwd1[2] * right0[2];
      expect(dotRight).toBeGreaterThan(0.05);

      const camCircle = defaultCamera(800, 800);
      camCircle.inclDeg = 60.0;
      camCircle.azDeg = 10.0;
      camCircle.paDeg = 0.0;
      enterFlyFromOrbit(camCircle);
      for (let i = 0; i < 64; i++) {
        const th = (2 * Math.PI * i) / 64;
        stepFlyCamera(
          camCircle,
          {
            forward: 0,
            right: 0,
            up: 0,
            roll: 0,
            yawDeltaRad: 0.03 * Math.cos(th),
            pitchDeltaRad: 0.03 * Math.sin(th),
          },
          0.016,
        );
      }
      const rEnd = cameraRotationMatrix(camCircle);
      expect(Math.abs(rEnd[2] ?? 0)).toBeLessThan(1e-4);

      const camZoom = defaultCamera(800, 800);
      zoomOrbitAtScreenPoint(camZoom, 5000.0, 400, 400);
      expect(camZoom.orbitDistance).toBe(camZoom.nearClip);
    });

    it('fits analytic Sersic n in [1, 8] to < 1.6% max relative error via 15-shell MGE across 0.005..6 Re', () => {
      for (const n of [1.0, 2.0, 4.0, 6.0, 8.0]) {
        const mge = solveSersicMge15(n, 1.0);
        expect(mge.length).toBe(15);
        const bn = ciottiSersicBn(n);
        let maxRelErr = 0;
        for (let k = 0; k <= 48; k++) {
          const u = Math.exp(Math.log(0.005) + (k / 48) * (Math.log(6.0) - Math.log(0.005)));
          const exact = Math.exp(-bn * (Math.pow(u, 1 / n) - 1));
          const fit = evalMgeSurfaceBrightness(mge, u, 1.0);
          const relErr = Math.abs(fit - exact) / Math.max(exact, 1e-12);
          if (relErr > maxRelErr) maxRelErr = relErr;
        }
        expect(maxRelErr).toBeLessThan(0.016);
      }
    });

    it('joins hooked bar tip and logarithmic spiral arm with exact C1 phase continuity for both chiralities', () => {
      for (const winding of [1, -1] as const) {
        const p = defaultParams({
          bar: 0.78,
          barLen: 0.92,
          barAngleDeg: 24.0,
          arms: 2,
          pitchDeg: 18.0,
          winding,
          scaffoldOnly: true,
        });
        const ctx = buildGalaxyStructureContext(p);
        const rTip = barTipRadius(ctx);
        for (let k = 0; k < 2; k++) {
          const thBarTip = barTipAngle(ctx, k);
          const thArmStart = spiralArmAngleAtR(ctx, k, rTip);
          expect(Math.abs(thArmStart - thBarTip)).toBeLessThan(1e-8);
        }
      }
    });

    it('resolves prefixes of renamed Layered scenarios to their original IDs', () => {
      expect(findScenario('Layered: spiral beside').id).toBe('layered_star_beside');
      expect(findScenario('Layered: edge-on, star').id).toBe('layered_edge_star');
    });

    it('never inherits or adds an overlay in 200 Surprise draws', () => {
      let state = 1354;
      const rng = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 200; i++) {
        expect(valueOf(generateSurpriseGalaxy(rng)).obsPatch.artefactMode).toBe('none');
      }
    });

    it('replays the mass-conditioned seeded sequence across Surprise calls', () => {
      let rngState = 1354;
      const rng = (): number => {
        rngState = (rngState * 1664525 + 1013904223) >>> 0;
        return rngState / 4294967296;
      };
      const samples = Array.from({ length: 4 }, () => {
        const { baseScenario, params, camera, obsPatch } = valueOf(generateSurpriseGalaxy(rng));
        return { scenario: baseScenario.id, seed: params.seed, camera, artefact: obsPatch.artefactMode, rngState };
      });

      expect(samples).toEqual([
        {
          scenario: 'cartwheel_ring',
          seed: 9147,
          camera: { inclDeg: 38.795206221535125, azDeg: -86, paDeg: 84, zoom: 0.96 },
          artefact: 'none',
          rngState: 118141886,
        },
        {
          scenario: 'lens_giant_arc',
          seed: 16225,
          camera: { inclDeg: 88.15924436914521, azDeg: 26, paDeg: -41, zoom: 1.08 },
          artefact: 'none',
          rngState: 3462735949,
        },
        {
          scenario: 'gz2_many_arms',
          seed: 61883,
          camera: { inclDeg: 17.829463721549036, azDeg: 7, paDeg: -24, zoom: 1.12 },
          artefact: 'none',
          rngState: 2722748455,
        },
        {
          scenario: 'spiral',
          seed: 73935,
          camera: { inclDeg: 88.23183697772023, azDeg: 48, paDeg: -85, zoom: 1.15 },
          artefact: 'none',
          rngState: 689810449,
        },
      ]);
    });

    it.each([[false, 0], [true, 1]])('packs the sky gate with far galaxies shown=%s', (enableDeepField, gate) => {
      expect(compileLensAndSkyUniforms(PRESETS.elliptical, defaultCamera(512, 512), { ...makeTestObs(), enableDeepField }).skyCfg[0]).toBe(gate);
    });

    it.each([
      [false, undefined, 0],
      [true, true, 1],
      [false, true, 1],
      [true, false, 0],
    ])('packs Milky Way stars independently of the deep field (enabled=%s, stars=%s)',
      (enableDeepField, enableForegroundStars, gate) => {
        const obs = { ...makeTestObs(), enableDeepField, enableForegroundStars };
        const { extraUniformF32 } = compileLensAndSkyUniforms(PRESETS.elliptical, defaultCamera(512, 512), obs);
        expect(extraUniformF32.length).toBe(36);
        expect(extraUniformF32[32]).toBe(gate);
      });

    it('registers all 45 Rosse + 8 TNG50 + 10 GZ2 scenarios and the Milky Way (64 total), zero-floor deep field, calibrated lensing & KDK merger', () => {
      expect(ORIGIN_SCENARIOS.length).toBe(45);
      expect(ALL_SCENARIOS.filter((s) => s.family === 'tng50_benchmarks').length).toBe(8);
      expect(ALL_SCENARIOS.filter((s) => s.family === 'gz2_archetypes').length).toBe(10);
      expect(ALL_SCENARIOS.filter((s) => s.id === 'milky_way').length).toBe(1);
      expect(ALL_SCENARIOS.length).toBe(64 + REAL_GALAXIES.length);

      const cam = defaultCamera(512, 512);
      const obsZero: ObsState = {
        ...makeTestObs(),
        enableDeepField: false,
        enableLensing: true,
        lensMode: 'cluster',
        sourceRedshiftZ: 2.2,
      };
      const uZero = compileLensAndSkyUniforms(PRESETS.elliptical, cam, obsZero, true);
      expect(uZero.skyCfg[0]).toBe(0.0);
      expect(uZero.extraUniformF32[29]).toBeGreaterThan(0.01);
      expect(uZero.extraUniformF32[29]).toBeLessThan(0.5);
      expect(uZero.extraUniformF32[19]).toBe(2.0);

      const mergerSc = findScenario('Merger: long tails');
      const snapEarly = evaluateDynamicalMerger({ ...mergerSc.params, mTime: 3.0 });
      const snapLate = evaluateDynamicalMerger({ ...mergerSc.params, mTime: 18.0 });
      const latticeNodes = (st: EvaluatedMergerState): number =>
        st.flows.reduce((n, f) => n + (f ? f.nR * f.nPhi : 0), 0);
      expect(latticeNodes(snapEarly)).toBeGreaterThan(200);
      expect(latticeNodes(snapLate)).toBe(latticeNodes(snapEarly));
      expect(snapEarly.core0[0]).not.toBeCloseTo(snapLate.core0[0], 2);

      let rngState = 1337;
      const rng = (): number => {
        rngState = (rngState * 1664525 + 1013904223) >>> 0;
        return rngState / 4294967296;
      };
      const surprise = valueOf(generateSurpriseGalaxy(rng));
      const gSurprise = makeGalaxyPopulation({ ...surprise.params, nStellar: 96, nDustEmit: 24 });
      expect(galaxyLightPlan(gSurprise.structureCtx).totalStellarLum1e6LsunR).toBeGreaterThan(0);

      for (const sc of ORIGIN_SCENARIOS) {
        const g = makeGalaxyPopulation({
          ...sc.params,
          nStellar: Math.min(sc.params.nStellar, 96),
          nDustEmit: sc.params.nDustEmit > 0 ? 24 : 0,
        });
        if ((sc.params.subjectMode ?? 'galaxy') === 'galaxy') {
          const contexts = g.galaxies?.map(galaxy => galaxy.ctx) ?? [g.structureCtx];
          for (const ctx of contexts) expect(Number.isFinite(galaxyLightPlan(ctx).totalStellarLum1e6LsunR)).toBe(true);
        }
        expect(g.foreground?.every(Number.isFinite) ?? true).toBe(true);
      }
    });
  });
}
