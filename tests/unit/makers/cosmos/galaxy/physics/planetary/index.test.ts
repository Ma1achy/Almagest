import { beforeAll, describe, expect, it } from 'vitest';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { stellarBudget } from '../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import {
  haLum, o3Lum, planetaryNebulae, pnlfCount, pnlfMag, PN_CUTOFF, PN_FLOATS, PNLF_SLOPE, PNLF_SPAN, type PnPopulation
} from '../../../../../../../src/makers/cosmos/galaxy/physics/planetary/population';
import { drawNebula, globules, nebulaClass, nebulaGas, nebulaMap, octDir, octUv, rnd, sliceVolumes, texelShare } from '../../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { f16BitsToF32 } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/half';
import { chords, pnSteps } from './chords';
import { PN_COARSE, PN_UNIT, pnTexels } from '../../../../../../../src/makers/cosmos/galaxy/physics/planetary/texels';
import { type GalaxyStructureContext } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { evalDiscWarpZ } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/disc/warp';

describe('one nebula', () => {
  it('is the same object as in tools/studies/planetary/pn.cpp (./pn probe SEED)', () => {
    const cpp = [
      [1, 0.556709408, 5.22512426, 0.094932086, 0.295112569, 0.0564294673, 0.156752917, 0.212244335, 0.223484523, 0.12427339, 0.0673160687, 0.0279488191, 0.0814586953, 0.0311546354, 0.0281349969],
      [5, 0.0764262837, 3.76688254, 0.185096407, 1.65322117, 2.05979975, 3.51522499, 0.0559111823, 0.0312949752, 0.0369429607, 0.0225597752, 0.0115370612, 0.0129792894, 0.0162378964, 0.0090012092],
      [
        12, 0.408094841, 2.24585561, 0.0961486029, 0.0736113162, 0.086624839, 0.108557171, 0.0918457546, 0.158199265,
        0.00688242572, 0.212743603, 0.0321369276, 0.00633992362, 0.00464203711, 0.00315831977
      ],
      [21, 0.672957476, 4.79897212, 0.0238196424, 0.0800501881, 0.198706322, 0.02024978, 0.0641566303, 0.0295352763, 0.038939881, 0.433476369, 0.0640973362, 0.00482469134, 0.534490393, 0.0694136872],
    ];
    for (const [id, radius, rOut, ...rho] of cpp) {
      const N = drawNebula(id!);
      expect(N.radiusPc).toBeCloseTo(radius!, 7);
      expect(N.rOut / rOut!).toBeCloseTo(1, 5);
      rho.forEach((want, i) => {
        const z = 2 * rnd(9, 2 * i) - 1, f = 2 * Math.PI * rnd(9, 2 * i + 1), r = Math.sqrt(1 - z * z);
        expect(nebulaGas(N, [r * Math.cos(f), r * Math.sin(f), z], 0.15 + 0.17 * i) / want).toBeCloseTo(1, 5);
      });
    }
  });

  it('folds directions both ways and shares out the whole sphere', () => {
    for (let i = 0; i < 200; i++) {
      const u = rnd(1, i), v = rnd(2, i), back = octUv(octDir(u, v));
      expect(back[0]).toBeCloseTo(u, 9); expect(back[1]).toBeCloseTo(v, 9);
    }
    let sum = 0;
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) sum += texelShare(i, j, 64);
    expect(sum).toBeCloseTo(1, 2);
  });

  it('orders its layers outward along the way out: He II, [O III], [N II]', () => {
    let inner = 0, outer = 0, all = 0, thick = 0;
    for (let id = 1; id <= 24; id++) {
      const n = 24, m = 32, N = drawNebula(id), map = nebulaMap(N, n, m);
      for (let c = 0; c < n * n; c++) {
        const mean = [0, 0, 0, 0], w = [0, 0, 0, 0];
        for (let k = 0; k < m; k++) for (let a = 0; a < 4; a++) {
          const x = (k + 0.5) / m, r = x ** 1.3, l = map.light[4 * (k * n * n + c) + a]! * r * r * x ** 0.3;
          mean[a]! += l * r; w[a]! += l;
        }
        const [o3, , n2, he] = mean.map((x, i) => x / w[i]!), share = texelShare(c % n, Math.floor(c / n), n);
        all += share; if (he! < o3!) inner += share; if (N.q < 0.9) { const lit = share * w[2]!; thick += lit; if (o3! < n2!) outer += lit; }
      }
    }
    expect(inner / all).toBeGreaterThan(0.95);
    expect(outer / thick).toBeGreaterThan(0.85);
  });

  it('keeps its light on screens of every size', () => {
    for (const id of [1, 5, 12]) {
      const t = pnTexels(id, 48, 44);
      const totals: number[][] = [];
      for (const pixels of [24, 60]) {
        const px = 2 * t.rOutPc / pixels, sum = [0, 0, 0];
        const q = pixels < 30 ? 24 : 4;
        const side = q * pixels, rays = new Float32Array(4 * side * side);
        for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
          rays.set([-t.rOutPc + (i + 0.5) * px / q, -t.rOutPc + (j + 0.5) * px / q, px, rnd(id, i * 977 + j)], 4 * (j * side + i));
        }
        const light = chords(t, rays);
        for (let i = 0; i < rays.length; i += 4) {
          for (let c = 0; c < 3; c++) sum[c]! += light[i + c]! * px * px / (q * q);
        }
        totals.push(sum);
      }
      totals.forEach((s, i) => s.forEach(x => expect(Math.abs(x - 1)).toBeLessThan([0.07, 0.03][i]!)));
    }
  });

  it('packs finite half-float texels of the expected size', () => {
    expect(pnTexels(3709161826, 160, 40).texels.some(x => (x & 0x7c00) === 0x7c00)).toBe(false);
    expect(pnTexels(3, 16, 12).texels.length).toBe(4 * 18 * 18 * 12);
  });

  it('never needs more than 32 steps', () => {
    expect(pnSteps(2, 1, 1e-9)).toBe(32);
    expect(pnSteps(2, 1, 0.1)).toBe(14);
    expect(pnSteps(0.01, 1, 1e-9)).toBe(8);
  });
});

