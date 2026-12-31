import { describe, expect, it } from 'vitest';
import { able } from '../../../helpers/native';
import { renderReefPacketNative } from './native-render';
import { Mesh, Scene, len } from '../../../../../src/makers/life/flora/growth/kit';
import { DistanceField, icoGlobe, valleyMaze } from '../../../../../src/makers/life/reef/field';
import { developUnderwaterFilm } from './film';
import { REEF_FRAME_FIELDS, packReefGpuBuffers } from './layout';
import { buildReferenceParityView } from '../../../../../src/makers/life/reef/proof';
import type { ReefRenderHints } from '../../../../../src/makers/life/reef/views';
import { crown, lathe, pipe, ribbon, shell, thinMesh } from '../../../../../src/makers/life/reef/shapes';
import {
  BASE,
  FLUO,
  LAM,
  PIG,
  fluorescenceEmissionSpec,
  harvestPigment,
  reflectance,
  spectrumToLinearRgb,
  stuff,
  type Stuff,
} from '../../../../../src/makers/life/reef/stuff';
import { orbitalSpeedMS, swayBend, waveNumber, waveShiftM, type SwellSpec } from '../../../../../src/makers/life/reef/surge';

const bandMean = (spectrum: readonly number[], lowNm: number, highNm: number): number => {
  const picked = spectrum.filter((_, i) => LAM[i]! >= lowNm && LAM[i]! <= highNm);
  return picked.reduce((a, b) => a + b, 0) / picked.length;
};

const coralFlesh = (algae = 1): Stuff => ({
  base: BASE.skeleton,
  p1: PIG.algae,
  p2: PIG.none,
  fluo: FLUO.green,
  mfp: 0.0011,
  rough: 0.7,
  f0: 0.0012,
  bump: 0.16,
  fine: 900,
  ...algae === 0 && { p1: PIG.none },
});

const SWELL: SwellSpec = { heightM: 1.3, periodS: 8, headingRad: 0, bedDepthM: 12 };

