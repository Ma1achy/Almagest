// DESIGN.md P1 (R1, R4, R5) on CPU: the turbulence laws against the
// MHD_256 summary statistics, the disc column tile, shear by age, and the
// one corrugation shared by the gas and its young stars.
import { describe, expect, it } from 'vitest';
import mhd from '../../../../../../../tools/ism-distill/mhd256.json';
import { params as p } from '../../../../../../../src/makers/galaxy/physics/data/params';
import { eddyStrain, localDust, SHEAR_SAMPLES } from '../../../../../../../src/makers/galaxy/physics/gas/field';
import {
  columnMips, columnSigma, columnTile, discSigma, fieldStretch, logVariance, MACH_CNM, regimeWeight, size,
} from '../../../../../../../src/makers/galaxy/physics/gas/flow/turbulence';
import { PRESETS } from '../../../../../../../src/makers/galaxy/presets/galaxies';
import { generateProceduralSplats } from '../../../../../../../src/makers/galaxy/presets/procedural/index';
import { buildGalaxyStructureContext, evalCorrugationZ } from '../../../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { shearShape } from '../../../../../../../src/makers/galaxy/subsystems/gas-dust';
import type { ProceduralGalaxyParams } from '../../../../../../../src/makers/galaxy/types';
import { powerStats, std } from './stats';

const half = (h: number) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  return s * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024));
};

// The shader's channel interpolation (sigma_channel in tile-radiative-raster.wgsl).
function channel(data: Uint16Array, i: number, sigma: number) {
  const u = sigma * 4, k = Math.min(3, Math.floor(u));
  const lo = k ? half(data[4 * i + k - 1]!) : 1;
  return lo + (half(data[4 * i + k]!) - lo) * (u - k);
}

const measured = (ms: number) => {
  const v = mhd.boxes.filter(b => b.Ms === ms).flatMap(b => b.axes.map(a => a['S1.sigma_s']));
  return v.reduce((s, x) => s + x, 0) / v.length;
};

describe('R1 turbulence (T1-pdf)', () => {
  it('raises the log variance monotonically with Ms and b', () => {
    for (let ms = .5; ms < 30; ms *= 1.3) {
      expect(logVariance(ms * 1.01)).toBeGreaterThan(logVariance(ms));
      expect(logVariance(ms, .41)).toBeGreaterThan(logVariance(ms, .4));
    }
  });

  it('matches the MHD_256 projected column sigma', () => {
    // Ms 2: one box, three projections.
    expect(Math.abs(columnSigma(2) / measured(2) - 1)).toBeLessThan(.1);
    // Ms 7: 256^3 under-resolves high-Mach variance (DESIGN.md section
    // 2.0), so the law may lie above the boxes, by at most 20% (0.49 / 0.42).
    expect(columnSigma(7)).toBeGreaterThan(measured(7));
    expect(columnSigma(7) / measured(7)).toBeLessThan(1.2);
  });

  it('gives the disc tile the projected-column spectrum and sigma', () => {
    const level = columnTile()[0]!.data, n = size, sigma = discSigma();
    // Two independent slices, as the raster's diffuse factor multiplies them.
    const data = new Float64Array(n * n), slice = new Float64Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      slice[x + n * y] = channel(level, x + n * y, sigma);
      data[x + n * y] = slice[x + n * y]! * channel(level, x + n * (y + n * (n / 2)), sigma);
    }
    // The texel-scale log sigma is the CNM column law.
    expect(Math.abs(std(Float64Array.from(data, Math.log)) / columnSigma(MACH_CNM) - 1)).toBeLessThan(.15);
    // A slice has the spectrum of a projected column, E(k) ~ k^-8/3; the
    // stream tile's slices are shallower, k^-5/3. MHD_256: -2.64 +- 0.31.
    const disc = powerStats({ data: slice, nx: n, ny: n }).slope_N;
    const stream = columnMips()[0]!.data;
    const flat = powerStats({ data: Float64Array.from({ length: n * n }, (_, i) => channel(stream, i, sigma)), nx: n, ny: n }).slope_N;
    expect(Math.abs(disc + 8 / 3)).toBeLessThan(.4);
    expect(disc).toBeLessThan(flat - .6);
  });

  it('turns on the field-aligned regime below MA 2', () => {
    expect(regimeWeight(.7)).toBe(1);
    expect(regimeWeight(2)).toBe(0);
    for (let ma = .5; ma < 2.5; ma += .05) expect(regimeWeight(ma + .05)).toBeLessThanOrEqual(regimeWeight(ma));
    expect(fieldStretch(.5)).toBe(p.fieldStretch);
    expect(fieldStretch(3)).toBe(1);
  });
});