describe('the brightness law', () => {
  it('ends where M31 alone puts it', () => {
    expect(PN_CUTOFF).toBeCloseTo(-4.465, 3);
    expect(o3Lum(PN_CUTOFF) / 2.33e36).toBeCloseTo(1, 1);
    expect(o3Lum(-4.54) / 2.5e36).toBeCloseTo(1, 1);
  });
  it('inverts its own count', () => {
    for (const x of [0.3, 1, 2.5, 5, 7.9]) expect(pnlfMag(pnlfCount(x) / pnlfCount(PNLF_SPAN))).toBeCloseTo(x, 5);
  });
  it('follows the measured hydrogen brightness with radius', () => {
    expect(haLum(0.1) / 7e34).toBeCloseTo(1, 0);
    expect(haLum(0.9) / 2e33).toBeCloseTo(1, 0);
  });
});

describe('a galaxy of them', () => {
  let ctx: GalaxyStructureContext, p: PnPopulation;
  const at = (i: number, a: number) => p.data[i * PN_FLOATS + a]!;
  beforeAll(() => {
    ctx = generateProceduralSplats(findScenario('milky_way')!.params).structureCtx;
    p = planetaryNebulae(ctx);
  });

  it('has the Milky Way\'s 24,000 +- 4000', () => {
    expect(p.count / stellarBudget(ctx.params).stellarMass / 4.1e-7).toBeCloseTo(1, 2);
    expect(p.count).toBeGreaterThan(20000); expect(p.count).toBeLessThan(28000);
  });
  it('has radii even up to 0.9 pc and the measured shape shares', () => {
    const r = Array.from({ length: p.count }, (_, i) => at(i, 3));
    expect(Math.max(...r)).toBeLessThanOrEqual(0.9);
    for (const x of [0.2, 0.4, 0.6, 0.8]) expect(r.filter(v => v < x).length / p.count).toBeCloseTo((x - 0.04) / 0.86, 1.5);
    const kinds = Array.from(p.ids, id => nebulaClass(id).kind), share = (k: string) => kinds.filter(x => x === k).length / p.count;
    expect(share('round')).toBeCloseTo(0.19, 1); expect(share('bipolar')).toBeCloseTo(0.26, 1);
  });
  it('sits in the old disc, bipolar ones lower', () => {
    const kpc = ctx.gas!.kpcPerUnit, mean: Record<string, number[]> = { bipolar: [], round: [] };
    for (let i = 0; i < p.count; i++) if (Math.hypot(at(i, 0), at(i, 1)) > 1.1) mean[nebulaClass(p.ids[i]!).kind]?.push(
      Math.abs(at(i, 2) - evalDiscWarpZ(ctx, Math.hypot(at(i, 0), at(i, 1)), Math.atan2(at(i, 1), at(i, 0)))) * kpc
    );
    const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
    expect(Math.abs(avg(mean['bipolar']!) / 0.285 - 1)).toBeLessThan(0.08);
    expect(Math.abs(avg(mean['round']!) / 0.424 - 1)).toBeLessThan(0.08);
  });
  it('draws the [O III] function', () => {
    const mags = Array.from({ length: p.count }, (_, i) => -2.5 * Math.log10(at(i, 4) / o3Lum(0)));
    expect(Math.min(...mags)).toBeGreaterThan(PN_CUTOFF);
    for (const x of [1, 2.5, 5]) expect(mags.filter(m => m < PN_CUTOFF + x).length / p.count).toBeCloseTo(pnlfCount(x) / pnlfCount(PNLF_SPAN), 2);
    const top = mags.filter(m => m < PN_CUTOFF + 2.5).length;
    expect(top).toBeGreaterThan(1000); expect(top).toBeLessThan(2700);
    expect(PNLF_SLOPE).toBe(0.307);
  });
  it('places the bulge share of nebulae in the bulge', () => {
    const inBulge = p.bulge.reduce((s, x) => s + x, 0) / p.count; expect(inBulge).toBeCloseTo(stellarBudget(ctx.params).bulgeFraction, 1);
  });
});