describe('reef core materials, fields, shapes, and wave surge', () => {
  it('matches measured brown coral reflectance (Hochberg et al. 2004) and white skeleton when bleached', () => {
    const healthy = reflectance(coralFlesh(1), 1, 0);
    expect(Math.abs(bandMean(healthy, 400, 500) - 0.035)).toBeLessThan(0.012);
    expect(bandMean(healthy, 550, 650)).toBeGreaterThan(0.08);
    expect(bandMean(healthy, 550, 650)).toBeLessThan(0.16);
    expect(healthy[14]!).toBeLessThan(healthy[12]!);
    expect(healthy[15]!).toBeGreaterThan(0.3);

    const bleached = reflectance(coralFlesh(1), 0.07, 0);
    expect(bandMean(bleached, 400, 700)).toBeGreaterThan(0.6);
  });

  it('conserves reflectance bounds and obeys Stokes shift and yield cap on fluorescence', () => {
    for (const [name, spectrum] of Object.entries(PIG)) {
      expect(spectrum.every(v => v >= -0.5 && v < 7), name).toBe(true);
    }
    for (const [name, fluo] of Object.entries(FLUO)) {
      const totalYield = fluo.em.reduce((a, b) => a + b, 0);
      expect(totalYield, name).toBeLessThanOrEqual(0.061);
      if (totalYield > 0) {
        const emPeak = LAM[fluo.em.indexOf(Math.max(...fluo.em))]!;
        const exPeak = LAM[fluo.ex.indexOf(Math.max(...fluo.ex))]!;
        expect(emPeak, name).toBeGreaterThan(exPeak);
      }
    }

    const blueLamp = LAM.map(nm => Math.exp(-0.5 * ((nm - 455) / 18) ** 2));
    const em = fluorescenceEmissionSpec(coralFlesh(1), blueLamp, 1);
    expect(em.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.01);
    const emPeakNm = LAM[em.indexOf(Math.max(...em))]!;
    expect(emPeakNm).toBeGreaterThan(500);

    const redStarPigment = harvestPigment(3100, 520);
    const blueStarPigment = harvestPigment(7500, 460);
    expect(redStarPigment).not.toEqual(blueStarPigment);
    const rgb = spectrumToLinearRgb(healthyOf(coralFlesh(1)));
    expect(rgb.every(c => Number.isFinite(c) && c >= 0)).toBe(true);
  });

  it('solves Airy wave dispersion across periods, depths, and gravities and bounds sway by limpness', () => {
    for (const periodS of [4, 8, 14]) {
      for (const depthM of [2, 10, 60]) {
        const k = waveNumber(periodS, depthM, 9.81);
        const residual = Math.abs(9.81 * k * Math.tanh(k * depthM) / (2 * Math.PI / periodS) ** 2 - 1);
        expect(residual).toBeLessThan(1e-6);
      }
    }
    const lowGravityK = waveNumber(8, 12, 3.72);
    expect(Math.abs(3.72 * lowGravityK * Math.tanh(lowGravityK * 12) / (2 * Math.PI / 8) ** 2 - 1)).toBeLessThan(1e-6);

    expect(orbitalSpeedMS(SWELL, -1)).toBeGreaterThan(orbitalSpeedMS(SWELL, -6));
    expect(orbitalSpeedMS(SWELL, -6)).toBeGreaterThan(orbitalSpeedMS(SWELL, -11.9));
    expect(orbitalSpeedMS({ ...SWELL, bedDepthM: 80 }, -60)).toBeLessThan(0.03);

    let lo = 9;
    let hi = -9;
    for (let t = 0; t < 8; t += 0.25) {
      const bend = swayBend(SWELL, [0, 0, -6], 0.5, 0.3, t);
      expect(len(bend([0, 0, 0]))).toBeLessThan(1e-9);
      const x = bend([0, 0, 0.5])[0];
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    expect(lo).toBeLessThan(-0.05);
    expect(hi).toBeGreaterThan(0.05);
    expect(hi).toBeLessThan(0.16);
    expect(waveShiftM(SWELL, 1, 2, -3, 4)).toEqual(waveShiftM(SWELL, 1, 2, -3, 4));
  });

  it('builds outward-facing distance-field meshes, Turing valleys, primitives, and clustered far LODs', () => {
    const field = new DistanceField([-0.2, -0.2, -0.2], [0.2, 0.2, 0.2], 0.02, 0.02);
    field.ball([0, 0, 0], [0.1, 0.1, 0.1]);
    const built = field.mesh({ paint: () => [0.8, 0.2, 1], mat: () => 0 });
    expect(built.mesh.nt).toBeGreaterThan(40);
    expect(built.areaM2).toBeGreaterThan(0.08);
    expect(signedVolume(built.mesh)).toBeGreaterThan(0);

    const globe = icoGlobe(4);
    const live = new Uint8Array(globe.directions.length).fill(1);
    const valleys = valleyMaze(globe.neighbours, live, 0.02, 0.005, 7, i => [
      globe.directions[i]![0] * 0.15,
      globe.directions[i]![1] * 0.15,
      globe.directions[i]![2] * 0.15,
    ]);
    expect(Math.max(...valleys)).toBeGreaterThan(0.3);
    expect(Math.min(...valleys)).toBeLessThan(-0.3);

    const scene = new Scene();
    const mat = stuff(scene, 'test-mat', () => coralFlesh(1));
    const mesh = new Mesh();
    lathe(mesh, [[0.1, 0], [0.08, 0.1], [0, 0.15]], 10, mat);
    pipe(mesh, [[0, 0, 0], [0, 0, 0.1], [0.05, 0, 0.2]], [0.02, 0.015, 0.01], 6, mat);
    ribbon(mesh, [[0, 0, 0], [0, 0.05, 0.1], [0, 0.1, 0.2]], () => 0.02, [1, 0, 0], mat);
    shell(mesh, mat, 0.05, { grow: 1.7, drop: 1.2, turns: 3, fine: 1 });
    const poly = crown(mat, { arms: 8, fine: 1 });
    expect(mesh.nt).toBeGreaterThan(100);
    expect(poly.nt).toBeGreaterThan(50);

    const id = scene.add(mesh);
    const clustered = thinMesh(scene, [{ mesh: id, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] }], 6);
    expect(clustered.nt).toBeGreaterThan(0);
    expect(clustered.nt).toBeLessThan(mesh.nt);
  });

  it('packs physically pure blue excitation, Schott GG495 OD5 barrier filter, broadband drifter lamp, and ROV white card', () => {
    const drifters = buildReferenceParityView('drifters', { renderCpu: false, detailedProps: false });
    const packedDrifter = packReefGpuBuffers(drifters.packet, drifters.camera, drifters.renderHints, { widthPx: 64, heightPx: 40 });
    const fDrifter = new Float32Array(packedDrifter.frame.buffer, packedDrifter.frame.byteOffset, packedDrifter.frame.length);
    const drifterBlue = fDrifter[REEF_FRAME_FIELDS.lampSpec + 4]!;
    const drifterRed = fDrifter[REEF_FRAME_FIELDS.lampSpec + 11]!;
    expect(drifterRed).toBeGreaterThan(0.5 * drifterBlue);

    const nightHints: ReefRenderHints = {
      ...drifters.renderHints,
      blueExcitation: true,
      yellowBarrierFilter: true,
      lamps: [{ offsetLocalM: [0.5, 0.6, 0], powerW: 6 }],
    };
    const packedNight = packReefGpuBuffers(drifters.packet, drifters.camera, nightHints, { widthPx: 64, heightPx: 40 });
    const fNight = new Float32Array(packedNight.frame.buffer, packedNight.frame.byteOffset, packedNight.frame.length);
    const peak450 = Math.max(fNight[REEF_FRAME_FIELDS.lampSpec + 2]!, fNight[REEF_FRAME_FIELDS.lampSpec + 3]!);
    const leak520 = fNight[REEF_FRAME_FIELDS.lampSpec + 6]!;
    expect(leak520 / Math.max(1e-9, peak450)).toBeLessThan(0.002);
    expect(fNight[REEF_FRAME_FIELDS.filterSpec + 2]!).toBeLessThan(2e-5);
    expect(fNight[REEF_FRAME_FIELDS.filterSpec + 6]!).toBeGreaterThan(0.95);

    const vent = buildReferenceParityView('vent-colony', { renderCpu: false, detailedProps: false });
    const packedVent = packReefGpuBuffers(vent.packet, vent.camera, vent.renderHints, { widthPx: 64, heightPx: 40 });
    expect(packedVent.cardRgb[0]).toBeGreaterThan(0);
    expect(packedVent.cardRgb[1]).toBeGreaterThan(packedVent.cardRgb[0]);
    expect(packedVent.cardRgb[2]).toBeGreaterThan(0);
  });

  it.skipIf(!able)('runs the exact reef trace reference and develops its output', () => {
    const shot = buildReferenceParityView('drifters', { renderCpu: false, detailedProps: false });
    const image = renderReefPacketNative(shot.packet, shot.camera, shot.renderHints, {
      widthPx: 16, heightPx: 16, spp: 1, maxBounces: 1, threads: 2,
    });
    expect(image.rgba).toHaveLength(16 * 16 * 4);
    expect(image.metrics.meanLuma).toBeGreaterThan(0);
    expect(image.metrics.maxLuma).toBeGreaterThan(image.metrics.meanLuma);
  }, 30_000);

  it('denoises Monte Carlo grain on smooth HDR surfaces while preserving depth edges', () => {
    const w = 64;
    const h = 64;
    const hdr = new Float32Array(w * h * 4);
    const depths = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const left = x < w / 2;
        const grain = ((x + y) % 2 === 0 ? 1.18 : 0.82);
        const base = left ? 0.35 : 0.06;
        hdr[4 * i] = base * grain;
        hdr[4 * i + 1] = base * grain;
        hdr[4 * i + 2] = base * grain;
        hdr[4 * i + 3] = left ? 2.0 : 8.0;
        depths[i] = left ? 2.0 : 8.0;
      }
    }
    const hints: ReefRenderHints = {
      sunAzimuthDeg: 280, sunElevationDeg: 60, seaKdPerM: 0.06, seaSilt: 0, seaCdom: 0, waveSpeedMS: 3,
      dayScale: 1, blueExcitation: false, yellowBarrierFilter: false, infrared800nm: false,
      lamps: [], whiteBalance: 0, stops: 0, lift: 0, punch: 1,
    };
    const dev = developUnderwaterFilm(hdr, w, h, [0, 0, 0], hints, depths);
    const rawDev = developUnderwaterFilm(hdr, w, h, [0, 0, 0], { ...hints, infrared800nm: true }, depths);
    const leftEdge = dev.rgba[4 * (32 * w + 31)]!;
    const rightEdge = dev.rgba[4 * (32 * w + 32)]!;
    expect(leftEdge - rightEdge).toBeGreaterThan(60);
    const denoisedStep = Math.abs(dev.rgba[4 * (32 * w + 16)]! - dev.rgba[4 * (32 * w + 17)]!);
    const rawStep = Math.abs(rawDev.rgba[4 * (32 * w + 16)]! - rawDev.rgba[4 * (32 * w + 17)]!);
    expect(rawStep).toBeGreaterThan(20);
    expect(denoisedStep).toBeLessThan(rawStep * 0.5);
  });
});

function healthyOf(value: Stuff): readonly number[] {
  return reflectance(value, 1, 0);
}

function signedVolume(mesh: Mesh): number {
  let vol = 0;
  for (let i = 0; i < mesh.nt; i++) {
    const a = mesh.at(mesh.f.a[3 * i]!);
    const b = mesh.at(mesh.f.a[3 * i + 1]!);
    const c = mesh.at(mesh.f.a[3 * i + 2]!);
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return vol;
}