describe('R4 shear by age', () => {
  const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, seed: 628 } as ProceduralGalaxyParams);
  const model = ctx.gas!.model, shear = ctx.gas!.tables.shear;

  it('backtraces by an angle whose radial derivative is the eddy strain', () => {
    const turn = (r: number) => {
      const u = (SHEAR_SAMPLES - 1) * Math.sqrt(r / shear.maxR), i = Math.min(Math.floor(u), SHEAR_SAMPLES - 2);
      return shear.turn[i]! + (u - i) * (shear.turn[i + 1]! - shear.turn[i]!);
    };
    for (const r of [3, 5, 8, 12]) {
      const strain = -r * (turn(r * 1.05) - turn(r / 1.05)) / (r * 1.05 - r / 1.05);
      // q Omega / nu_z: 0.3-0.7, a weak shear over one turnover.
      expect(eddyStrain(model, r)).toBeGreaterThan(.2);
      expect(eddyStrain(model, r)).toBeLessThan(.8);
      // The table has 16 samples, linear in sqrt(R).
      expect(Math.abs(strain / eddyStrain(model, r) - 1)).toBeLessThan(.2);
    }
  });

  it('shears a parcel without changing its area, towards the arm sense', () => {
    for (const [a0, angle, g] of [[1.5, .3, .4], [2.2, -1, -.7], [1, 0, 2]] as const) {
      const { aspect, angle: psi } = shearShape(a0, angle, g);
      expect(aspect).toBeGreaterThanOrEqual(1);
      // An area-preserving map keeps the product of the axes: aspect
      // alone changes. A circle sheared by g has aspect ((g + sqrt(4 + g^2)) / 2)^2.
      if (a0 === 1) expect(aspect).toBeCloseTo(((g + Math.sqrt(4 + g * g)) / 2) ** 2, 10);
      expect(Math.sign(psi)).toBe(Math.sign(g));
    }
    expect(shearShape(1.8, .4, 0).aspect).toBeCloseTo(1.8, 10);
    expect(shearShape(1.8, .4, 0).angle).toBeCloseTo(.4, 10);
  });

  it('aligns loose parcels with the flow only as they age (T1-aniso, catalogue)', () => {
    // Parcels with the catalogue's random shapes and orientations; xi is
    // the Soler+2013 parallel-minus-perpendicular fraction about the flow.
    const xi = (gamma: number) => {
      let par = 0, perp = 0;
      for (let i = 0; i < 4000; i++) {
        const u = (i * .6180339887) % 1, v = (i * .7548776662) % 1;
        const a = Math.abs(shearShape(1.28 + 1.18 * u, Math.PI * (v - .5), gamma).angle);
        if (a < Math.PI / 8) par++;
        else if (a > 3 * Math.PI / 8) perp++;
      }
      return (par - perp) / (par + perp);
    };
    expect(Math.abs(xi(0))).toBeLessThan(.05);
    const old = xi(eddyStrain(model, 8));
    expect(old).toBeGreaterThan(xi(.5 * eddyStrain(model, 8)));
    expect(old).toBeGreaterThan(.1);
  });
});

describe('one corrugation for the gas and its young stars', () => {
  const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, seed: 628 } as ProceduralGalaxyParams);
  const k = ctx.units.kpcPerUnit;

  it('has the stated rms outside the stiff inner disc', () => {
    let s2 = 0, n = 0;
    for (let x = -12; x <= 12; x += .25) for (let y = -12; y <= 12; y += .25) {
      if (Math.hypot(x, y) < 3) continue;
      s2 += (evalCorrugationZ(ctx, x / k, y / k) * k * 1000) ** 2;
      n++;
    }
    expect(Math.abs(Math.sqrt(s2 / n) / p.corrugationPc - 1)).toBeLessThan(.25);
    expect(Math.abs(evalCorrugationZ(ctx, .3 / k, 0))).toBe(0);
  });

  it('moves the analytic dust layer with it (localDust)', () => {
    for (const [x, y] of [[-4, 6], [3, -7]] as const) {
      const layer = evalCorrugationZ(ctx, x / k, y / k);
      expect(Math.abs(layer * k * 1000)).toBeGreaterThan(10);
      const at = (dz: number) => localDust(ctx, x / k, y / k, layer + dz / (1000 * k));
      expect(at(0)).toBeGreaterThan(at(60));
      expect(at(0)).toBeGreaterThan(at(-60));
      expect(Math.abs(at(40) / at(-40) - 1)).toBeLessThan(1e-6);
    }
  });

  it('scales continuously to a flat layer', () => {
    const flat = { ...ctx, corrugation: { ...ctx.corrugation, amplitudePc: 0 } };
    const small = { ...ctx, corrugation: { ...ctx.corrugation, amplitudePc: ctx.corrugation.amplitudePc * .01 } };
    expect(evalCorrugationZ(flat, 6 / k, 2 / k)).toBe(0);
    expect(evalCorrugationZ(small, 6 / k, 2 / k)).toBeCloseTo(.01 * evalCorrugationZ(ctx, 6 / k, 2 / k), 15);
  });
});

describe('T-cont identities', () => {
  // A 1% edit of a new ISM parameter keeps every splat (seed_id, the last
  // word of each 16-word splat) and moves no packet: MA only reaches the
  // shader, b only the packed column sigma.
  it('keeps every splat across 1% edits of MA and b', () => {
    const base = { ...PRESETS.spiral, seed: 628 } as ProceduralGalaxyParams;
    const ids = (params: ProceduralGalaxyParams) => {
      const { splats, count } = generateProceduralSplats(params);
      const w = new Uint32Array(splats.buffer, splats.byteOffset, count * 16);
      return { ids: Array.from({ length: count }, (_, i) => w[16 * i + 15]!), pos: Array.from({ length: count }, (_, i) => w[16 * i]!) };
    };
    const ref = ids(base);
    for (const patch of [{ alfvenMach: p.alfvenMach * 1.01 }, { drivingB: p.drivingB * 1.01 }]) {
      const next = ids({ ...base, ...patch });
      expect(next.ids).toEqual(ref.ids);
      expect(next.pos).toEqual(ref.pos);
    }
  });
});
