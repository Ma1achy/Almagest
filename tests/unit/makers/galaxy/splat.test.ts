import { valueOf } from '../../names/value';
import { VolumeKind } from '../../../../src/makers/galaxy/types';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cameraRotationMatrix,
  computeAdaptiveNearClipHr,
  resolveCameraGeometry,
  computeDistanceScaledSpeedMult,
  defaultCamera,
  enterFlyFromOrbit,
  enterOrbitFromFly,
  estimateNearestStructureDistanceHr,
  orbitDragScreenDelta,
  panOrbitScreenDelta,
  projectPoint3DToScreen,
  startGoToPoint3D,
  stepFlyCamera,
  toUnifiedPinholeCamera,
  zoomOrbitAtScreenPoint,
  screenPointToGalaxyTarget3D,
} from '../../../../src/core/camera/state';
import { computeSharedViewDepthSlabs } from '../../../../src/core/math/depth-slabs';
import { fbm3d, vnoise2d } from '../../../../src/universe/stream/noise';
import { pcg4d, randF32 } from '../../../../src/core/random/rng';
import { PhotoStream, RESERVED_STREAM_LIMIT } from '../../../../src/universe/stream/names';
import {
  decodeStateFromHash,
  encodeStateToHash,
} from '../../../../src/engine/frame/export';
import {
  AUTO_EXPOSURE_HIST_BINS,
  AutoExposureController,
  PHYSICAL_CAMERA_PRESETS,
  computeEffectiveCollectingAreaM2,
  computeMonochromaticFourierPsf,
  computeStarSaturationAndSpikeReach,
  defaultSpikeModeForCameraPreset,
  evaluateDetectorElectronsAndSnr,
  makeDefaultAutoExposureConfig,
  resolveCameraPresetForState,
} from '../../../../src/engine/camera/optics';
import { compileLensAndSkyUniforms } from '../../../../src/engine/light/lens/lensing';
import {
  defaultParams,
  fromVotesPhotometric,
  generateGalaxySplats,
  generateProceduralSplats,
  PRESETS,
} from '../../../../src/makers/galaxy/presets/procedural/index';
import { buildGalaxyScene } from '../../../../src/makers/galaxy/scene/galaxy-spec';
import { CameraStarfieldRefiner } from '../../../../src/makers/galaxy/subsystems/stars/camera-starfield';
import {
  ciottiSersicBn,
  evalMgeSurfaceBrightness,
  solveSersicMge15,
} from '../../../../src/makers/galaxy/subsystems/stars/diffuse-stellar';
import {
  barTipAngle,
  barTipRadius,
  buildGalaxyStructureContext,
  spiralArmAngleAtR,
} from '../../../../src/makers/galaxy/subsystems/galaxy-field';
import {
  ALL_SCENARIOS,
  findScenario,
  withGenerator,
  ORIGIN_SCENARIOS,
} from '../../../../src/makers/galaxy/presets/index';
import { REAL_GALAXIES } from '../../../../src/makers/galaxy/catalogue/real-galaxies';
import { generateSurpriseGalaxy } from '../../../../src/makers/galaxy/surprise';
import {
  evaluateDynamicalMerger,
  isDynamicalMergerEnabled,
  MERGER_SFR_ENHANCEMENT_CAP,
  SHEET_OUTER,
  MERGER_TIME_UNIT_MYR,
  type EvaluatedMergerState,
} from '../../../../src/makers/galaxy/sim/merger/sim';
import {
  SplatArchetype,
  SplatComponent,
  SplatFlags,
} from '../../../../src/makers/galaxy/types';
import {
  attenuationKLambda,
  BAND_LUT_HEADER_VEC4S,
  BAND_LUT_N_STAR,
  BAND_LUT_TOTAL_VEC4S,
  compileBandLut,
  displaySupplements,
  SURVEY_PRESETS,
} from '../../../../src/makers/galaxy/spectrum/spectra';
import { PROJECTED_SPLAT_2D_FLOATS, RADIATIVE_SPLAT_3D_FLOATS, SPLAT_RESIDUAL_FLOATS } from '../../../../src/makers/galaxy/types';
import type { ObsState, PersistentGalaxyState } from '../../../../src/makers/galaxy/obs';

function makeTestObs(): ObsState {
  const s = SURVEY_PRESETS.sdss_opt;
  return {
    surveyPreset: 'sdss_opt',
    bandIds: [...s.bandIds] as [string, string, string],
    bandWavelengthsUm: [...s.wavelengthsUm] as [number, number, number],
    bandLabels: [...s.bandLabels] as [string, string, string],
    distanceMpc: 100,
    redshiftZ: 0.023,
    enableDust: true,
    presentMode: 1,
    provenanceFilter: -1,
  };
}

