import { describe, expect, it, vi } from 'vitest';
import { ClearScene, DEFAULT_CLEAR_PASSES, type ClearOpticalRecord } from '../../../../../src/engine/render/clear/contract';
import { checkClear, clearFields, measureClear } from '../../../../../src/engine/render/clear/measure';
import {
  liquidOpticsInBands,
  opticalRecordFromSubstance,
  snellBend,
} from '../../../../../src/engine/render/clear/optics';
import { openClearOverlay } from '../../../../../src/engine/render/clear/overlay';
import { packClearScene } from '../../../../../src/engine/render/clear/pack';
import { openClearPass } from '../../../../../src/engine/render/clear/pass.gpu';
import clearPlug from '../../../../../src/engine/render/clear/plug';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl, runNativeClear } from './native-clear';

const channels = valueOf(channelsOf(visibleBands));

describe.runIf(nativeAble)('clear optical laws in shipping WGSL', () => {
  it('conserves energy in lossless dielectric slabs and deepens tint with angle and thickness', () => {
    const empty = new ClearScene({ width: 2, height: 2, focalPx: 4 }, visibleBands, channels);
    // Input per item (2 vec4s): [cosI, nIn, nSlab, thickM], [absR, absG, absB, 0]
    const inputs = new Float32Array([
      0.7, 1.0, 1.52, 0.01, 0, 0, 0, 0,
      1.0, 1.0, 1.52, 0.01, 40, 12, 65, 0,
      0.25, 1.0, 1.52, 0.01, 40, 12, 65, 0,
      0.4, 1.333, 1.0, 0.01, 0, 0, 0, 0,
    ]);
    const out = probeClearWgsl(`
  let p0 = probe_in[idx * 2u];
  let p1 = probe_in[idx * 2u + 1u];
  let s = clr_slab_eval(p0.x, p0.y, p0.z, p0.w, p1.xyz, false, 1.0, 0.0, 0.0, vec3f(0.0), clr_wls());
  probe_out[idx * 2u] = vec4f(s.reflectance, s.lateralShiftM);
  probe_out[idx * 2u + 1u] = vec4f(s.transmittance, f32(s.tir));
`, empty, inputs, 4, 2);

    // Item 0: lossless slab R + T == 1
    for (let c = 0; c < 3; c++) {
      expect(out[c]! + out[4 + c]!).toBeCloseTo(1, 5);
    }
    // Item 1 (normal) vs Item 2 (grazing)
    const rNorm0 = out[8]!;
    const tNorm = [out[12]!, out[13]!, out[14]!];
    const rGraz0 = out[16]!;
    const shiftGraz = out[19]!;
    const tGraz2 = out[22]!;
    expect(shiftGraz).toBeGreaterThan(0);
    expect(rGraz0).toBeGreaterThan(rNorm0);
    expect(tGraz2).toBeLessThan(tNorm[2]!);
    expect(tNorm[1]!).toBeGreaterThan(tNorm[0]!);
    expect(tNorm[1]!).toBeGreaterThan(tNorm[2]!);
    // Item 3: TIR from water to air (cosI = 0.4 < cos(48.6 deg) = 0.661)
    expect(out[31]).toBe(1);
    expect(out[24]).toBeCloseTo(1, 5);
    expect(out[28]).toBeCloseTo(0, 5);
  });

  it('produces total internal reflection outside Snell critical angle and n^2 bending inside', () => {
    const nWater = LIQUID_RECORDS.water.refractiveIndex;
    const criticalRad = Math.asin(1 / nWater);
    const insideDir: [number, number, number] = [Math.sin(criticalRad * 0.5), 0, Math.cos(criticalRad * 0.5)];
    const outsideDir: [number, number, number] = [Math.sin(criticalRad + 0.15), 0, Math.cos(criticalRad + 0.15)];
    const normalDown: [number, number, number] = [0, 0, -1];
    const inBend = snellBend(insideDir, normalDown, nWater);
    const outBend = snellBend(outsideDir, normalDown, nWater);
    expect(inBend.totalInternalReflection).toBe(false);
    expect(inBend.direction[0] / insideDir[0]).toBeCloseTo(nWater, 5);
    expect(outBend.totalInternalReflection).toBe(true);
  });

  it('darkens wet porous surfaces (Lekner-Dorf), produces thin-film iridescence, and evaluates Kubelka-Munk leaves in WGSL', () => {
    const empty = new ClearScene({ width: 2, height: 2, focalPx: 4 }, visibleBands, channels);
    const leaf = valueOf(opticalRecordFromSubstance('oak leaf', visibleBands, { thicknessM: 2e-4, doubleSided: true }));
    const inputs = new Float32Array([
      0.42, 0.34, 0.24, 0.9,
      1.0, 0.5, 0.22, 1.95,
      leaf.absorptionPerM[0]!, leaf.absorptionPerM[1]!, leaf.absorptionPerM[2]!, 2e-4,
      leaf.scatteringPerM[0]!, leaf.scatteringPerM[1]!, leaf.scatteringPerM[2]!, 0,
    ]);
    const out = probeClearWgsl(`
  if (idx == 0u) {
    let p = probe_in[0];
    let wet = clr_wet_albedo(p.xyz, 1.333, p.w);
    probe_out[0] = vec4f(wet, 0.0);
    probe_out[1] = vec4f(0.0);
  } else if (idx == 1u) {
    let p = probe_in[1];
    let rn = clr_thin_film_r(p.x, 1.0, 1.52, p.w, 0.0, p.z, vec3f(0.0), clr_wls());
    let ro = clr_thin_film_r(p.y, 1.0, 1.52, p.w, 0.0, p.z, vec3f(0.0), clr_wls());
    probe_out[2] = vec4f(rn, 0.0);
    probe_out[3] = vec4f(ro, 0.0);
  } else {
    let a = probe_in[2];
    let s = probe_in[3];
    let km = clr_km_back_and_through(a.xyz, s.xyz, a.w);
    probe_out[4] = vec4f(km.front, 0.0);
    probe_out[5] = vec4f(km.back, 0.0);
  }
`, empty, inputs, 3, 2);

    const dry = [0.42, 0.34, 0.24];
    const wet = [out[0]!, out[1]!, out[2]!];
    for (let c = 0; c < 3; c++) expect(wet[c]!).toBeLessThan(dry[c]!);
    expect(wet[0]! / wet[2]!).toBeGreaterThan(dry[0]! / dry[2]!);

    const rNorm = [out[8]!, out[9]!, out[10]!];
    const rObl = [out[12]!, out[13]!, out[14]!];
    expect(Math.abs(rNorm[0]! - rNorm[2]!)).toBeGreaterThan(0.02);
    expect(Math.abs(rNorm[1]! - rObl[1]!)).toBeGreaterThan(0.02);

    const kmFront = [out[16]!, out[17]!, out[18]!];
    const kmBack = [out[20]!, out[21]!, out[22]!];
    expect(kmBack[1]!).toBeGreaterThan(kmBack[0]!);
    expect(kmBack[1]!).toBeGreaterThan(kmBack[2]!);
    for (let c = 0; c < 3; c++) expect(kmFront[c]! + kmBack[c]!).toBeLessThanOrEqual(1.0001);
  });
});

