import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { barePage, places, read } from '../../../../../../tools/checks/rules.mjs';
import { slopCounts } from '../../../../../../tools/checks/slop/index.mjs';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { builtInInstrumentRecords, LENS_DESIGNS } from '../../../../../../src/engine/render/camera/capture/presets';
import { GLARE_FLAG, packGlareParams } from '../../../../../../src/engine/render/camera/picture-layout';
import { runCameraWgslChain } from '../wgsl-chain-run';

const ROOT = resolve(process.cwd());

const OWNED_FILES = [
  'src/engine/render/camera/capture/diffraction.ts',
  'src/engine/render/camera/capture/flare.ts',
  'src/engine/render/camera/capture/flash.ts',
  'src/engine/render/camera/capture/focus.ts',
  'src/engine/render/camera/capture/input.ts',
  'src/engine/render/camera/capture/lenses.ts',
  'src/engine/render/camera/capture/meter.ts',
  'src/engine/render/camera/capture/motion.ts',
  'src/engine/render/camera/capture/press-records.ts',
  'src/engine/render/camera/capture/presets.ts',
  'src/engine/render/camera/capture/records.ts',
  'src/engine/render/camera/capture/sensor-sources.ts',
  'src/engine/render/camera/telescope/optics/apply.ts',
  'src/engine/render/camera/lens/coating.ts',
  'src/engine/render/camera/lens/eye/inspect.ts',
  'src/engine/render/camera/lens/eye/kernel.gpu.ts',
  'src/engine/render/camera/lens/eye/lashes.ts',
  'src/engine/render/camera/lens/eye/margins.ts',
  'src/engine/render/camera/lens/eye/motion.ts',
  'src/engine/render/camera/lens/eye/pack.ts',
  'src/engine/render/camera/lens/eye/record.ts',
  'src/engine/render/camera/lens/eye/sight.gpu.ts',
  'src/engine/render/camera/lens/eye/shaders.ts',
  'src/engine/render/camera/lens/eye/skin.ts',
  'src/engine/render/camera/lens/eye/vision.ts',
  'src/engine/render/camera/lens/passes.gpu.ts',
  'src/engine/render/camera/lens/transform.gpu.ts',
  'src/engine/render/camera/lens/ghost-trace.ts',
  'src/engine/render/camera/lens/gpu-pack.ts',
  'src/engine/render/camera/lens/iris.ts',
  'src/engine/render/camera/lens/paraxial.ts',
  'src/engine/render/camera/lens/prescription.ts',
  'src/engine/render/camera/lens/raytrace.ts',
  'src/engine/render/camera/lens/starburst.ts',
  'src/engine/render/camera/lens/tables.ts',
  'src/engine/render/camera/lens/wave.ts',
  'src/engine/render/camera/shaders/bokeh.wgsl',
  'src/engine/render/camera/shaders/fft-convolve.wgsl',
  'src/engine/render/camera/shaders/glare.wgsl',
  'src/engine/render/camera/hosts.gpu.ts',
  'src/engine/render/camera/picture-chain.gpu.ts',
  'src/engine/render/camera/picture-layout.ts',
  'src/engine/render/camera/plug.ts',
  'src/engine/render/camera/verb.ts',
  'src/engine/render/camera/graph/record.ts',
  'src/engine/render/film/host.gpu.ts',
  'src/engine/render/film/layout.ts',
  'src/engine/render/film/record.ts',
  'src/engine/render/frame/picture-hosts.ts',
  'src/observe/field.ts',
  'src/observe/gives.ts',
  'src/observe/instruments.ts',
  'src/observe/planner.ts',
  'src/observe/plug.ts',
  'src/observe/scene.ts',
  'src/observe/verb.ts',
  'src/observe/weather.ts',
] as const;