describe('globules', () => {
  const some = Array.from({ length: 60 }, (_, i) => i + 1).filter(id => globules(drawNebula(id)).list.length);
  it('belong to about half of all nebulae, share out the light they give, and take little of the nebula', () => {
    expect(some.length).toBeGreaterThan(18); expect(some.length).toBeLessThan(42);
    for (const id of some) {
      const { list, share } = globules(drawNebula(id));
      expect(list.reduce((s, g) => s + g.light, 0)).toBeCloseTo(1, 9); expect(share).toBeGreaterThan(0); expect(share).toBeLessThanOrEqual(0.12);
    }
  });
});

it('keeps the whole of every light in the coarse copy of a map', () => {
  for (const [n, m] of [[96, 40], [160, 60]] as const) {
    const t = pnTexels(5, n, m), C = PN_COARSE, vol = sliceVolumes(C.m), sum = [0, 0, 0];
    for (let k = 0; k < C.m; k++) for (let j = 0; j < C.n; j++) for (let i = 0; i < C.n; i++) for (let c = 0; c < 3; c++)
      sum[c]! += PN_UNIT * f16BitsToF32(t.coarse[4 * ((k * (C.n + 2) + j + 1) * (C.n + 2) + i + 1) + c]!) * texelShare(i, j, C.n) * vol[k]!;
    for (const x of sum) expect(x).toBeCloseTo(1, 1.7);
  }
});