describe.runIf(nativeAble)('shipping WGSL composition across clear phenomena', () => {
  it('mixes smoke before and behind tinted glass in exact order independent of submission order', () => {
    const buildScene = (reversed: boolean, withVolumes = true, withOit = true) => {
      const scene = new ClearScene({ width: 7, height: 7, focalPx: 14 }, visibleBands, channels);
      scene.passes = { ...DEFAULT_CLEAR_PASSES, volumes: withVolumes, orderIndependent: withOit };
      scene.light.add({ kind: 'far', address: 'bg', radianceWm2Sr: [2.0, 2.0, 2.0] });
      const glassOpt = valueOf(opticalRecordFromSubstance('window glass', visibleBands, {
        thicknessM: 0.015,
        absorptionPerM: [60, 12, 80],
        roughness: 0.01,
        albedo: [0, 0, 0],
        doubleSided: true,
      }));
      const paneA = () => scene.addSurface({
        address: 'pane-front',
        shape: { type: 'quad', originM: [0, 0, 4], uAxis: [1, 0, 0], vAxis: [0, 1, 0], halfUM: 4, halfVM: 4 },
        optical: glassOpt,
      });
      const paneB = () => scene.addSurface({
        address: 'pane-back',
        shape: { type: 'quad', originM: [0, 0, 8], uAxis: [1, 0, 0], vAxis: [0, 1, 0], halfUM: 4, halfVM: 4 },
        optical: { ...glassOpt, absorptionPerM: [25, 18, 45] },
      });
      const smokeFront = () => scene.addMedium({
        address: 'smoke-front',
        shape: { type: 'slab', fromM: 1, toM: 3 },
        refractiveIndex: 1,
        absorptionPerM: [0.15, 0.15, 0.15],
        scatteringPerM: [0.12, 0.10, 0.08],
        molecularScatteringPerM: [0, 0, 0],
        asymmetryG: 0.3,
        emissionWm3Sr: [0.4, 0.25, 0.1],
        ambientIrradianceWm2: [0.5, 0.5, 0.5],
      });
      const smokeMid = () => scene.addMedium({
        address: 'smoke-behind-glass',
        shape: { type: 'slab', fromM: 5, toM: 7 },
        refractiveIndex: 1,
        absorptionPerM: [0.1, 0.1, 0.1],
        scatteringPerM: [0.08, 0.14, 0.2],
        molecularScatteringPerM: [0, 0, 0],
        asymmetryG: 0.4,
        emissionWm3Sr: [0.05, 0.3, 0.6],
        ambientIrradianceWm2: [0.4, 0.4, 0.4],
      });
      const steps = reversed ? [smokeMid, paneB, paneA, smokeFront] : [smokeFront, paneA, smokeMid, paneB];
      for (const fn of steps) fn();
      return scene;
    };

    const fwd = runNativeClear(buildScene(false));
    const rev = runNativeClear(buildScene(true));
    const noVol = runNativeClear(buildScene(false, false));

    const center = (3 * 7 + 3) * 3;
    for (let c = 0; c < 3; c++) {
      expect(fwd.radianceWm2Sr[center + c]).toBeCloseTo(rev.radianceWm2Sr[center + c]!, 5);
    }
    expect(fwd.radianceWm2Sr[center + 1]!).toBeGreaterThan(fwd.radianceWm2Sr[center + 2]!);
    expect(fwd.radianceWm2Sr[center]!).toBeGreaterThan(noVol.radianceWm2Sr[center]!);
    expect(fwd.samples[3 * 7 + 3]!).toBeGreaterThan(0);
  });

  it('renders Snell window, total internal reflection, and caustics on the bed in shipping WGSL', () => {
    const buildUnderwater = (withCaustics: boolean, debugView?: 'refraction') => {
      const scene = new ClearScene({ width: 9, height: 9, focalPx: 3 }, visibleBands, channels);
      scene.passes = { ...DEFAULT_CLEAR_PASSES, caustics: withCaustics };
      if (debugView) scene.viewMode = debugView;
      const waterOpt = liquidOpticsInBands(
        LIQUID_RECORDS.water,
        { chlorophyllMgM3: 0.12, cdomPerM: 0.01, siltGM3: 0.02, chalkPerM: 0 },
        visibleBands,
      );
      const waveIdx = scene.addWave({
        harmonics: [
          { dirX: 1, dirY: 0.2, wavenumberPerM: 3.1, amplitudeM: 0.05, phaseRad: 0.4, steepness: 0.25 },
          { dirX: -0.4, dirY: 0.9, wavenumberPerM: 5.2, amplitudeM: 0.03, phaseRad: 1.1, steepness: 0.2 },
        ],
        subpixelSlopeVar: 0.002,
        microRippleAmp: 0,
        microRippleScaleM: 0.4,
        foamThreshold: 0,
        foamAlbedo: [0.9, 0.92, 0.94],
        meniscusHeightM: 0.004,
        seed: 7,
      });
      scene.sky = {
        up: [0, -1, 0],
        zenithWm2Sr: [18, 28, 45],
        horizonWm2Sr: [26, 34, 46],
        groundWm2Sr: [1, 2, 3],
        sunDir: [0.1, -0.96, 0.26],
        sunDiscRad: 0.012,
        sunRadianceWm2Sr: [8000, 7800, 7200],
      };
      const waterMedIdx = scene.addMedium({
        address: 'lake-water',
        shape: { type: 'half-space', normal: [0, -1, 0], offsetM: 2.0, waveIndex: waveIdx },
        refractiveIndex: waterOpt.refractiveIndex,
        absorptionPerM: waterOpt.absorptionPerM,
        scatteringPerM: waterOpt.particulateScatteringPerM,
        molecularScatteringPerM: waterOpt.molecularScatteringPerM,
        asymmetryG: 0.85,
        emissionWm3Sr: [0, 0, 0],
        ambientIrradianceWm2: [4, 7, 10],
        causticWaveIndex: waveIdx,
        causticPlaneOffsetM: 2.0,
      });
      scene.addSurface({
        address: 'water-surface',
        shape: { type: 'quad', originM: [0, -2.0, 0], uAxis: [1, 0, 0], vAxis: [0, 0, 1], halfUM: 40, halfVM: 40, waveIndex: waveIdx },
        optical: {
          refractiveIndex: waterOpt.refractiveIndex,
          absorptionPerM: waterOpt.absorptionPerM,
          scatteringPerM: [0, 0, 0],
          asymmetryG: 0,
          thicknessM: 0,
          roughness: 0.01,
          albedo: [0, 0, 0],
          metallic: [0, 0, 0],
          emissionWm2Sr: [0, 0, 0],
          doubleSided: true,
          dielectricBoundary: true,
          subsurfaceScaleM: 0,
        },
        interiorMediumIndex: waterMedIdx,
        exteriorMediumIndex: -1,
      });
      const sand = valueOf(opticalRecordFromSubstance('beach sand', visibleBands, { roughness: 0.8 }));
      scene.addSurface({
        address: 'lake-bed',
        shape: { type: 'quad', originM: [0, 1.5, 4], uAxis: [1, 0, 0], vAxis: [0, 0, -1], halfUM: 40, halfVM: 40 },
        optical: sand,
      });
      return scene;
    };

    const gpuC = runNativeClear(buildUnderwater(true));
    const gpuNoC = runNativeClear(buildUnderwater(false));
    const gpuRefr = runNativeClear(buildUnderwater(true, 'refraction'));

    const snellPx = (0 * 9 + 4) * 3;
    const tirPx = (3 * 9 + 4) * 3;
    const bedPx = (7 * 9 + 4) * 3;

    expect(gpuC.radianceWm2Sr[snellPx + 2]!).toBeGreaterThan(gpuC.radianceWm2Sr[tirPx + 2]! * 1.5);
    expect(gpuC.radianceWm2Sr[bedPx + 1]!).toBeGreaterThan(gpuC.radianceWm2Sr[bedPx]!);
    expect(gpuRefr.radianceWm2Sr[tirPx]!).toBeGreaterThan(4.0);
    let bedDiff = 0;
    for (let x = 0; x < 9; x++) {
      const o = (7 * 9 + x) * 3;
      bedDiff += Math.abs(gpuC.radianceWm2Sr[o + 1]! - gpuNoC.radianceWm2Sr[o + 1]!);
    }
    expect(bedDiff).toBeGreaterThan(0.01);
  });

  it('lights thin leaves from behind, bends a star through a coated visor, and warms translucent wax in shipping WGSL', () => {
    const buildLeaf = (twoSided: boolean) => {
      const scene = new ClearScene({ width: 5, height: 5, focalPx: 10 }, visibleBands, channels);
      scene.passes = { ...DEFAULT_CLEAR_PASSES, twoSided };
      scene.light.addLamp({ address: 'back-sun', direction: [0, 0, 1], irradianceWm2: [80, 90, 85] });
      const leafOpt = valueOf(opticalRecordFromSubstance('oak leaf', visibleBands, { thicknessM: 2e-4, doubleSided: true }));
      scene.addSurface({
        address: 'backlit-leaf',
        shape: { type: 'quad', originM: [0, 0, 2], uAxis: [1, 0, 0], vAxis: [0, 1, 0], halfUM: 2, halfVM: 2 },
        optical: leafOpt,
      });
      return scene;
    };
    const leafOn = runNativeClear(buildLeaf(true));
    const leafOff = runNativeClear(buildLeaf(false));
    const mid = (2 * 5 + 2) * 3;
    expect(leafOn.radianceWm2Sr[mid + 1]!).toBeGreaterThan(leafOn.radianceWm2Sr[mid]!);
    expect(leafOn.radianceWm2Sr[mid + 1]!).toBeGreaterThan(leafOn.radianceWm2Sr[mid + 2]!);
    expect(leafOff.radianceWm2Sr[mid + 1]!).toBe(0);

    const buildWax = (subsurface: boolean) => {
      const scene = new ClearScene({ width: 5, height: 5, focalPx: 12 }, visibleBands, channels);
      scene.passes = { ...DEFAULT_CLEAR_PASSES, subsurface };
      scene.light.addLamp({ address: 'rim-sun', direction: [0, 0, 1], irradianceWm2: [120, 120, 120] });
      const waxOpt: ClearOpticalRecord = {
        refractiveIndex: 1.44,
        absorptionPerM: [8, 45, 130],
        scatteringPerM: [260, 260, 260],
        asymmetryG: 0.72,
        thicknessM: 0.04,
        roughness: 0.35,
        albedo: [0.6, 0.55, 0.45],
        metallic: [0, 0, 0],
        emissionWm2Sr: [0, 0, 0],
        doubleSided: false,
        dielectricBoundary: false,
        subsurfaceScaleM: 0.06,
      };
      scene.addSurface({
        address: 'wax-orb',
        shape: { type: 'sphere', centreM: [0, 0, 2], radiusM: 0.45 },
        optical: waxOpt,
      });
      return scene;
    };
    const waxOn = runNativeClear(buildWax(true));
    const waxOff = runNativeClear(buildWax(false));
    expect(waxOn.radianceWm2Sr[mid]!).toBeGreaterThan(waxOn.radianceWm2Sr[mid + 2]! * 2);
    expect(waxOn.radianceWm2Sr[mid]!).toBeGreaterThan(waxOff.radianceWm2Sr[mid]!);

    const buildVisor = (refraction: boolean, debugView?: 'refraction') => {
      const scene = new ClearScene({ width: 9, height: 9, focalPx: 18 }, visibleBands, channels);
      scene.passes = { ...DEFAULT_CLEAR_PASSES, refraction };
      if (debugView) scene.viewMode = debugView;
      scene.light.add({
        kind: 'point',
        address: 'star-behind-visor',
        centreM: [0.15, 0, 50],
        radiusM: 0.6,
        irradianceWm2: [40, 42, 46],
      });
      scene.addSurface({
        address: 'curved-visor',
        shape: { type: 'sphere', centreM: [0, 0, 0.05], radiusM: 0.38, capAxis: [0, 0, 1], capMinCos: 0.25, shellThicknessM: 0.025 },
        optical: {
          refractiveIndex: 1.58,
          absorptionPerM: [8, 22, 68],
          scatteringPerM: [0, 0, 0],
          asymmetryG: 0,
          thicknessM: 0.025,
          roughness: 0.015,
          albedo: [0, 0, 0],
          metallic: [0, 0, 0],
          emissionWm2Sr: [0, 0, 0],
          doubleSided: true,
          dielectricBoundary: false,
          subsurfaceScaleM: 0,
          film: { refractiveIndex: 1.55, extinctionK: 1.2, thicknessUm: 0.16, absorptionPerM: [5, 20, 60], poreWetness: 0 },
        },
      });
      return scene;
    };
    const visorOn = runNativeClear(buildVisor(true));
    const visorRefrView = runNativeClear(buildVisor(true, 'refraction'));
    const visorNoRefrView = runNativeClear(buildVisor(false, 'refraction'));
    let maxRefr = 0;
    let bendOn = 0;
    let bendOff = 0;
    for (let i = 0; i < 81; i++) {
      maxRefr = Math.max(maxRefr, visorOn.radianceWm2Sr[3 * i]!);
      bendOn += visorRefrView.radianceWm2Sr[3 * i + 2]!;
      bendOff += visorNoRefrView.radianceWm2Sr[3 * i + 2]!;
    }
    expect(maxRefr).toBeGreaterThan(0.1);
    expect(bendOn).toBeGreaterThan(1.0);
    expect(bendOff).toBe(0);
  });

  it('splits a half-below waterline view cleanly into air, meniscus, and underwater media', () => {
    const scene = new ClearScene({ width: 5, height: 9, focalPx: 9 }, visibleBands, channels);
    scene.waterlineRadiusM = 0.08;
    const waveIdx = scene.addWave({
      harmonics: [{ dirX: 1, dirY: 0, wavenumberPerM: 2, amplitudeM: 0.002, phaseRad: 0, steepness: 0 }],
      subpixelSlopeVar: 0.001,
      microRippleAmp: 0,
      microRippleScaleM: 0.2,
      foamThreshold: 0,
      foamAlbedo: [0.9, 0.9, 0.9],
      meniscusHeightM: 0.004,
      seed: 1,
    });
    scene.sky = {
      up: [0, -1, 0],
      zenithWm2Sr: [20, 30, 50],
      horizonWm2Sr: [30, 38, 52],
      groundWm2Sr: [2, 3, 4],
      sunDir: [0, -0.8, 0.6],
      sunDiscRad: 0.01,
      sunRadianceWm2Sr: [4000, 3900, 3600],
    };
    scene.addMedium({
      address: 'water-body',
      shape: { type: 'half-space', normal: [0, -1, 0], offsetM: 0, waveIndex: waveIdx },
      refractiveIndex: 1.338,
      absorptionPerM: [0.35, 0.07, 0.02],
      scatteringPerM: [0.02, 0.03, 0.04],
      molecularScatteringPerM: [0.001, 0.002, 0.004],
      asymmetryG: 0.8,
      emissionWm3Sr: [0, 0, 0],
      ambientIrradianceWm2: [4, 8, 12],
    });
    const gpu = runNativeClear(scene);
    const topPx = (0 * 5 + 2) * 3;
    const botPx = (8 * 5 + 2) * 3;
    expect(gpu.radianceWm2Sr[topPx]!).toBeGreaterThan(gpu.radianceWm2Sr[botPx]! * 2);
  });
});

