import { galaxyLightPlan } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { stellarView } from '../../../../../../src/engine/render/camera/flight/stellar';
import { describe, expect, it } from 'vitest';
import {
  cameraRotationMatrix,
  defaultCamera,
  orbitDragScreenDelta,
  panOrbitScreenDelta,
  projectPoint3DToScreen,
  zoomOrbitAtScreenPoint,
  screenPointToGalaxyTarget3D,
} from '../../../../../../src/engine/render/camera/flight/state';
import { computeSharedViewDepthSlabs } from '../../../../../../src/engine/render/camera/flight/depth-slabs';
import { fbm3d, vnoise2d } from '../../../../../../src/universe/stream/noise';
import { pcg4d, randF32 } from '../../../../../../src/core/random/rng';
import { PhotoStream, RESERVED_STREAM_LIMIT } from '../../../../../../src/universe/stream/names';
import { decodeStateFromHash, encodeStateToHash } from '../../../../../../src/engine/render/frame/export';
import { compileLensAndSkyUniforms } from '../../../../../../src/engine/render/light/lens/lensing';
import { defaultParams, fromVotesPhotometric, generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import {
  attenuationKLambda,
  BAND_LUT_HEADER_VEC4S,
  BAND_LUT_N_STAR,
  BAND_LUT_TOTAL_VEC4S,
  compileBandLut,
  displaySupplements,
  SURVEY_PRESETS,
} from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { PROJECTED_SPLAT_2D_FLOATS, RADIATIVE_SPLAT_3D_FLOATS, SPLAT_RESIDUAL_FLOATS, SplatComponent, Word, metaComponent } from '../../../../../../src/makers/cosmos/galaxy/types';
import type { ObsState } from '../../../../../../src/makers/cosmos/galaxy/obs';
import type { PersistentGalaxyState } from '../../../../../../src/engine/render/camera/persistent';
import { makeTestObs } from './observation';

export function checkBuffers() {
  describe('Core & canonical binary contract', () => {
    it('matches measured WGSL struct byte sizes (64 B / 64 B / 64 B)', () => {
      expect(RADIATIVE_SPLAT_3D_FLOATS * 4).toBe(64);
      expect(SPLAT_RESIDUAL_FLOATS * 4).toBe(64);
      expect(PROJECTED_SPLAT_2D_FLOATS * 4).toBe(64);
    });

    it('keeps Rosse ink RNG streams 0..63 strictly reserved', () => {
      for (const id of Object.values(PhotoStream)) {
        expect(id).toBeGreaterThanOrEqual(RESERVED_STREAM_LIMIT);
      }
    });

    it('produces bit-exact integer pcg4d values matching Python structs.py', () => {
      const [x, y, z, w] = pcg4d(7, 64, 42, 3);
      expect([x, y, z, w]).toEqual([373923860, 165502903, 292166604, 2193348780]);
      const u = randF32(7, 64, 42, 3);
      expect(u).toBeCloseTo(0.0870609283, 7);
      expect(vnoise2d(1.25, -0.75, 42, 1)).toBeGreaterThanOrEqual(0);
      expect(fbm3d(0.4, -0.3, 0.1, 42)).toBeLessThanOrEqual(1);
    });

    it('builds an orthonormal camera rotation matrix and shared view-depth slabs', () => {
      const cam = defaultCamera(256, 256);
      cam.inclDeg = 63;
      cam.azDeg = 112;
      cam.paDeg = 37;
      const r = cameraRotationMatrix(cam);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          const dot =
            (r[i * 3 + 0] ?? 0) * (r[j * 3 + 0] ?? 0) +
            (r[i * 3 + 1] ?? 0) * (r[j * 3 + 1] ?? 0) +
            (r[i * 3 + 2] ?? 0) * (r[j * 3 + 2] ?? 0);
          expect(dot).toBeCloseTo(i === j ? 1 : 0, 5);
        }
      }
      const [s0, s4, dz, invDz] = computeSharedViewDepthSlabs(cam, 4.5, 0.6);
      expect(s0).toBeGreaterThan(s4);
      expect(dz).toBeCloseTo((s0 - s4) / 4, 6);
      expect(dz * invDz).toBeCloseTo(1, 6);
    });
  });

  describe('Template-backed FSPS v3.2 + DL07 BandLutBuffer & procedural generator', () => {
    it('compiles 331 x vec4 BandLutBuffer with inverse-square distance scaling and MIRI PAH flux', () => {
      expect(attenuationKLambda(0.15)).toBeGreaterThan(attenuationKLambda(0.55));
      expect(attenuationKLambda(0.55)).toBeCloseTo(1.0, 3);
      expect(attenuationKLambda(2.0)).toBeLessThan(0.25);

      const obs100 = makeTestObs();
      const lut100 = compileBandLut(obs100);
      expect(lut100.lut.length).toBe(BAND_LUT_TOTAL_VEC4S * 4);

      const obs200: ObsState = { ...obs100, distanceMpc: 200 };
      const lut200 = compileBandLut(obs200);
      const offStar0 = BAND_LUT_HEADER_VEC4S * 4;
      expect((lut100.lut[offStar0] ?? 0) / Math.max(lut200.lut[offStar0] ?? 1e-9, 1e-9)).toBeCloseTo(
        4.0,
        4,
      );

      const miriCfg = SURVEY_PRESETS.jwst_miri;
      const miriLut = compileBandLut({
        ...obs100,
        surveyPreset: 'jwst_miri',
        bandIds: [...miriCfg.bandIds] as [string, string, string],
        bandWavelengthsUm: [...miriCfg.wavelengthsUm] as [number, number, number],
        bandLabels: [...miriCfg.bandLabels] as [string, string, string],
      });
      const offDust = (BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR) * 4;
      const cellIdx = offDust + (4 * 10 + 4) * 4;
      expect(miriLut.lut[cellIdx + 2]).toBeGreaterThan(0);
      expect(miriLut.lut[cellIdx + 1]).toBeGreaterThan(0);
    });

    it('supports foreground stars, unrestricted 12-arm generation, and raw-only fromVotesPhotometric', () => {
      expect(() =>
        fromVotesPhotometric({ t01_smooth_or_features_a01_smooth_debiased: 0.5 }),
      ).toThrow(/Disqualified GZ2 vote variant/);

      const gen = generateProceduralSplats(
        defaultParams({
          nStellar: 256,
          nDustEmit: 48,
          nFgStars: 5,
          arms: 12,
          nRings: 3,
          ring: 0.7,
          unrestricted: true,
        }),
      );
      const words = new Uint32Array(gen.splats.buffer, gen.splats.byteOffset, gen.splats.length);
      const foreground = Array.from({ length: gen.count }, (_, i) => words[i * RADIATIVE_SPLAT_3D_FLOATS + Word.meta]!)
        .filter(meta => metaComponent(meta) === SplatComponent.FOREGROUND_STAR);
      expect(foreground).toHaveLength(5);
      expect(gen.structureCtx.armsEff).toBe(12);
      expect(galaxyLightPlan(gen.structureCtx).totalStellarLum1e6LsunR).toBeGreaterThan(0);
      expect(gen.dustColumnBudget).toBeGreaterThan(0);
      expect(gen.splats.length).toBe(gen.count * 16);
      expect(gen.residuals.every((v) => v === 0)).toBe(true);
    });
  });

  describe('URL hash state', () => {
    it('round-trips v2 URL hash state', () => {
      const state: PersistentGalaxyState = {
        version: 'galaxy-jepa-s0-v2',
        params: defaultParams({ nStellar: 64, nDustEmit: 16, nFgStars: 2 }),
        camera: defaultCamera(256, 256),
        obs: makeTestObs(),
      };
      const hash = encodeStateToHash(state);
      const decoded = decodeStateFromHash(hash);
      expect(decoded!.version).toBe(state.version);
      expect(decoded!.params).toMatchObject(state.params);
      expect(decoded!.camera.zoom).toBeCloseTo(state.camera.zoom, 6);
      expect(decoded!.obs.redshiftZ).toBe(state.obs.redshiftZ);
      expect(decoded!.obs.distanceMpc).toBeCloseTo(103.69175158, 6);
      const starless = decodeStateFromHash(encodeStateToHash({ ...state, obs: { ...state.obs, enableForegroundStars: false } }));
      expect(starless!.obs.enableForegroundStars).toBe(false);
    });
  });

  describe('Stage S0 v3 Arcball Camera, TNG50 Presets, SpaceEngine Starfield & Keeton Lensing', () => {
    it('supports smooth sub-degree orbitDragScreenDelta, 1:1 rotated pan, and 96x cursor zoom', () => {
      const cam = defaultCamera(800, 800);
      cam.inclDeg = 40.0;
      cam.azDeg = 20.0;
      cam.paDeg = 60.0;

      orbitDragScreenDelta(cam, 1.5, 1.5);
      expect(Number.isInteger(cam.inclDeg)).toBe(false);
      expect(Number.isInteger(cam.azDeg)).toBe(false);

      const before = projectPoint3DToScreen(cam, 0, 0, 0)!;
      panOrbitScreenDelta(cam, 24.0, -16.0);
      const after = projectPoint3DToScreen(cam, 0, 0, 0)!;
      expect(after[0] - before[0]).toBeCloseTo(24.0, 3);
      expect(after[1] - before[1]).toBeCloseTo(-16.0, 3);

      cam.orbitDistance = 10000;
      const picked = screenPointToGalaxyTarget3D(cam,520,310);
      zoomOrbitAtScreenPoint(cam, 96.0, 520, 310);
      const at = projectPoint3DToScreen(cam,...picked)!;
      expect(at[0]).toBeCloseTo(520,2);
      expect(at[1]).toBeCloseTo(310,2);
    });

    it('compiles HST True-Colour + F658N H-alpha LUT, Keeton NIE lensing, and deterministic SpaceEngine octree stars', () => {
      const hstCfg = SURVEY_PRESETS.hst_true_halpha;
      const hstObs: ObsState = {
        ...makeTestObs(),
        surveyPreset: 'hst_true_halpha',
        bandIds: [...hstCfg.bandIds] as [string, string, string],
        bandWavelengthsUm: [...hstCfg.wavelengthsUm] as [number, number, number],
        bandLabels: [...hstCfg.bandLabels] as [string, string, string],
        halphaNarrowbandWeight: 0.95,
        enableLensing: true,
        einsteinRadius: 1.25,
      };
      const lutHa = compileBandLut(hstObs);
      const lutNoHa = compileBandLut({ ...hstObs, halphaNarrowbandWeight: 0.0 });
      const offSc = BAND_LUT_HEADER_VEC4S * 4;
      const offSn = (BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR) * 4;
      expect(lutHa.lut[offSc]).toBeCloseTo(lutNoHa.lut[offSc] ?? 0, 6);
      expect(lutHa.lut[offSn] ?? 0).toBeGreaterThan(lutNoHa.lut[offSn] ?? 0);

      expect(displaySupplements(hstObs)).toEqual([]);
      expect(displaySupplements({ ...hstObs, presentMode: 2 })).toEqual([]);
      expect(displaySupplements({ ...hstObs, halphaNarrowbandWeight: 0 })).toEqual([]);

      const cam = defaultCamera(512, 512);
      const lensUni = compileLensAndSkyUniforms(PRESETS.antennae_merger, cam, hstObs, true);
      expect(lensUni.lensCfg0[0]).toBe(1.0);
      expect(lensUni.lensCfg0[1]).toBeGreaterThan(50.0);
      expect(lensUni.extraUniformF32[2]).toBe(1.0);

      for (const preset of Object.values(PRESETS)) {
        const g = generateProceduralSplats({ ...preset, nStellar: 120, nDustEmit: preset.nDustEmit > 0 ? 32 : 0 });
        const contexts = g.galaxies?.map(galaxy => galaxy.ctx) ?? [g.structureCtx];
        for (const ctx of contexts) {
          const diffuse = galaxyLightPlan(ctx).totalStellarLum1e6LsunR;
          expect(diffuse).toBeGreaterThan(0);
          expect(Number.isFinite(diffuse)).toBe(true);
        }
        expect(g.splats.every((v) => Number.isFinite(v))).toBe(true);
      }

      const spiralGen = generateProceduralSplats({
        ...PRESETS.spiral,
        qualityTier: 'laptop_32k',
        nStellar: 1200,
        nDustEmit: 240,
      });
      const refiner = new CameraStarfieldRefiner();
      const base = refiner.setModel('test_spiral', spiralGen.structureCtx, spiralGen.resolvedStarLum1e6LsunR);
      expect(base.baseCount).toBeGreaterThan(1000);

      cam.zoom = 12.0;
      cam.panGal = [1.1, 0.3, 0.0];
      const dynBuf = new Float32Array(4096 * RADIATIVE_SPLAT_3D_FLOATS);
      const lodW = new Float32Array(8192);
      const s1 = refiner.updateDynamicOctree(stellarView(cam), dynBuf, lodW, 100, 4096, true);
      expect(s1.dynamicPrimCount).toBeGreaterThan(0);
      expect(s1.cellMisses).toBeGreaterThan(0);

      const s2 = refiner.updateDynamicOctree(stellarView(cam), dynBuf, lodW, 100, 4096, false);
      expect(s2.dynamicPrimCount).toBe(s1.dynamicPrimCount);
      expect(s2.cellMisses).toBe(0);
      expect(s2.cellHits).toBeGreaterThan(0);
    });
  });
}
