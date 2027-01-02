import { describe, expect, it } from 'vitest';
import {
  buildMipChain,
  edgeCoverage,
  footprintFromJacobian,
  lineCoverage,
  markCoverage,
  reliefRoughness,
  reliefRoughnessFromSpectrum,
  sampleMipAnisotropic,
  surfaceFootprintM,
  surfaceJacobian,
} from '../../../../../src/engine/run/level/filter';

describe('anisotropic pixel footprint and mip filtering', () => {
  it('stretches the pixel footprint along the viewing direction at a glancing angle rather than a circle', () => {
    const faceOn = surfaceFootprintM(100, 1000, 1.0);
    expect(faceOn.minorM).toBeCloseTo(0.1, 6);
    expect(faceOn.majorM).toBeCloseTo(0.1, 6);
    expect(faceOn.anisotropy).toBeCloseTo(1, 6);

    const glancing = surfaceFootprintM(100, 1000, 0.1);
    expect(glancing.minorM).toBeCloseTo(0.1, 6);
    expect(glancing.majorM).toBeCloseTo(1.0, 6);
    expect(glancing.anisotropy).toBeCloseTo(10, 6);

    const eye: [number, number, number] = [0, 10, 100];
    const point: [number, number, number] = [0, 0, 0];
    const normal: [number, number, number] = [0, 1, 0];
    const jac = surfaceJacobian(point, normal, [1, 0, 0], [0, 0, 1], eye, [1, 0, 0], [0, -1, 0], 1000);
    const foot = footprintFromJacobian(jac[0], jac[1], jac[2], jac[3]);
    expect(foot.anisotropy).toBeGreaterThan(8);
    expect(Math.abs(foot.majorDir[1])).toBeGreaterThan(0.95);
  });

  it('builds stored mip levels whose means match the finest level at every scale', () => {
    const width = 64, height = 64, channels = 3;
    const data = new Float32Array(width * height * channels);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * channels;
        const stripe = ((x + y) & 1) ? 1.0 : 0.2;
        data[i] = stripe;
        data[i + 1] = 0.3 + 0.5 * ((x % 4) / 3);
        data[i + 2] = 0.1 + 0.8 * ((y % 8) / 7);
      }
    }
    const chain = buildMipChain(width, height, channels, data);
    expect(chain.levels).toHaveLength(7);
    const meanOf = (levelIdx: number, ch: number) => {
      const level = chain.levels[levelIdx]!;
      let sum = 0;
      const n = level.width * level.height;
      for (let p = 0; p < n; p++) sum += level.data[p * channels + ch]!;
      return sum / n;
    };
    for (let c = 0; c < channels; c++) {
      const baseMean = meanOf(0, c);
      for (let l = 1; l < chain.levels.length; l++) {
        expect(meanOf(l, c)).toBeCloseTo(baseMean, 5);
      }
    }
  });

  it('holds steady radiance with zero shimmer or moire during a slow turn and slow approach at a glancing angle', () => {
    const size = 64;
    const checker = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        checker[y * size + x] = ((x ^ y) & 1) ? 1 : 0;
      }
    }
    const chain = buildMipChain(size, size, 1, checker);

    const anisoTurn: number[] = [];
    const pointTurn: number[] = [];
    for (let step = 0; step < 40; step++) {
      const yaw = -0.2 + step * 0.01;
      const u = 0.25 + 0.1 * Math.sin(yaw);
      const v = 0.5 + 0.3 * Math.cos(yaw);
      const foot = footprintFromJacobian(0.02 * Math.cos(yaw), 0.16 * Math.sin(yaw), -0.02 * Math.sin(yaw), 0.16 * Math.cos(yaw));
      anisoTurn.push(sampleMipAnisotropic(chain, u, v, foot)[0]!);
      const ix = ((Math.floor(u * size) % size) + size) % size;
      const iy = ((Math.floor(v * size) % size) + size) % size;
      pointTurn.push(checker[iy * size + ix]!);
    }
    const maxStepDiff = (values: readonly number[]) => {
      let worst = 0;
      for (let i = 1; i < values.length; i++) worst = Math.max(worst, Math.abs(values[i]! - values[i - 1]!));
      return worst;
    };
    expect(maxStepDiff(pointTurn)).toBe(1);
    expect(maxStepDiff(anisoTurn)).toBeLessThan(0.05);
    for (const v of anisoTurn) expect(Math.abs(v - 0.5)).toBeLessThan(0.05);

    const anisoApproach: number[] = [];
    for (let step = 0; step < 30; step++) {
      const dist = 200 * Math.pow(0.92, step);
      const majorUv = dist / 400;
      const minorUv = dist / 4000;
      const foot = footprintFromJacobian(minorUv, 0, 0, majorUv);
      anisoApproach.push(sampleMipAnisotropic(chain, 0.3125, 0.4375, foot)[0]!);
    }
    expect(maxStepDiff(anisoApproach)).toBeLessThan(0.08);
  });
});

describe('sub-pixel relief roughness and fractional pixel coverage', () => {
  it('converts unresolved relief smoothly into roughness during a slow approach', () => {
    const bands = [
      { wavelengthM: 0.2, amplitudeM: 0.02 },
      { wavelengthM: 2.0, amplitudeM: 0.15 },
    ];
    let prevU = 1;
    for (let step = 0; step < 30; step++) {
      const distM = 4000 * Math.pow(0.8, step);
      const foot = surfaceFootprintM(distM, 1000, 0.25);
      const res = reliefRoughnessFromSpectrum(0.1, bands, foot);
      expect(res.roughnessU).toBeGreaterThanOrEqual(res.roughnessV - 1e-9);
      expect(res.roughnessU).toBeLessThanOrEqual(prevU + 1e-9);
      prevU = res.roughnessU;
    }
    const far = reliefRoughnessFromSpectrum(0.1, bands, surfaceFootprintM(10000, 1000, 0.25));
    const near = reliefRoughnessFromSpectrum(0.1, bands, surfaceFootprintM(5, 1000, 1.0));
    expect(far.roughnessU).toBeGreaterThan(near.roughnessU + 0.1);
    expect(near.roughnessU).toBeCloseTo(0.1, 4);
    expect(reliefRoughness(0.1, 0)).toBeCloseTo(0.1, 6);
  });

  it('conserves integrated flux for sub-pixel lines, marks and edges with smooth traversal', () => {
    for (const widthPx of [0.1, 0.35, 0.8, 1.0, 2.5]) {
      let integral = 0;
      for (let px = -5; px <= 5; px++) integral += lineCoverage(widthPx, px + 0.23);
      expect(integral).toBeCloseTo(widthPx, 5);
    }

    for (const offset of [-0.7, -0.3, 0, 0.25, 0.6]) {
      const left = edgeCoverage(offset);
      const right = edgeCoverage(-offset);
      expect(left + right).toBeCloseTo(1, 6);
    }

    const sub = markCoverage(0.2, 0);
    expect(sub).toBeGreaterThan(0);
    expect(sub).toBeLessThan(0.2);
    expect(markCoverage(0.2, 0.5)).toBeCloseTo(sub * 0.5, 6);
    expect(markCoverage(0.2, 1.0)).toBe(0);
    expect(markCoverage(1.0, 0)).toBe(1);
  });
});