describe('ClearPass GPU scheduling, packing limits, and clear plug tools', () => {
  it('enforces storage limits cleanly and slices tiles across multiple GPU compute submissions', async () => {
    const scene = new ClearScene({ width: 32, height: 32, focalPx: 32 }, visibleBands, channels);
    const tooSmall = packClearScene(scene, 1024);
    expect(tooSmall.ok).toBe(false);

    const dispatch = vi.fn();
    const copyBufferToBuffer = vi.fn();
    const writeBuffer = vi.fn();
    const passEnc = { setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: dispatch, end: vi.fn() };
    const encoder = { beginComputePass: vi.fn(() => passEnc), copyBufferToBuffer } as unknown as GPUCommandEncoder;
    const device = {
      limits: { maxBufferSize: 128 << 20, maxStorageBufferBindingSize: 128 << 20 },
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createComputePipelineAsync: vi.fn(async () => ({})),
      createBuffer: vi.fn(({ size }: GPUBufferDescriptor) => ({
        size,
        destroy: vi.fn(),
        mapAsync: async () => {},
        unmap: vi.fn(),
        getMappedRange: () => new Uint32Array([400, 12, 50, 200, 30, 20, 10, 1024]).buffer,
      })),
      createBindGroup: vi.fn(() => ({})),
      queue: { writeBuffer },
    } as unknown as GPUDevice;
    vi.stubGlobal('GPUShaderStage', { COMPUTE: 4 });
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8, MAP_READ: 16 });
    vi.stubGlobal('GPUMapMode', { READ: 1 });

    const opened = await openClearPass(device);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const pass = opened.value;
    const begun = pass.beginScene(scene, 8);
    expect(begun.ok).toBe(true);
    expect(pass.waiting).toBe(true);
    const slice = pass.encodeSlice(encoder);
    expect(slice.ok && slice.value.finished).toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(copyBufferToBuffer).toHaveBeenCalledTimes(1);
    pass.submitted();
    await Promise.resolve();
    expect(pass.workStats().interfaceCrossings).toBe(50);
    expect(pass.target?.width).toBe(32);
    pass.destroy();
  });

  it('answers clear verb commands with units and keeps overlay idle when off', async () => {
    const take = facesFor(plugs, { seed: 1, how: NONE })(clearPlug);
    const slab = await measureClear({ args: ['slab', '1.52', '0.004', '35'], flags: {}, address: null, moment: 0n, take });
    expect(slab.ok).toBe(true);
    if (slab.ok) expect((slab.value as { units: { thicknessM: string } }).units.thicknessM).toBe('m');

    const water = await measureClear({ args: ['water', '5', '0.2', '0.1'], flags: {}, address: null, moment: 0n, take });
    expect(water.ok).toBe(true);

    const sheet = await measureClear({ args: ['sheet', 'oak leaf', '0.0002'], flags: {}, address: null, moment: 0n, take });
    expect(sheet.ok).toBe(true);

    const ice = await measureClear({ args: ['ice', '0.5', '20'], flags: {}, address: null, moment: 0n, take });
    expect(ice.ok).toBe(true);

    const doc = await checkClear({ address: null, moment: 0n }, take);
    expect(doc?.state).toBe('healthy');
    expect(clearFields[0]!.id).toBe('ground.clearTransmission');

    const overlay = openClearOverlay({ seed: 1, how: NONE, take, cause: () => 0, wake: () => {} });
    overlay.begin!({ debug: {} } as never);
    expect(overlay.levels({} as never)).toEqual({});
    overlay.begin!({ debug: { system: 'clear/order' } } as never);
    expect(Object.keys(overlay.levels({} as never))).toEqual(['clear']);
  });
});
