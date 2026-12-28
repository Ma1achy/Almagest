import { stellarView } from '../../../../../../src/engine/render/camera/flight/stellar';
import { describe, expect, it } from 'vitest';
import {
  cameraRotationMatrix,
  computeAdaptiveNearClipHr,
  resolveCameraGeometry,
  computeDistanceScaledSpeedMult,
  defaultCamera,
  enterFlyFromOrbit,
  enterOrbitFromFly,
  estimateNearestStructureDistanceHr,
  startGoToPoint3D,
  stepFlyCamera,
  toUnifiedPinholeCamera,
} from '../../../../../../src/engine/render/camera/flight/state';
import { compileLensAndSkyUniforms } from '../../../../../../src/engine/render/light/lens/lensing';
import { defaultParams, generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { ALL_SCENARIOS } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { isDynamicalMergerEnabled } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { SplatArchetype, SplatFlags } from '../../../../../../src/makers/cosmos/galaxy/types';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../../../../../src/makers/cosmos/galaxy/types';
import { makeTestObs } from './observation';

export function checkContinuity() {
  describe('Stage S0 v5 Zero-Deadzone C1 Slider Continuity, Merger Isolation & Fly Camera', () => {
    const emergesSmoothly = (generator: 'accepted' | 'measured') => () => {
      const softplus = (x: number): number => (x > 20 ? x : Math.log1p(Math.exp(x)));
      const u32View = (f32: Float32Array): Uint32Array =>
        new Uint32Array(f32.buffer, f32.byteOffset, f32.length);

      const measureHiiLum = (knotsVal: number): { hiiLum: number; hiiCount: number; totalLum: number } => {
        const gen = generateProceduralSplats(
          defaultParams({
            nStellar: 3200,
            nDustEmit: 800,
            knots: knotsVal,
            generator,
          }),
        );
        const u32 = u32View(gen.splats);
        let hiiLum = gen.mappedLineLum1e6LsunR + (gen.structureCtx.gas?.ionised?.mappedStars ?? 0);
        let hiiCount = 0;
        let totalLum = hiiLum;
        for (let i = 0; i < gen.count; i++) {
          const off = i * 16;
          const popU = u32[off + 3] ?? 0;
          const flags = (popU >>> 14) & 0x3ffff;
          const isDustEmit = (flags & SplatFlags.IS_DUST_EMISSION) !== 0;
          const arch = (flags >>> 6) & 7;
          const amp = softplus(gen.splats[off + 12] ?? -20);
          if (!isDustEmit) {
            totalLum += amp;
            if (arch === SplatArchetype.HII_NEBULA) {
              hiiLum += amp;
              hiiCount++;
            }
          }
        }
        return { hiiLum, hiiCount, totalLum };
      };

      const knotsGrid = [0.0, 0.02, 0.06, 0.12, 0.14, 0.16, 0.3, 0.65, 1.0];
      const samples = knotsGrid.map((k) => ({ k, ...measureHiiLum(k) }));

      expect(samples[0]!.hiiCount).toBe(0);
      expect(samples[0]!.hiiLum).toBe(0);
      expect(samples[1]!.hiiCount).toBeGreaterThan(0);
      expect(samples[1]!.hiiLum).toBeGreaterThan(0);

      for (let i = 1; i < samples.length; i++) {
        expect(samples[i]!.hiiLum).toBeGreaterThan(samples[i - 1]!.hiiLum * (1 - 1e-5));
      }
      for (const i of [4, 5]) expect(samples[i]!.hiiLum / samples[i - 1]!.hiiLum).toBeLessThan(1.1);

      const ellipDust0 = generateProceduralSplats({ ...PRESETS.elliptical, nStellar: 2400, dust: 0.0 });
      const ellipDust003 = generateProceduralSplats({ ...PRESETS.elliptical, nStellar: 2400, dust: 0.03 });
      const ellipDust030 = generateProceduralSplats({ ...PRESETS.elliptical, nStellar: 2400, dust: 0.30 });
      expect(ellipDust0.absorbedBol1e6Lsun).toBe(0);
      expect(ellipDust003.absorbedBol1e6Lsun).toBeGreaterThan(0);
      expect(ellipDust030.absorbedBol1e6Lsun).toBeGreaterThan(ellipDust003.absorbedBol1e6Lsun);

      for (const sc of ALL_SCENARIOS) {
        const withUiDefaults = { ...sc.params, mStage: sc.params.mStage ?? 1.2 };
        expect(isDynamicalMergerEnabled(withUiDefaults)).toBe(Boolean(sc.params.mergerActive));
      }
    };
    it('eliminates the knots=0.14 cliff and all low-end slider deadzones with strictly monotonic smooth H II & dust emergence', emergesSmoothly('measured'));
    it.fails('eliminates the knots=0.14 cliff and all low-end slider deadzones with strictly monotonic smooth H II & dust emergence (accepted look)', emergesSmoothly('accepted'));

    it('ignores legacy preview grain strengths', () => {
      const camera = defaultCamera(512, 512);
      const observation = makeTestObs();
      for (const input of [undefined, 0, 0.25, 0.6]) {
        const params = { ...PRESETS.spiral, sbfStrength: input };
        const { extraUniformF32 } = compileLensAndSkyUniforms(params, camera, observation);
        expect(extraUniformF32[24]).toBe(0);
      }
    });

    it('scales SpaceEngine flight speed across 100 kpc -> 1 pc, glides smoothly, supports Go-To autopilot, and toggles Mode A Telescope Optics', () => {
      const anchors = [{ x: 1.2, y: 0.4, z: 0.01, radius: 0.02 }];
      const d100kpc = estimateNearestStructureDistanceHr([0, 28.5, 12.0], anchors);
      const d1pc = estimateNearestStructureDistanceHr([1.2 + 0.0053, 0.4, 0.01], anchors);
      const mult100kpc = computeDistanceScaledSpeedMult(d100kpc);
      const mult1pc = computeDistanceScaledSpeedMult(d1pc);
      expect(mult100kpc / mult1pc).toBeGreaterThan(1500);

      const cam = defaultCamera(1280, 720);
      enterFlyFromOrbit(cam);
      cam.flyPos = [1.2 + 0.006, 0.4, 0.01];
      stepFlyCamera(
        cam,
        { forward: 1, right: 0, up: 0, roll: 0, yawDeltaRad: 0, pitchDeltaRad: 0 },
        0.016,
        anchors,
      );
      expect(resolveCameraGeometry(cam,'native',anchors).nearClip!).toBeLessThan(.002);
      expect(cam.nearClip).toBe(defaultCamera().nearClip);
      expect(computeAdaptiveNearClipHr(cam, anchors)).toBeLessThan(0.002);
      const posBeforeCoast = [...cam.flyPos!] as [number, number, number];
      const coastMoved = stepFlyCamera(
        cam,
        { forward: 0, right: 0, up: 0, roll: 0, yawDeltaRad: 0, pitchDeltaRad: 0 },
        0.016,
        anchors,
      );
      expect(coastMoved).toBe(true);
      expect(Math.hypot(cam.flyPos![0] - posBeforeCoast[0], cam.flyPos![1] - posBeforeCoast[1], cam.flyPos![2] - posBeforeCoast[2])).toBeGreaterThan(0);

      const camGo = defaultCamera(1280, 720);
      startGoToPoint3D(camGo, [1.2, 0.4, 0.01], { standoffHr: 0.05, durationSec: 0.5 });
      expect(camGo.mode).toBe('fly');
      for (let s = 0; s < 40; s++) {
        stepFlyCamera(
          camGo,
          { forward: 0, right: 0, up: 0, roll: 0, yawDeltaRad: 0, pitchDeltaRad: 0 },
          0.02,
          anchors,
        );
      }
      expect(camGo.goToFlight).toBeNull();
      const finalDist = Math.hypot(
        camGo.flyPos![0] - 1.2,
        camGo.flyPos![1] - 0.4,
        camGo.flyPos![2] - 0.01,
      );
      expect(finalDist).toBeCloseTo(0.05, 2);

      const obsOff = compileLensAndSkyUniforms(PRESETS.spiral, cam, { ...makeTestObs(), viewSurveyMode: 'mode_a', telescopeOptics: 'off' }, false);
      const obsHst = compileLensAndSkyUniforms(PRESETS.spiral, cam, { ...makeTestObs(), viewSurveyMode: 'mode_a', telescopeOptics: 'hst' }, false);
      const obsJwst = compileLensAndSkyUniforms(PRESETS.spiral, cam, { ...makeTestObs(), viewSurveyMode: 'mode_a', telescopeOptics: 'jwst' }, false);
      expect(obsOff.skyCfg[2]).toBe(3);
      expect(obsOff.skyCfg[3]).toBe(0);
      expect(obsHst.skyCfg[2]).toBe(1);
      expect(obsJwst.skyCfg[2]).toBe(0);
    });

    it('renders identical 3D pinhole pose, hierarchy weights, and dynamic octree stars between Orbit and Fly camera modes', () => {
      const spiralGen = generateProceduralSplats({
        ...PRESETS.spiral,
        qualityTier: 'laptop_32k',
        nStellar: 2400,
        nDustEmit: 600,
      });
      const anchors = spiralGen.structureCtx.anchors;

      for (const zoom of [1.0, 6.5, 48.0]) {
        const orbitCam = defaultCamera(1920, 1080);
        orbitCam.inclDeg = 58.25;
        orbitCam.azDeg = -37.4;
        orbitCam.paDeg = 41.8;
        orbitCam.zoom = zoom;
        orbitCam.panGal = [0.62, -0.28, 0.01];

        const flyCam = { ...orbitCam, panGal: [...orbitCam.panGal] as [number, number, number] };
        enterFlyFromOrbit(flyCam);

        const uOrbit = toUnifiedPinholeCamera(orbitCam, anchors);
        const uFly = toUnifiedPinholeCamera(flyCam, anchors);

        expect(uOrbit.mode).toBe('fly');
        expect(uFly.mode).toBe('fly');
        for (let k = 0; k < 3; k++) {
          expect(uOrbit.flyPos![k]!).toBeCloseTo(uFly.flyPos![k]!, 5);
        }
        const rO = cameraRotationMatrix(uOrbit);
        const rF = cameraRotationMatrix(uFly);
        for (let k = 0; k < 9; k++) {
          expect(rO[k]!).toBeCloseTo(rF[k]!, 5);
        }
        expect(uOrbit.nearClip!).toBeCloseTo(uFly.nearClip!, 6);

        const refOrbit = new CameraStarfieldRefiner();
        refOrbit.setModel('parity_o', spiralGen.structureCtx, spiralGen.resolvedStarLum1e6LsunR);
        const refFly = new CameraStarfieldRefiner();
        refFly.setModel('parity_f', spiralGen.structureCtx, spiralGen.resolvedStarLum1e6LsunR);

        const dynO = new Float32Array(12000 * RADIATIVE_SPLAT_3D_FLOATS);
        const dynF = new Float32Array(12000 * RADIATIVE_SPLAT_3D_FLOATS);
        const wO = new Float32Array(16000);
        const wF = new Float32Array(16000);

        const stO = refOrbit.updateDynamicOctree(stellarView(uOrbit), dynO, wO, 0, 12000, false);
        const stF = refFly.updateDynamicOctree(stellarView(uFly), dynF, wF, 0, 12000, false);
        expect(stO.dynamicPrimCount).toBe(stF.dynamicPrimCount);
        expect(stO.activeOctreeLevels).toBe(stF.activeOctreeLevels);
        for (let i = 0; i < stO.dynamicPrimCount; i++) {
          expect(wO[i]!).toBeCloseTo(wF[i]!, 5);
          expect(dynO[i * 16]!).toBeCloseTo(dynF[i * 16]!, 5);
        }
      }

      const rtCam = defaultCamera(1920, 1080);
      rtCam.inclDeg = 63.5;
      rtCam.azDeg = -48.2;
      rtCam.paDeg = 33.75;
      rtCam.zoom = 2.4;
      rtCam.panGal = [0.0, 0.0, 0.0];
      const rBefore = cameraRotationMatrix(rtCam);
      enterFlyFromOrbit(rtCam);
      enterOrbitFromFly(rtCam);
      const rAfter = cameraRotationMatrix(rtCam);
      for (let k = 0; k < 9; k++) {
        expect(rAfter[k]!).toBeCloseTo(rBefore[k]!, 4);
      }
      expect(rtCam.zoom).toBeCloseTo(2.4, 3);
    });
  });
}
