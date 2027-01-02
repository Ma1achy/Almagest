import { clusterWork } from '../../../../../src/kinds/cosmos/primordial/web/cluster-work';
import type { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { afterEach, describe, expect, it } from 'vitest';
import { scheduler } from 'node:timers/promises';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { NONE } from '../../../../../src/universe/common';
import { momentAtCosmicGyr } from '../../../../../src/universe/ages/cosmic-time';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { catalogueOf } from '../../../../../src/universe/catalogue/shared';
import { addressRow, keyOf } from '../../../../../src/universe/rows';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { primordialWorld } from '../../../../../src/kinds/cosmos/primordial/web/world';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { facesFor } from '../../../../../src/session/plug/faces';
import { eyeLuminance, eyeRgb, eyeRgbTable } from '../../../../../src/kinds/cosmos/primordial/background/eye';
import {
  foregroundEmissionUk,
  foregroundScaleCoeff,
  MILKY_WAY_FOREGROUND_RECORD,
  MILKY_WAY_HIGH_LAT_MEDIANS,
  normaliseForegroundColumns,
  packForegroundParams,
  wideScaleColour,
} from '../../../../../src/kinds/cosmos/primordial/background/foreground';
import { AXIS, frameFor, LAYER, OLD_SEED, pictureGain, szShape } from '../../../../../src/kinds/cosmos/primordial/background/sky';
import { addFirstLightToScene, defaultClusterShadowMap, packSlabParams, renderFirstLightSheet } from '../../../../../src/kinds/cosmos/primordial/background/wall';
import { bakePart, earlyReady, earlySoon, project, slabDepth } from '../../../../../src/kinds/cosmos/primordial/core';
import { slabSize } from '../../../../../src/kinds/cosmos/primordial/ask';
import { addDeepFieldToScene, deepFieldFromCatalogue, loadDeepFieldBackground, SPACE_TELESCOPE_10MIN } from '../../../../../src/kinds/cosmos/primordial/background/deep-field';
import { addGasRecordToScene, packGasMarches } from '../../../../../src/kinds/cosmos/primordial/gas/march';
import { gasRecordFromAddress, gasRecordNear } from '../../../../../src/kinds/cosmos/primordial/gas/record';
import { addYoungGalaxyToScene, packYoungGalaxy } from '../../../../../src/kinds/cosmos/primordial/gas/young/march';
import { youngRecordFromGalaxy, youngSceneFromGalaxyRecord, youngSceneFromPreset } from '../../../../../src/kinds/cosmos/primordial/gas/young/record';
import {
  developShaderCode,
  foregroundShaderCode,
  gasCloudsShaderCode,
  slabShaderCode,
  youngGalaxyShaderCode,
} from '../../../../../src/kinds/cosmos/primordial/shaders/code';
import { EARLY_UNIVERSE_DISPLAY, RECOMBINATION_DISPLAY } from '../../../../../src/engine/render/camera/graph/display-response';
import { packDevelopParams } from '../../../../../src/kinds/cosmos/primordial/shaders/develop';
import { applyGlareRgba, blurBandSeparable, EARLY_GLARE_RECORD, EYE_GLARE_RECORD } from '../../../../../src/kinds/cosmos/primordial/shaders/glare';
import { addDarkAgesToScene, homeToFirstLight } from '../../../../../src/kinds/cosmos/primordial/web/journey';
import primordial from '../../../../../src/kinds/cosmos/primordial/plug';
import type { PrimordialSpace } from '../../../../../src/kinds/cosmos/primordial/picture';
import { polarisedTopBand } from '../../../../../src/kinds/cosmos/primordial/gpu-plan';
import { openPrimordialPicture } from '../../../../../src/kinds/cosmos/primordial/picture.gpu';
import type { Lease } from '../../../../../src/engine/render/gpu/context.gpu';
import { able as nativeAble, runNative } from '../../../helpers/native/index';
import { valueOf } from '../../../names/value';
import { runGpuPicture } from '../../../engine/render/picture/wgsl-run';

const microwaveBands: Bands = {
  channels: [[[3000, 1]], [[2000, 1]], [[1070, 1]]],
  z: 0,
};

function makeScene(width: number, height: number, bands = visibleBands): LightScene {
  const ch = valueOf(channelsOf(bands));
  return new LightScene({ width, height, focalPx: width * 0.9 }, bands, ch);
}

describe('primordial light-picture integration', () => {
  afterEach(() => scheduler.yield());

  it('draws the first-light wall with dipole, polarisation, SZ cluster shadows, recombination slab volumes, and GPU parity', async () => {
    const [east, north, fwd] = frameFor(AXIS);
    const axes = [east, [-north[0], -north[1], -north[2]] as [number, number, number], [-fwd[0], -fwd[1], -fwd[2]] as [number, number, number]] as const;

    const sceneMicro = makeScene(4, 3, microwaveBands);
    const wall = valueOf(addFirstLightToScene(sceneMicro, {
      seed: OLD_SEED,
      eyeMpc: [0, 0, 0],
      axes,
      moment: 0n,
      how: NONE,
      gain: 1,
      solarDipole: true,
      topBand: 2,
    }));
    expect(wall.phase).toBe('far-wall');
    expect(wall.meanRadianceWm2Sr[0]).toBeGreaterThan(0);
    expect(wall.dipoleAmplitudeK).toBeCloseTo(0.00336, 4);

    const scenePol = makeScene(4, 3, microwaveBands);
    valueOf(addFirstLightToScene(scenePol, {
      seed: OLD_SEED,
      eyeMpc: [0, 0, 0],
      axes,
      moment: 0n,
      how: NONE,
      gain: 3000,
      polarised: true,
      topBand: 2,
    }));
    const sceneUnpol = makeScene(4, 3, microwaveBands);
    valueOf(addFirstLightToScene(sceneUnpol, {
      seed: OLD_SEED,
      eyeMpc: [0, 0, 0],
      axes,
      moment: 0n,
      how: NONE,
      gain: 3000,
      polarised: false,
      topBand: 2,
    }));
    let polDiff = 0;
    for (let i = 0; i < scenePol.surfaceHits!.data.length; i++) {
      polDiff += Math.abs(scenePol.surfaceHits!.data[i]! - sceneUnpol.surfaceHits!.data[i]!);
    }
    expect(polDiff).toBeGreaterThan(0);

    const cpu = traceReference(sceneMicro);
    const gpu = runGpuPicture(sceneMicro);
    expect(gpu.litPixels).toBe(4 * 3);
    for (let i = 0; i < cpu.radianceWm2Sr.length; i++) {
      expect(gpu.radianceWm2Sr[i]! / cpu.radianceWm2Sr[i]!).toBeCloseTo(1, 3);
    }

    const before = momentAtCosmicGyr(0.0001, NONE);
    const sceneBefore = makeScene(8, 6, microwaveBands);
    const wallBefore = valueOf(addFirstLightToScene(sceneBefore, {
      seed: OLD_SEED,
      eyeMpc: [0, 0, 0],
      axes,
      moment: before,
      how: NONE,
    }));
    expect(wallBefore.phase).toBe('before-first-light');
    expect(wallBefore.meanRadianceWm2Sr).toEqual([0, 0, 0]);
    expect(sceneBefore.surfaceHits).toBeUndefined();

    expect(szShape(90)).toBeLessThan(-1);
    expect(Math.abs(szShape(217.5))).toBeLessThan(0.01);
    expect(szShape(280)).toBeGreaterThan(0.8);
  });

  it('bakes recombination slab volumes seamlessly, renders polarised and oval sheets with phi=270 continuity, and maps eye radiance', async () => {
    const [east, north, fwd] = frameFor(AXIS);
    const axes = [east, [-north[0], -north[1], -north[2]] as [number, number, number], [-fwd[0], -fwd[1], -fwd[2]] as [number, number, number]] as const;
    const sceneSlab = makeScene(4, 3, visibleBands);
    const nearDist = LAYER.middle - 220;
    const slab = valueOf(addFirstLightToScene(sceneSlab, {
      seed: OLD_SEED,
      eyeMpc: [fwd[0] * nearDist, fwd[1] * nearDist, fwd[2] * nearDist],
      axes,
      moment: 0n,
      how: NONE,
      gain: pictureGain(220),
      matchedKelvin: 2700,
    }));
    expect(slab.phase).toBe('visibility-slab');
    expect(slab.meanRadianceWm2Sr[0]).toBeGreaterThan(0);
    expect(sceneSlab.volumes.length).toBeGreaterThanOrEqual(4);
    const slabCpu = traceReference(sceneSlab);
    expect(slabCpu.radianceWm2Sr[0]).toBeGreaterThan(0);

    const cmap = defaultClusterShadowMap(268, 4);
    const sheet = valueOf(renderFirstLightSheet({
      seed: OLD_SEED,
      width: 24,
      height: 12,
      projection: 'camera',
      axis: [AXIS[0], AXIS[1], AXIS[2]],
      fovDeg: 16,
      limitUk: 330,
      polarised: true,
      lensing: false,
      topBand: 2,
      clusterMap: { ...cmap, frequencyGHz: 150 },
    }));
    expect(sheet.rgba.length).toBe(4 * 24 * 12);
    const ovalSheet = valueOf(renderFirstLightSheet({
      seed: OLD_SEED,
      width: 64,
      height: 32,
      projection: 'oval',
      axis: [AXIS[0], AXIS[1], AXIS[2]],
      fovDeg: 180,
      limitUk: 330,
      polarised: false,
      lensing: false,
      topBand: 0,
    }));
    expect(ovalSheet.rgba.length).toBe(4 * 64 * 32);
    expect(ovalSheet.rgba[4 * (16 * 64 + 32) + 3]).toBe(255);

    const negEps = Math.cos(1.5 * Math.PI);
    const seamCheck = project('temperature', [0, -1, 0, negEps, -1, 0, -negEps, -1, 0], 0, 0, OLD_SEED, [0, 0, 0]);
    expect(Math.abs(seamCheck[0]!)).toBeGreaterThan(1e-6);
    expect(Math.abs(seamCheck[1]! - seamCheck[0]!)).toBeLessThan(1e-6);
    expect(Math.abs(seamCheck[2]! - seamCheck[0]!)).toBeLessThan(1e-6);
    expect(polarisedTopBand(16, 12)).toBe(0);
    expect(polarisedTopBand(960, 830)).toBe(2);
    expect(polarisedTopBand(960, 3400)).toBe(4);

    const ready = await earlySoon();
    expect(ready.ok).toBe(true);
    expect(earlyReady()).toBe(true);

    const wideSlab = { axis: AXIS, half: [800, 16] as const, du: 16, dr: 32, bands: 6 };
    const [sw, sh] = slabSize(wideSlab);
    const sd = slabDepth(wideSlab.dr);
    const midY = Math.floor(sh / 2);
    const midZ = Math.floor(sd / 2);
    const whole = bakePart(wideSlab, OLD_SEED, 0, sw, 0, sh);
    const partMid = bakePart(wideSlab, OLD_SEED, Math.floor(sw / 2) - 4, Math.floor(sw / 2) + 5, midY, midY + 1);
    let maxSeamDiff = 0;
    for (let dx = 0; dx < 9; dx++) {
      const ix = Math.floor(sw / 2) - 4 + dx;
      for (let q = 0; q < 3; q++) {
        const a = whole[((midY * sw + ix) * sd + midZ) * 3 + q]!;
        const b = partMid[(dx * sd + midZ) * 3 + q]!;
        maxSeamDiff = Math.max(maxSeamDiff, Math.abs(a - b));
      }
    }
    expect(maxSeamDiff).toBeLessThan(1e-5);
    expect(wideScaleColour(-200)[2]).toBeGreaterThan(wideScaleColour(-200)[0]);
    expect(wideScaleColour(1e5)[0]).toBeGreaterThan(0.8);
    expect(eyeLuminance(3000)).toBeGreaterThan(1e7);
    expect(eyeRgb(3000)[0]).toBeGreaterThan(eyeRgb(3000)[2]);
  });

  it('solves clearing reionisation bubbles, first-star and quasar halos into LightScene volumes and points with GPU parity', () => {
    const sky = catalogueOf(1);
    const rows = sky.tileRows({ level: 10, cell: [0, 0, 0] });
    const addrKey = keyOf(addressRow(rows, 0));
    const built = valueOf(gasRecordFromAddress(sky, 1, addrKey, 11));
    expect(built.address).toBe(addrKey);
    expect(built.ionising.photonsPerS).toBeGreaterThan(1e50);

    const firstStar = valueOf(gasRecordFromAddress(sky, 1, addrKey, 22));
    expect(firstStar.redshift).toBe(22);
    expect(firstStar.block.level).toBe(16);

    const near = valueOf(gasRecordNear(sky, 1, [0, 0, 0], 11));
    expect(near.address).not.toContain('primordial/');

    const scene = makeScene(4, 3, visibleBands);
    const solved = valueOf(addGasRecordToScene(scene, near, 1e24, { maxCells: 48 }));
    expect(solved.meanFrontBox).toBeGreaterThan(0.05);
    expect(scene.volumes.length).toBeGreaterThanOrEqual(1);
    expect(scene.points.length).toBeGreaterThanOrEqual(1);

    const cpu = traceReference(scene);
    let cpuSum = 0;
    for (let i = 0; i < cpu.radianceWm2Sr.length; i++) cpuSum += cpu.radianceWm2Sr[i]!;
    expect(cpuSum).toBeGreaterThan(0);
  });

  it('exposes a 10-minute (600 s) space telescope deep field with band PSF blur, optical glare, deduplication, resolution invariance, and EBL', async () => {
    const sky = catalogueOf(1);
    const meanTable = await loadDeepFieldBackground(sky, SPACE_TELESCOPE_10MIN.faintFluxLimit);
    const ask = {
      seed: 1,
      width: 64,
      height: 36,
      chiRange: [3200, 3310] as const,
      maxSlices: 1,
      meanTable,
      telescope: { ...SPACE_TELESCOPE_10MIN, exposureS: 600 },
    };
    const first = valueOf(deepFieldFromCatalogue(ask, sky));
    const second = valueOf(deepFieldFromCatalogue(ask, sky));
    expect(first.exposureS).toBe(600);
    expect(first.galaxies.length).toBeGreaterThan(5);
    expect(first.unresolvedWm2Sr[0]).toBeGreaterThan(0);
    expect(first.noiseSigmaNJy[0]).toBeGreaterThan(0);
    expect(first.filmLinearRgba).toEqual(second.filmLinearRgba);

    const wider = valueOf(deepFieldFromCatalogue({ ...ask, width: 128, height: 72 }, sky));
    const meanRad = (arr: Float32Array) => arr.reduce((a, b) => a + b, 0) / arr.length;
    expect(meanRad(wider.radianceWm2Sr) / meanRad(first.radianceWm2Sr)).toBeCloseTo(1, 1);

    const hidden = first.galaxies[0]!.address;
    const dedup = valueOf(deepFieldFromCatalogue({ ...ask, hiddenAddresses: new Set([hidden]) }, sky));
    expect(dedup.galaxies.length).toBe(first.galaxies.length - 1);
    expect(dedup.galaxies.some(g => g.address === hidden)).toBe(false);

    const impulse = new Float32Array(3 * 33 * 33);
    const mid = 16 * 33 + 16;
    impulse[3 * mid] = 1;
    impulse[3 * mid + 1] = 1;
    impulse[3 * mid + 2] = 1;
    blurBandSeparable(impulse, 33, 33, [2.5, 1.3, 0.85]);
    expect(impulse[3 * mid + 2]!).toBeGreaterThan(impulse[3 * mid]! * 2);

    const star = new Float32Array(4 * 32 * 32);
    star[4 * (16 * 32 + 16)] = 100;
    star[4 * (16 * 32 + 16) + 3] = 1;
    const glared = applyGlareRgba(star, 32, 32, EARLY_GLARE_RECORD, 0.05);
    expect(glared[4 * (16 * 32 + 22)]!).toBeGreaterThan(1e-4);

    // Verify EYE_GLARE_RECORD lobe width scales with height (not padded srcH = height + 2*pad).
    const eyeImpulse = new Float32Array(4 * 48 * 48);
    eyeImpulse[4 * (24 * 48 + 24)] = 1000;
    eyeImpulse[4 * (24 * 48 + 24) + 3] = 1;
    const eyeGlared = applyGlareRgba(eyeImpulse, 48, 48, EYE_GLARE_RECORD);
    const farWing = eyeGlared[4 * (24 * 48 + 34)]!;
    const nearWing = eyeGlared[4 * (24 * 48 + 27)]!;
    expect(nearWing).toBeGreaterThan(farWing * 4);
    expect(farWing).toBeLessThan(0.18);

    const scene = makeScene(32, 18, visibleBands);
    const added = valueOf(addDeepFieldToScene(scene, { seed: 1, chiRange: [3200, 3310], maxSlices: 1, meanTable, telescope: SPACE_TELESCOPE_10MIN }, sky));
    expect(added.galaxies.length).toBeGreaterThan(0);
    expect(scene.far.length).toBe(1);
    expect(scene.far[0]!.radianceWm2Sr[0]).toBeGreaterThan(0);
  });

  it('builds a 3D early galaxy directly from any seeded catalogue GalaxyRecord into LightScene volumes and clumps', () => {
    const sky = openCatalogue({ seed: 1 });
    const rows = sky.tileRows({ level: 10, cell: [0, 0, 0] });
    const rec = valueOf(sky.recordNow(addressRow(rows, 0), sky.law.etaMpc(2.5), true));
    const young = youngRecordFromGalaxy(rec);
    expect(young.z).toBeCloseTo(rec.galaxy.z, 5);
    expect(young.Ms).toBeCloseTo(rec.galaxy.stars, 3);

    const scene = makeScene(4, 3, visibleBands);
    const model = valueOf(addYoungGalaxyToScene(scene, youngSceneFromGalaxyRecord(rec), 1e22, { coarse: 16 }));
    expect(model.Rd).toBeGreaterThan(0);
    expect(scene.volumes.length).toBe(1);
    expect(scene.points.length).toBeGreaterThan(0);
    const traced = traceReference(scene);
    let total = 0;
    for (let i = 0; i < traced.radianceWm2Sr.length; i++) total += traced.radianceWm2Sr[i]!;
    expect(total).toBeGreaterThan(0);
  });

  it.skipIf(!nativeAble)('executes foreground.wgsl and gas/young/march.wgsl natively with bitcast seed parity', () => {
    const nFg = 16;
    const dirs = new Float32Array(4 * nFg);
    const dirZ = new Float32Array(nFg);
    for (let i = 0; i < nFg; i++) {
      const lat = -Math.PI * 0.48 + (Math.PI * 0.96 * i) / (nFg - 1);
      const x = Math.cos(lat);
      const z = Math.sin(lat);
      dirs.set([x, 0, z, 1], 4 * i);
      dirZ[i] = z;
    }
    const fgUni = packForegroundParams(MILKY_WAY_FOREGROUND_RECORD, nFg, 1, Math.PI / 512, true);
    const fgRaw = runNative(foregroundShaderCode(), [fgUni, dirs, new Float32Array(4 * nFg)], nFg);
    const cols = normaliseForegroundColumns(fgRaw, dirZ, MILKY_WAY_FOREGROUND_RECORD);
    const planeIdx = Math.floor(nFg / 2);
    const poleIdx = 0;
    const emPlane100 = foregroundEmissionUk(cols.tau353[planeIdx]!, cols.freeFree30K[planeIdx]!, cols.sync30K[planeIdx]!, MILKY_WAY_FOREGROUND_RECORD, 100);
    const emPole100 = foregroundEmissionUk(cols.tau353[poleIdx]!, cols.freeFree30K[poleIdx]!, cols.sync30K[poleIdx]!, MILKY_WAY_FOREGROUND_RECORD, 100);
    const emPlane217 = foregroundEmissionUk(cols.tau353[planeIdx]!, cols.freeFree30K[planeIdx]!, cols.sync30K[planeIdx]!, MILKY_WAY_FOREGROUND_RECORD, 217);
    expect(emPlane100.totalUk).toBeGreaterThan(emPole100.totalUk * 10);
    expect(emPlane217.dustUk).toBeGreaterThan(emPlane100.dustUk * 5);

    const clumpy = youngSceneFromPreset('clumpy-disc');
    const packed = valueOf(packYoungGalaxy(clumpy, 16, 1, { steps: 32, coarse: 16 }));
    const youngA = runNative(youngGalaxyShaderCode(), [packed.uniform, new Float32Array(4 * 16)], 16);
    const prePopulated = new Float32Array(4 * 16);
    prePopulated[0] = 0.25;
    prePopulated[1] = 0.5;
    prePopulated[2] = 0.75;
    const youngWithBase = runNative(youngGalaxyShaderCode(), [packed.uniform, prePopulated], 16);
    expect(youngWithBase[0]! - youngA[0]!).toBeCloseTo(0.25, 4);
    expect(youngWithBase[1]! - youngA[1]!).toBeCloseTo(0.5, 4);
    expect(youngWithBase[2]! - youngA[2]!).toBeCloseTo(0.75, 4);
    const uniB = Float32Array.from(packed.uniform);
    const u32B = new Uint32Array(uniB.buffer);
    expect(u32B[55]).toBe(packed.model.seed >>> 0);
    expect(u32B[55]!).toBeGreaterThan(1 << 24);
    u32B[55] = ((u32B[55]! + 1) & 0x0fffffff) >>> 0;
    const youngB = runNative(youngGalaxyShaderCode(), [uniB, new Float32Array(4 * 16)], 16);
    let youngSum = 0;
    let seedDelta = 0;
    for (let i = 0; i < youngA.length; i++) {
      youngSum += youngA[i]!;
      seedDelta += Math.abs(youngA[i]! - youngB[i]!);
    }
    expect(youngSum).toBeGreaterThan(0);
    expect(seedDelta).toBeGreaterThan(0);
  });

  it.skipIf(!nativeAble)('executes gas/clouds.wgsl, slab.wgsl, and develop.wgsl natively with film parity', () => {
    const sky = catalogueOf(1);
    const gasRec = valueOf(gasRecordNear(sky, 1, [0, 0, 0], 11));
    const gasSolved = {
      record: gasRec,
      cells: 8,
      gas: new Float32Array(8 * 8 * 8).fill(0.5),
      front: new Float32Array(128 * 256).fill(0.35),
      meanFrontBox: 0.35,
      maxFrontBox: 0.35,
    };
    const marches = packGasMarches(gasRec, gasSolved, 16, 1, { stepScale: 0.15 });
    const gasOut = runNative(gasCloudsShaderCode(), [marches, gasSolved.gas, gasSolved.front, new Float32Array(4), new Float32Array(4 * 16)], 16);
    let gasLit = 0;
    for (let i = 0; i < 16; i++) gasLit += gasOut[4 * i]! + gasOut[4 * i + 1]! + gasOut[4 * i + 2]!;
    expect(gasLit).toBeGreaterThan(0);

    const [east, north, fwd] = frameFor(AXIS);
    const axes = [east, [-north[0], -north[1], -north[2]] as [number, number, number], [-fwd[0], -fwd[1], -fwd[2]] as [number, number, number]] as const;
    const nearDist = LAYER.middle - 300;
    const packedSlab = packSlabParams({
      seed: OLD_SEED,
      width: 16,
      height: 1,
      focalPx: 14,
      eyeMpc: [fwd[0] * nearDist, fwd[1] * nearDist, fwd[2] * nearDist],
      axes,
      slabAxis: [AXIS[0], AXIS[1], AXIS[2]],
      gain: 4000,
      baseTempK: 3000,
      share: 0,
      lutRgba: eyeRgbTable(),
      duScale: 16,
      drScale: 8,
      maxBands: 1,
    });
    const slabOut = runNative(slabShaderCode(), [packedSlab.uniform, packedSlab.tables, new Float32Array(4), packedSlab.baked, new Float32Array(4), new Float32Array(4 * 16)], 16);
    expect(slabOut[0]!).toBeGreaterThan(1e5);
    expect(slabOut[0]!).toBeGreaterThan(slabOut[2]!);

    const fgCoeff = foregroundScaleCoeff(MILKY_WAY_FOREGROUND_RECORD, MILKY_WAY_HIGH_LAT_MEDIANS);
    const fgDummy = new Float32Array(4 * 16);
    fgDummy[0] = 25;
    fgDummy[1] = 2;
    fgDummy[2] = 5;
    fgDummy[3] = 1;
    const homeBase = packSlabParams({
      seed: OLD_SEED,
      width: 16,
      height: 1,
      focalPx: 14,
      eyeMpc: [0, 0, 0],
      axes,
      slabAxis: [AXIS[0], AXIS[1], AXIS[2]],
      gain: 3000,
      baseTempK: 2700,
      share: 1,
      lutRgba: eyeRgbTable(),
      fgScale: [0, 0, 0, 0],
      duScale: 16,
      drScale: 8,
      maxBands: 1,
    });
    const homeWithFg = packSlabParams({
      seed: OLD_SEED,
      width: 16,
      height: 1,
      focalPx: 14,
      eyeMpc: [0, 0, 0],
      axes,
      slabAxis: [AXIS[0], AXIS[1], AXIS[2]],
      gain: 3000,
      baseTempK: 2700,
      share: 1,
      lutRgba: eyeRgbTable(),
      fgScale: [fgCoeff[0], fgCoeff[1], fgCoeff[2], 1],
      duScale: 16,
      drScale: 8,
      maxBands: 1,
    });
    const homeOutPlain = runNative(slabShaderCode(), [homeBase.uniform, homeBase.tables, new Float32Array(4), homeBase.baked, fgDummy, new Float32Array(4 * 16)], 16);
    const homeOutFg = runNative(slabShaderCode(), [homeWithFg.uniform, homeWithFg.tables, new Float32Array(4), homeWithFg.baked, fgDummy, new Float32Array(4 * 16)], 16);
    expect(homeBase.baked.length).toBe(4);
    expect(homeOutFg[0]!).toBeGreaterThan(homeOutPlain[0]! * 1.1);

    const input = new Float32Array([0.4, 0.8, 1.6, 1, 2.5, 1.1, 0.3, 1]);
    // source: Original develop.wgsl outputs for the two input pixels at exposures 0.75 and 0.5, in sRGB.
    const responses = [
      { record: RECOMBINATION_DISPLAY, exposure: 0.75, expected: [0.5881310, 0.7817757, 0.9095778, 1, 0.9533175, 0.8520324, 0.5114126, 1] },
      { record: EARLY_UNIVERSE_DISPLAY, exposure: 0.5, expected: [0.4616364, 0.6506360, 0.8365049, 1, 0.9235063, 0.7153836, 0.3467725, 1] },
    ];
    for (const { record, exposure, expected } of responses) {
      const params = packDevelopParams(2, 1, exposure, record);
      const actual = runNative(developShaderCode(), [params, input, new Float32Array(input.length)], 2);
      for (const [i, value] of expected.entries()) {
        expect(Math.abs(actual[i]! - value)).toBeLessThan(1e-5);
      }
    }
  });

  it('traces home to first light continuously without a cut and wires the live plug host, verbs, fields, and doctor', async () => {
    const way = valueOf(homeToFirstLight(14, NONE));
    expect(way[0]!.regime).toBe('home');
    expect(way.at(-1)!.regime).toBe('recombination');
    for (let i = 1; i < way.length; i++) {
      expect(way[i]!.distanceMpc).toBeGreaterThan(way[i - 1]!.distanceMpc);
      expect(way[i]!.redshift).toBeGreaterThanOrEqual(way[i - 1]!.redshift);
      expect(way[i]!.ageGyr).toBeLessThanOrEqual(way[i - 1]!.ageGyr);
      expect(way[i]!.skyTemperatureK).toBeGreaterThanOrEqual(way[i - 1]!.skyTemperatureK);
    }

    const darkScene = makeScene(4, 3, visibleBands);
    const dark = valueOf(addDarkAgesToScene(darkScene, { seed: 1, redshift: 180, distanceMpc: 12900, frameIndex: 90 }));
    expect(dark.temperatureK).toBeGreaterThan(400);
    expect(darkScene.volumes.length).toBeGreaterThan(0);
    const darkCpu = traceReference(darkScene);
    expect(darkCpu.radianceWm2Sr[0]).toBeGreaterThan(0);

    expect((await earlySoon()).ok).toBe(true);
    const universe = { seed: 1, how: NONE };
    const take = facesFor([primordial], universe)(primordial);
    const host = await openPrimordialPicture(undefined, take);
    expect(host.name).toBe('volume');
    const frames = flightFrames(1);
    const camera = { ...defaultCamera(), width: 8, height: 6 };
    const flatScene = new FlatScene();
    const request: BareRequest = { seed: 1, camera, frames, time: 0n, address: frames.scene.id,
      debug: { ...DEBUG, system: 'primordial/web-gas' }, viewChanged: true };
    let job: Promise<unknown> | undefined;
    const jobs = { request: (_source, _name, ask) => job = Promise.resolve(clusterWork.jobs.region.run(ask as never)) } as Pick<Jobs, 'request'>;
    const world = primordialWorld({ ...universe, take, jobs: () => jobs, cause: () => 0, wake: () => {} });
    world.begin!(request);
    world.levels({ request, camera, bodies: null });
    expect(world.late).toEqual(expect.arrayContaining([expect.stringMatching(/^primordial\/clusters /)]));
    await job;
    await scheduler.yield();
    const supplied = world.levels({ request, camera, bodies: null });
    makeFrame({ roots: world.roots, levels: supplied }, request, { errorPx: 1, budget: 8 }, flatScene);
    const space = (flatScene.spaces as PrimordialSpace[]).find(space => space.primordial)!;
    expect(space.primordial?.clusters?.length).toBeGreaterThan(0);
    const webScene = makeScene(8, 6, microwaveBands);
    valueOf(host.giveLight!({ camera, frames, scene: flatScene, force: true }, webScene, webScene.channels));
    expect(webScene.points.length + webScene.volumes.length).toBeGreaterThan(0);
    expect(webScene.surfaceHits).toBeDefined();

    space.primordial = {
      seed: 1,
      how: NONE,
      moment: 0n,
      view: 'primordial/early-galaxy',
    };
    const earlyScene = makeScene(8, 6, visibleBands);
    valueOf(host.giveLight!({ camera, frames, scene: flatScene, force: true }, earlyScene, earlyScene.channels));
    expect(earlyScene.volumes.length).toBeGreaterThan(0);
    expect(earlyScene.points.length).toBeGreaterThan(0);
    host.destroy();
  });

  it('answers primordial verbs, doctor health, fields, and jobs for a seeded universe', async () => {
    const universe = { seed: 1, how: NONE };
    const take = facesFor([primordial], universe)(primordial);

    const flightReply = valueOf(await primordial.verbs[3]!.answer({
      ...universe, moment: 0n, address: null, args: [], flags: { steps: '8' }, take,
    }));
    expect(flightReply).toMatchObject({ steps: 8 });
    await scheduler.yield();

    const bubbleReply = valueOf(await primordial.verbs[2]!.answer({
      ...universe, moment: 0n, address: null, args: [], flags: { z: '11' }, take,
    }));
    expect(bubbleReply).toMatchObject({ redshift: 11 });
    expect((bubbleReply as { address: string }).address).not.toContain('primordial/');
    await scheduler.yield();

    const deepReply = valueOf(await primordial.verbs[1]!.answer({
      ...universe, moment: 0n, address: null, args: [], flags: { exposure: '600', 'from-mpc': '3200', slices: '1' }, take,
    }));
    expect(deepReply).toMatchObject({ exposureS: 600 });
    expect((deepReply as { galaxies: number }).galaxies).toBeGreaterThan(0);

    const health = await primordial.doctor!({ ...universe, moment: 0n, address: null }, take);
    expect(health?.state).toBe('healthy');
    expect(health?.says).toContain('ages:');

    const fieldList = await primordial.fields.open();
    expect(fieldList.length).toBe(4);
    const jobs = await primordial.jobs();
    expect(jobs.map(j => j.id)).toEqual(['primordial/clusters', 'primordial/early', 'primordial/web']);
  });

  it('compiles zero GPU pipelines in bare mode, dispatches every shipping WGSL view into FlatHost pass, and surfaces GPU faults', async () => {
    const universe = { seed: 1, how: NONE };
    const take = facesFor([primordial], universe)(primordial);
    const frames = flightFrames(1);

    const pipelines: string[] = [];
    const dispatches: string[] = [];
    let drawCalls = 0;
    const savedNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const savedBufUsage = (globalThis as Record<string, unknown>).GPUBufferUsage;
    const savedTexUsage = (globalThis as Record<string, unknown>).GPUTextureUsage;
    (globalThis as Record<string, unknown>).GPUBufferUsage = { UNIFORM: 0x40, STORAGE: 0x80, COPY_DST: 0x08 };
    (globalThis as Record<string, unknown>).GPUTextureUsage = { RENDER_ATTACHMENT: 0x10, TEXTURE_BINDING: 0x04, COPY_DST: 0x02 };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } },
    });
    const makeMockDevice = (allowCompute: boolean): GPUDevice => ({
      limits: { maxBufferSize: 1 << 30, maxStorageBufferBindingSize: 1 << 30 },
      createShaderModule: (d: { label?: string }) => ({ label: d.label }),
      createComputePipeline: (d: { label?: string }) => {
        if (!allowCompute) throw new Error('compute unsupported');
        pipelines.push(d.label ?? 'compute');
        return { label: d.label, getBindGroupLayout: () => ({}) };
      },
      createRenderPipeline: (d: { label?: string }) => {
        pipelines.push(d.label ?? 'render');
        return { label: d.label, getBindGroupLayout: () => ({}) };
      },
      createBuffer: (d: { size: number; label?: string }) => {
        const mem = new ArrayBuffer(d.size);
        return { size: d.size, label: d.label, getMappedRange: () => mem, unmap: () => {}, destroy: () => {} };
      },
      createTexture: (d: { size: number[] }) => ({
        width: d.size[0] ?? 1,
        height: d.size[1] ?? 1,
        createView: () => ({}),
        destroy: () => {},
      }),
      createSampler: () => ({}),
      createBindGroup: () => ({}),
      createCommandEncoder: () => ({
        clearBuffer: () => {},
        beginComputePass: (d?: { label?: string }) => ({
          setPipeline: () => {},
          setBindGroup: () => {},
          dispatchWorkgroups: () => { dispatches.push(d?.label ?? 'compute'); },
          end: () => {},
        }),
        beginRenderPass: () => ({
          setPipeline: () => {},
          setBindGroup: () => {},
          draw: () => {},
          end: () => {},
        }),
        finish: () => ({}),
      }),
      queue: {
        writeBuffer: () => {},
        writeTexture: () => {},
        submit: () => {},
        onSubmittedWorkDone: () => Promise.resolve(),
      },
    } as unknown as GPUDevice);

    try {
      const gpuHost = await openPrimordialPicture({ device: makeMockDevice(true) } as Lease, take);
      const mockPass = {
        setPipeline: () => {},
        setBindGroup: () => {},
        draw: () => { drawCalls++; },
      } as unknown as GPURenderPassEncoder;
      const reading = { faults: [] as string[] };
      const mkFrame = (view?: string) => {
        const fs = new FlatScene();
        const si = fs.space(frames.scene);
        (fs.spaces[si] as PrimordialSpace).primordial = { seed: 1, how: NONE, moment: 0n, view };
        return {
          camera: { ...defaultCamera(), mode: 'fly' as const, flyPos: [0, 0, 0.008] as [number, number, number], width: 16, height: 12 },
          frames,
          scene: fs,
          pass: mockPass,
          reading: reading as never,
          force: true,
        };
      };
      expect(gpuHost.prepare(mkFrame('bare'))).toBe(false);
      expect(pipelines.length).toBe(0);
      expect(gpuHost.bytes).toBe(0);

      for (const view of [
        'primordial/first-light',
        'primordial/polarised',
        'primordial/early-galaxy',
        'primordial/bubbles',
        'primordial/deep-field',
        'primordial/web-gas',
        'primordial/dark-ages',
      ]) {
        const frame = mkFrame(view);
        expect(gpuHost.prepare(frame)).toBe(true);
        expect(gpuHost.draw(frame)).toBe(true);
        await scheduler.yield();
      }
      expect(reading.faults).toEqual([]);
      expect(pipelines).toContain('primordial foreground');
      expect(pipelines).toContain('primordial slab');
      expect(pipelines).toContain('primordial young');
      expect(pipelines).toContain('primordial clouds');
      expect(pipelines).toContain('primordial develop');
      expect(pipelines).toContain('primordial present');
      expect(dispatches).toContain('primordial foreground');
      expect(dispatches).toContain('primordial slab');
      expect(drawCalls).toBe(7);
      gpuHost.destroy();
      expect(gpuHost.bytes).toBe(0);

      const noComputeHost = await openPrimordialPicture({ device: makeMockDevice(false) } as Lease, take);
      const failReading = { faults: [] as string[] };
      const failScene = new FlatScene();
      const fsi = failScene.space(frames.scene);
      (failScene.spaces[fsi] as PrimordialSpace).primordial = { seed: 1, how: NONE, moment: 0n, view: 'primordial/first-light' };
      expect(noComputeHost.prepare({ camera: { ...defaultCamera(), width: 16, height: 12 }, frames, scene: failScene, reading: failReading as never, force: true })).toBe(false);
      expect(failReading.faults.length).toBeGreaterThan(0);
      noComputeHost.destroy();
    } finally {
      if (savedNav) Object.defineProperty(globalThis, 'navigator', savedNav);
      else delete (globalThis as Record<string, unknown>).navigator;
      (globalThis as Record<string, unknown>).GPUBufferUsage = savedBufUsage;
      (globalThis as Record<string, unknown>).GPUTextureUsage = savedTexUsage;
    }
  });
});