describe('true-picture architectural rules, bare imports and three-cause optical separation', () => {
  it('passes every repository rule and slop check on all new camera and observe files, and catches planted faults', () => {
    const files = read(ROOT);
    const bare = barePage(files);
    const ownedSet = new Set<string>(OWNED_FILES);
    const bareFaults = bare.violations.filter(v => ownedSet.has(v.file));
    expect(bareFaults).toEqual([]);

    const ownedMap = new Map<string, string>(OWNED_FILES.map(f => [f, readFileSync(resolve(ROOT, f), 'utf8')]));
    const scopedFiles = new Map(ownedMap);
    for (const extra of ['src/core/result.ts', 'src/session/plug/cards.ts', 'src/session/plug/contract.ts']) {
      if (files.has(extra)) scopedFiles.set(extra, files.get(extra)!);
    }
    for (const [path, text] of files) if (path.endsWith('.wgsl') || path === 'src/engine/render/camera/lens/defocus.gpu.ts') scopedFiles.set(path, text);
    const allPlaces = places(scopedFiles, bare, scopedFiles).filter(p => ownedSet.has(p.file));
    expect(allPlaces).toEqual([]);

    const { found } = slopCounts(ownedMap);
    expect(found).toEqual([]);

    const plantedBare = new Map(files);
    plantedBare.set(
      'src/engine/render/camera/plug.ts',
      `${files.get('src/engine/render/camera/plug.ts')!}\nimport '../film/record';\n`,
    );
    expect(barePage(plantedBare).violations.some(v => v.file === 'src/engine/render/camera/plug.ts' && v.rule === 'bare')).toBe(true);

    const plantedSlop = new Map<string, string>([
      ['src/engine/render/camera/capture/planted.ts', '// Plain narration comment.\nexport const breadth = measure();\n'],
    ]);
    expect(slopCounts(plantedSlop).found.map(p => p.rule)).toContain('comment-out');
  });

  it('keeps telescope spikes, blade starburst and lens ghosts strictly separated by physical cause and off on an ideal lens (WGSL)', () => {
    const width = 24, height = 24;
    const radiance = new Float32Array(width * height * 3).fill(0.01);
    const pxSr = (1.0 * Math.PI / 648000) ** 2;
    const points = [{ xPx: 7, yPx: 8, fluxByBand: [5000 * pxSr, 5000 * pxSr, 5000 * pxSr], depthM: Infinity }];
    const scene = { width, height, bands: DEFAULT_VISIBLE_BANDS, radiance, points, pixelScaleArcsec: 1.0, seed: 13 };
    const ideal = builtInInstrumentRecords().ideal!;
    const glareOpts = {
      width,
      height,
      stride: 32,
      pixelScaleArcsec: 1.0,
      meanRgb: [1, 1, 1] as const,
      sources: [{ xPx: 7, yPx: 8, depthM: Infinity, fluxRgb: [5000, 5000, 5000] as const }],
      bands: DEFAULT_VISIBLE_BANDS,
      seed: 13,
    };

    const idealRec = {
      ...ideal,
      lens: LENS_DESIGNS.ideal!,
      focus: { focusDistanceM: Infinity, fNumber: 16 },
      exposure: { ...ideal.exposure, fNumber: 16 },
    };
    const idealGlare = packGlareParams(idealRec, {}, { ...glareOpts, fNumber: 16 });
    const idealFlags = new Uint32Array(idealGlare.paramsBuffer, 0, 4)[3]!;
    expect(idealFlags).toBe(0);
    expect(idealGlare.active).toBe(false);
    const idealRun = runCameraWgslChain(scene, idealRec, {}, 1);
    expect(idealRun.telescopeSpikeEnergy).toBe(0);

    const telescopeRec = {
      ...ideal,
      lens: LENS_DESIGNS.ideal!,
      pupil: {
        apertureDiameterM: 0.2,
        focalLengthM: 1.0,
        apertureShape: 'circular' as const,
        centralObstructionRatio: 0.25,
        spiderVanes: [{ angleDeg: 0, widthFrac: 0.02 }, { angleDeg: 90, widthFrac: 0.02 }],
        mirrorPadCount: 0,
        wavefrontRmsNm: 40,
        seeingFwhmArcsec: 0,
        aureoleEnergyFrac: 0,
        aureoleCorePx: 2,
        aureoleBeta: 2.45,
        filterFracBandwidth: 0.2,
      },
    };
    const telescopeGlare = packGlareParams(telescopeRec, {}, { ...glareOpts, fNumber: 2.8 });
    expect(new Uint32Array(telescopeGlare.paramsBuffer, 0, 4)[3]).toBe(0);
    const telescopeRun = runCameraWgslChain(scene, telescopeRec, {}, 1);
    expect(telescopeRun.telescopeSpikeEnergy).toBeGreaterThan(0);

    const starburstRec = {
      ...ideal,
      lens: { ...LENS_DESIGNS.ideal!, blades: { count: 7, curvature: 0.1, turnDeg: 0 } },
      focus: { focusDistanceM: Infinity, fNumber: 11 },
      exposure: { ...ideal.exposure, fNumber: 11 },
    };
    const starburstGlare = packGlareParams(starburstRec, {}, { ...glareOpts, fNumber: 11 });
    expect(new Uint32Array(starburstGlare.paramsBuffer, 0, 4)[3]).toBe(GLARE_FLAG.starburst);
    const starburstRun = runCameraWgslChain(scene, starburstRec, {}, 1);
    expect(starburstRun.telescopeSpikeEnergy).toBe(0);
    expect(starburstRun.afterOptics[(12 * starburstRun.stride + 7) * 4]!).toBeGreaterThan(idealRun.afterOptics[(12 * idealRun.stride + 7) * 4]!);

    const flareRec = {
      ...ideal,
      lens: { ...LENS_DESIGNS['double-gauss-50']!, blades: undefined },
      focus: { focusDistanceM: Infinity, fNumber: 1.8 },
      exposure: { ...ideal.exposure, fNumber: 1.8 },
    };
    const flareGlare = packGlareParams(flareRec, {}, { ...glareOpts, fNumber: 1.8 });
    expect(new Uint32Array(flareGlare.paramsBuffer, 0, 4)[3]).toBe(GLARE_FLAG.ghosts);
    const wholeSensor = { ...scene, pixelScaleArcsec: 4500, points: points.map(p => ({ ...p, fluxByBand: p.fluxByBand.map(flux => flux * 4500 ** 2) })) };
    const flareRun = runCameraWgslChain(wholeSensor, flareRec, {}, 1);
    const plainRun = runCameraWgslChain(wholeSensor, idealRec, {}, 1);
    expect(flareRun.telescopeSpikeEnergy).toBe(0);
    let maxGhostDelta = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 12; x < width; x++) {
        const d = flareRun.afterOptics[(y * flareRun.stride + x) * 4]! - plainRun.afterOptics[(y * plainRun.stride + x) * 4]!;
        if (d > maxGhostDelta) maxGhostDelta = d;
      }
    }
    expect(maxGhostDelta).toBeGreaterThan(0);
  });
});
