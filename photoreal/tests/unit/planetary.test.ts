import { beforeAll, describe, expect, it } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { stellarBudget } from '../../src/photometric/physics/galaxy-model';
import { haLum, o3Lum, planetaryNebulae, pnlfCount, pnlfMag, PN_CUTOFF, PN_FLOATS, PNLF_SLOPE, PNLF_SPAN, type PnPopulation } from '../../src/photometric/physics/planetary/population';
import { drawNebula, nebulaClass, nebulaGas, nebulaMap, octDir, octUv, rnd, texelShare } from '../../src/photometric/physics/planetary/shape';
import { ATLAS } from '../../src/photometric/volume/hii-gpu';
import { choosePn, pnPrims, pnSlots, type PnGalaxy } from '../../src/photometric/volume/pn-gpu';
import { pnChord, pnSteps, pnTexels } from '../../src/photometric/volume/pn-map';
import { VT_PN_ROWS, VtNodeWord } from '../../src/photometric/volume/layout';
import { attachPrims } from '../../src/photometric/volume/prims';
import { VtTree } from '../../src/photometric/volume/tree';
import { evalDiscWarpZ, type GalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';

describe('one nebula', () => {
  it('is the same object as in tools/planetary/pn.cpp (./pn probe SEED)', () => {
    const cpp = [
      [1, 0.556709408, 3.83686559, 0.181704583, 0.295912542, 0.0604206335, 0.190185752, 1.64109416, 1.08902878, 0.0815623655, 0.169647876, 0.0358105502, 0.0913258202, 0.0475100148, 0.0287245345],
      [5, 0.0764262837, 3.76811427, 0.209675369, 1.64285171, 1.78696973, 2.80680637, 0.276383218, 0.0309104553, 0.027057687, 0.0231309145, 0.0126221885, 0.0148108891, 0.0149486572, 0.00923313855],
      [12, 0.408094841, 2.82969668, 0.188444498, 0.265861953, 0.205141239, 0.175148952, 0.192376776, 0.462375715, 0.621867584, 0.871383936, 0.545370604, 0.565120726, 0.178286812, 0.0037402301],
      [21, 0.672957476, 4.10917287, 0.0247650219, 0.0838677052, 1.20539435, 0.0366695494, 0.0610515412, 0.0332597364, 0.0464398967, 0.0909832024, 0.0190558399, 0.552699782, 0.0116802525, 0.0411670516],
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
    // Per direction, since a dense waist holds [N II] closer in than the lobes' [O III]; and [N II] only for nebulae that
    // use up their light. In thinner ones it sits in clumps at any depth.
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
        all += share; if (he! < o3!) inner += share; if (N.q < 0.9) { thick += share; if (o3! < n2!) outer += share; }
      }
    }
    expect(inner / all).toBeGreaterThan(0.95);
    expect(outer / thick).toBeGreaterThan(0.6);
  });

  it('keeps its light on screens of every size', () => {
    // From 24 pixels across; smaller ones are drawn as a Gaussian of the same light (vt_pn_glow's show).
    for (const id of [1, 5, 12]) {
      const t = pnTexels(id, 48, 44);
      const totals: number[][] = [];
      for (const pixels of [24, 60]) {
        const px = 2 * t.rOutPc / pixels, sum = [0, 0, 0];
        // 16 rays per pixel, as jittered frames build up.
        for (let j = 0; j < 4 * pixels; j++) for (let i = 0; i < 4 * pixels; i++) {
          const I = pnChord(t, -t.rOutPc + (i + 0.5) * px / 4, -t.rOutPc + (j + 0.5) * px / 4, px, rnd(id, i * 977 + j));
          for (let c = 0; c < 3; c++) sum[c]! += I[c]! * px * px / 16;
        }
        totals.push(sum);
      }
      for (const s of totals) for (const x of s) expect(Math.abs(x - 1)).toBeLessThan(0.02);
    }
  });

  it('fits every map into its atlas layer', () => {
    const { slots, rows } = pnSlots(ATLAS.width);
    expect(rows).toBeLessThanOrEqual(ATLAS.height);
    for (const { n, m, y } of slots) expect(y + Math.ceil(m / Math.floor(ATLAS.width / (n + 2))) * (n + 2)).toBeLessThanOrEqual(rows);
    const t = pnTexels(3, 16, 12);
    expect(t.width).toBeLessThanOrEqual(ATLAS.width); expect(t.texels.length).toBe(4 * t.width * t.height);
  });

  it('never needs more than 40 steps, two reads each', () => {
    expect(pnSteps(2, 1, 1e-9)).toBe(40);
    expect(pnSteps(2, 1, 0.1)).toBe(14);
    expect(pnSteps(0.01, 1, 1e-9)).toBe(4);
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
  let ctx: GalaxyStructureContext, p: PnPopulation, g: PnGalaxy;
  const at = (i: number, a: number) => p.data[i * PN_FLOATS + a]!;
  beforeAll(() => {
    ctx = generateProceduralSplats(findScenario('milky_way')!.params).structureCtx;
    p = planetaryNebulae(ctx);
    g = { ...p, pc: 1000 * ctx.gas!.kpcPerUnit, unit: [1, 1, 1] };
  }, 120000);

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
    for (let i = 0; i < p.count; i++) if (Math.hypot(at(i, 0), at(i, 1)) > 1.1) mean[nebulaClass(p.ids[i]!).kind]?.push(Math.abs(at(i, 2) - evalDiscWarpZ(ctx, Math.hypot(at(i, 0), at(i, 1)), Math.atan2(at(i, 1), at(i, 0)))) * kpc);
    const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
    // About 2000 and 1400 of them: 2 to 3 % noise.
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

  it('hands on all its light from any place, far or near', () => {
    const total = [4, 5, 6, 7].map(a => { let s = 0; for (let i = 0; i < p.count; i++) s += at(i, a); return s; });
    for (const eye of [[0, 0, 30], [3, 0, 0.2], [at(7, 0) + 1e-5, at(7, 1), at(7, 2)]] as [number, number, number][]) {
      const c = choosePn(g, eye, 1024, 512), { rows, prims } = pnPrims(g, c, 100);
      expect(c.singles.length).toBe(1024); expect(prims.length).toBeLessThanOrEqual(1536);
      const s = [0, 0, 0, 0];
      for (let k = 0; k < prims.length; k++) for (let a = 0; a < 4; a++) s[a]! += rows[4 * VT_PN_ROWS * k + a]! * (a === 3 ? 1e6 : 1);
      s.forEach((x, a) => expect(x / total[a]!).toBeCloseTo(1, 3));
    }
    // The one beside the eye is drawn by itself.
    expect([...choosePn(g, [at(7, 0) + 1e-5, at(7, 1), at(7, 2)], 1024, 512).singles]).toContain(7);
  });

  it('reaches every node that a pixel-wide point can touch', () => {
    const tree = new VtTree(), id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    tree.addSystem({ rotation: id, scale: 1, translation: [0, 0, 0], aabbLo: [-1, -1, -1], aabbHi: [1, 1, 1], rootLevel: 0, maxLevel: 4, kpcPerUnit: 1, tableRow: 0, lightRow: 0 });
    const root = tree.box(tree.roots[0]!.first), x = root.lo[0] + root.edge * (1 - 1e-4);
    const prims = pnPrims({ count: 1, data: Float32Array.of(x, root.lo[1] + 0.5 * root.edge, root.lo[2] + 0.5 * root.edge, 0.5, 1, 1, 1, 1), ids: Uint32Array.of(1), pc: 1e4, unit: [1, 1, 1] },
      { singles: Uint32Array.of(0), groups: new Float32Array(0) }, 0).prims;
    attachPrims(tree, 0, prims);
    const [nx] = tree.roots[0]!.dims, has = (n: number) => tree.word(n, VtNodeWord.prims) >>> 20;
    expect(has(tree.roots[0]!.first)).toBe(1);
    if (nx! > 1) expect(has(tree.roots[0]!.first + 1)).toBe(1);
  });
});