afterEach(() => new Promise<void>(resolve => setImmediate(resolve)));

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
    expect(gen.count).toBe(256 + 48 + 5);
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
      expect(g.count).toBeGreaterThan(0);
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
    const s1 = refiner.updateDynamicOctree(cam, dynBuf, lodW, 100, 4096, true);
    expect(s1.dynamicPrimCount).toBeGreaterThan(0);
    expect(s1.cellMisses).toBeGreaterThan(0);

    const s2 = refiner.updateDynamicOctree(cam, dynBuf, lodW, 100, 4096, false);
    expect(s2.dynamicPrimCount).toBe(s1.dynamicPrimCount);
    expect(s2.cellMisses).toBe(0);
    expect(s2.cellHits).toBeGreaterThan(0);
  });
});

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
    const gSurprise = generateProceduralSplats({ ...surprise.params, nStellar: 96, nDustEmit: 24 });
    expect(gSurprise.count).toBeGreaterThan(0);

    for (const sc of ORIGIN_SCENARIOS) {
      const g = generateProceduralSplats({
        ...sc.params,
        nStellar: Math.min(sc.params.nStellar, 96),
        nDustEmit: sc.params.nDustEmit > 0 ? 24 : 0,
      });
      expect(g.splats.every((v) => Number.isFinite(v))).toBe(true);
    }
  });
});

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

      const stO = refOrbit.updateDynamicOctree(uOrbit, dynO, wO, 0, 12000, false);
      const stF = refFly.updateDynamicOctree(uFly, dynF, wF, 0, 12000, false);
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

describe('Iteration 15 Physically Based Camera, Fourier-Optics Pupil PSF & 3D Star Extinction', () => {
  it('Test 1: doubling aperture D halves monochromatic Fourier PSF FWHM and quadruples collected flux', () => {
    const baseCam = {
      ...PHYSICAL_CAMERA_PRESETS.hst_acs,
      wavefrontRmsNm: 0.0,
      seeingFwhmArcsec: 0.0,
      apertureDiameterM: 2.0,
      focalLengthM: 48.0,
      pixelSizeUm: 12.0,
    };
    const doubleCam = {
      ...baseCam,
      apertureDiameterM: 4.0,
    };

    const commonStepArcsec = 0.004;
    const psf1 = computeMonochromaticFourierPsf(baseCam, 0.55, 256, commonStepArcsec);
    const psf2 = computeMonochromaticFourierPsf(doubleCam, 0.55, 256, commonStepArcsec);

    const fwhmRatio = psf2.fwhmArcsec / psf1.fwhmArcsec;
    expect(fwhmRatio).toBeGreaterThan(0.49);
    expect(fwhmRatio).toBeLessThan(0.51);

    const areaRatio =
      computeEffectiveCollectingAreaM2(doubleCam) / computeEffectiveCollectingAreaM2(baseCam);
    expect(areaRatio).toBeCloseTo(4.0, 5);

    const rad1 = evaluateDetectorElectronsAndSnr(baseCam, 12.5, 1);
    const rad2 = evaluateDetectorElectronsAndSnr(doubleCam, 12.5, 1);
    expect(rad2.signalElectrons / rad1.signalElectrons).toBeCloseTo(4.0, 5);
  });

  it('Test 2: doubling exposure time doubles signal electrons and improves sky-limited SNR by sqrt(2)', () => {
    const camT1 = {
      ...PHYSICAL_CAMERA_PRESETS.decals_decam,
      exposureTimeSec: 120.0,
      stackCount: 1,
      readNoiseElectrons: 0.5,
      darkCurrentEPerSec: 0.0,
      skyMagArcsec2: 19.5,
    };
    const camT2 = {
      ...camT1,
      exposureTimeSec: 240.0,
    };

    const r1 = evaluateDetectorElectronsAndSnr(camT1, 0.015, 1, 9.0);
    const r2 = evaluateDetectorElectronsAndSnr(camT2, 0.015, 1, 9.0);

    expect(r2.signalElectrons / r1.signalElectrons).toBeCloseTo(2.0, 6);
    const snrRatio = r2.snr / r1.snr;
    expect(snrRatio).toBeGreaterThan(Math.SQRT2 * 0.985);
    expect(snrRatio).toBeLessThan(Math.SQRT2 * 1.015);
  });

  it('Test 3: full-well saturation, monotonic spike/saturation growth, CCD-only bleed & post-extinction spike disappearance', () => {
    const hstCcd = { ...PHYSICAL_CAMERA_PRESETS.hst_acs, enableSaturationBleed: true };
    const jwstH2rg = { ...PHYSICAL_CAMERA_PRESETS.jwst_nircam, enableSaturationBleed: true };

    const fluxes = [0.2, 5.0, 50.0, 500.0, 5000.0];
    const metrics = fluxes.map((f) => computeStarSaturationAndSpikeReach(hstCcd, f, 0.0, 1.0));

    expect(metrics[0]!.isSaturated).toBe(false);
    expect(metrics[4]!.isSaturated).toBe(true);
    const brightRad = evaluateDetectorElectronsAndSnr(hstCcd, 5000.0, 1, 1.0);
    expect(brightRad.clampedSignalElectronsPerExp).toBeCloseTo(hstCcd.fullWellElectrons, 3);

    for (let i = 1; i < metrics.length; i++) {
      expect(metrics[i]!.visibleSpikeLengthPx).toBeGreaterThanOrEqual(
        metrics[i - 1]!.visibleSpikeLengthPx,
      );
      expect(metrics[i]!.saturationRadiusPx).toBeGreaterThanOrEqual(
        metrics[i - 1]!.saturationRadiusPx,
      );
    }
    expect(metrics[4]!.visibleSpikeLengthPx).toBeGreaterThan(40.0);
    expect(metrics[4]!.bleedColumnLengthPx).toBeGreaterThan(10.0);

    const jwstBright = computeStarSaturationAndSpikeReach(jwstH2rg, 5000.0, 0.0, 1.0);
    expect(jwstBright.isSaturated).toBe(true);
    expect(jwstBright.bleedColumnLengthPx).toBe(0.0);

    const behindThickDust = computeStarSaturationAndSpikeReach(hstCcd, 500.0, 12.0, 1.05);
    expect(behindThickDust.isSaturated).toBe(false);
    expect(behindThickDust.saturationRadiusPx).toBe(0.0);
    expect(behindThickDust.visibleSpikeLengthPx).toBe(0.0);
    expect(behindThickDust.bleedColumnLengthPx).toBe(0.0);
  });

  it('Test 4: meters a new view immediately without star-entry flicker', () => {
    const cfg = {
      ...makeDefaultAutoExposureConfig(),
      enabled: true,
    };
    const ctrl = new AutoExposureController();

    const makeHist = (midBin: number, brightStarEdgeSpikes: number): Uint32Array => {
      const h = new Uint32Array(AUTO_EXPOSURE_HIST_BINS);
      h[0] = 4000;
      for (let b = -3; b <= 3; b++) {
        const idx = Math.min(Math.max(midBin + b, 1), 62);
        h[idx] = (h[idx] ?? 0) + (4 - Math.abs(b)) * 300;
      }
      h[63] = brightStarEdgeSpikes;
      return h;
    };

    const e0 = ctrl.updateFromHistogram(makeHist(24, 0), cfg, 0.48, 1 / 60);
    const starFlickerSeries: number[] = [];
    for (let f = 0; f < 20; f++) {
      const spikes = f % 2 === 0 ? 18 : 0;
      starFlickerSeries.push(ctrl.updateFromHistogram(makeHist(24, spikes), cfg, 0.48, 1 / 60));
    }
    const maxFlickerRel =
      Math.max(...starFlickerSeries.map((v) => Math.abs(v - e0))) / Math.max(e0, 1e-6);
    expect(maxFlickerRel).toBeLessThan(0.015);

    const target = new AutoExposureController().updateFromHistogram(makeHist(36, 0), cfg, .48, 1);
    expect(target).toBeLessThan(e0);
    expect(ctrl.updateFromHistogram(makeHist(36, 0), cfg, .48, 1/240)).toBe(target);
    expect(ctrl.updateFromHistogram(makeHist(24, 0), cfg, .48, 1/12)).toBe(e0);
  });

  it('Test 5: maps every built-in survey preset 1-to-1 to its real telescope camera, diffraction spikes & global focal PSF', () => {
    const expectedMap = [
      ['hst_true_halpha', 'hst_acs', 'hst_4vane'],
      ['phangs_jwst', 'jwst_nircam', 'jwst_6plus2'],
      ['jwst_nircam', 'jwst_nircam', 'jwst_6plus2'],
      ['jwst_miri', 'jwst_miri', 'jwst_6plus2'],
      ['roman_wfi', 'roman_wfi', 'roman_6vane'],
      ['euclid_ero', 'euclid_vis', 'euclid_6vane'],
      ['sdss_opt', 'sdss_2p5m', 'ground_moffat'],
      ['galex_uv', 'galex_uv', 'ground_moffat'],
      ['nir_roman_jwst', 'jwst_nircam', 'jwst_6plus2'],
    ] as const;

    for (const [surveyId, expectedCam, expectedSpike] of expectedMap) {
      const sCfg = SURVEY_PRESETS[surveyId];
      expect(sCfg.defaultSpikeMode).toBe(expectedSpike);
      const camId = resolveCameraPresetForState(undefined, 'mode_a', surveyId, sCfg.defaultSpikeMode, undefined);
      expect(camId).toBe(expectedCam);
      expect(defaultSpikeModeForCameraPreset(camId)).toBe(expectedSpike);
    }
  });
});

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
