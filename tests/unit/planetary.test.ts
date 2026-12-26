import { beforeAll, describe, expect, it, vi } from 'vitest';
import { findScenario } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { stellarBudget } from '../../src/makers/galaxy/physics/galaxy-model';
import { haLum, o3Lum, planetaryNebulae, pnlfCount, pnlfMag, PN_CUTOFF, PN_FLOATS, PNLF_SLOPE, PNLF_SPAN, type PnPopulation } from '../../src/makers/galaxy/physics/planetary/population';
import { drawNebula, globules, nebulaClass, nebulaGas, nebulaMap, octDir, octUv, rnd, sliceVolumes, texelShare } from '../../src/makers/galaxy/physics/planetary/shape';
import { choosePn, globuleRows, pnGalaxy, pnLeft, pnPrims, pnSlots, pnSmooth, PN_ATLAS, VtPn, type PnGalaxy } from '../../src/kinds/nebula/pn-gpu';
import { f16BitsToF32 } from '../../src/makers/galaxy/procedural-half';
import { PN_COARSE, PN_UNIT, pnChord, pnSteps, pnTexels } from '../../src/kinds/nebula/pn-map';
import { VT_PN_ROWS, VtNodeWord } from '../../src/engine/volume/layout';
import { attachPrims } from '../../src/engine/volume/prims';
import type { VtTiles } from '../../src/engine/volume/tiles';
import { VtTree } from '../../src/engine/volume/tree';
import { evalDiscWarpZ, type GalaxyStructureContext } from '../../src/makers/galaxy/subsystems/galaxy-field';

describe('one nebula', () => {
  it('is the same object as in tools/planetary/pn.cpp (./pn probe SEED)', () => {
    const cpp = [
      [1, 0.556709408, 5.22512426, 0.094932086, 0.295112569, 0.0564294673, 0.156752917, 0.212244335, 0.223484523, 0.12427339, 0.0673160687, 0.0279488191, 0.0814586953, 0.0311546354, 0.0281349969],
      [5, 0.0764262837, 3.76688254, 0.185096407, 1.65322117, 2.05979975, 3.51522499, 0.0559111823, 0.0312949752, 0.0369429607, 0.0225597752, 0.0115370612, 0.0129792894, 0.0162378964, 0.0090012092],
      [12, 0.408094841, 2.24585561, 0.0961486029, 0.0736113162, 0.086624839, 0.108557171, 0.0918457546, 0.158199265, 0.00688242572, 0.212743603, 0.0321369276, 0.00633992362, 0.00464203711, 0.00315831977],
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
        all += share; if (he! < o3!) inner += share; if (N.q < 0.9) { const lit = share * w[2]!; thick += lit; if (o3! < n2!) outer += lit; }
      }
    }
    expect(inner / all).toBeGreaterThan(0.95);
    // Weighted by the [N II] light itself: thin directions that let the star's light out hold hardly any, at any depth.
    expect(outer / thick).toBeGreaterThan(0.85);
  });

  it('keeps its light on screens of every size', () => {
    // From 24 pixels across; smaller ones are drawn as a Gaussian of the same light (vt_pn_glow's show).
    for (const id of [1, 5, 12]) {
      const t = pnTexels(id, 48, 44);
      const totals: number[][] = [];
      for (const pixels of [24, 60]) {
        const px = 2 * t.rOutPc / pixels, sum = [0, 0, 0];
        // As jittered frames build up; where faint lobes reach far, the bright heart covers few pixels and needs many rays:
        // 16 a pixel leave a scatter of a tenth at 24 pixels across, not a loss.
        const q = pixels < 30 ? 24 : 4;
        for (let j = 0; j < q * pixels; j++) for (let i = 0; i < q * pixels; i++) {
          const I = pnChord(t, -t.rOutPc + (i + 0.5) * px / q, -t.rOutPc + (j + 0.5) * px / q, px, rnd(id, i * 977 + j));
          for (let c = 0; c < 3; c++) sum[c]! += I[c]! * px * px / (q * q);
        }
        totals.push(sum);
      }
      // At 24 pixels across, thin shells and single lobes are narrower than a step.
      totals.forEach((s, i) => s.forEach(x => expect(Math.abs(x - 1)).toBeLessThan([0.07, 0.03][i]!)));
    }
  });

  it('fits every map into its atlas', () => {
    const slots = pnSlots();
    slots.forEach((a, i) => {
      expect(a.x + a.n + 2).toBeLessThanOrEqual(PN_ATLAS[0]); expect(a.y + a.n + 2).toBeLessThanOrEqual(PN_ATLAS[1]); expect(a.m).toBeLessThanOrEqual(PN_ATLAS[2]);
      for (const b of slots.slice(0, i)) expect(a.x >= b.x + b.n + 2 || b.x >= a.x + a.n + 2 || a.y >= b.y + b.n + 2 || b.y >= a.y + a.n + 2).toBe(true);
    });
    // This one has knots of [N II] past what a half float holds.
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

  it('gives all its light to the old stars, and draws alone what can be seen as a thing of its own', () => {
    const sums = pnSmooth(g), per = [1, 1, 1, 1e-6];
    for (let a = 0; a < 4; a++) { let all = 0; for (let i = 0; i < p.count; i++) all += at(i, 4 + a) * per[a]!; expect((sums[a]! + sums[4 + a]! + sums[8 + a]!) / all).toBeCloseTo(1, 9); }
    const inBulge = p.bulge.reduce((s, x) => s + x, 0) / p.count; expect(inBulge).toBeCloseTo(stellarBudget(ctx.params).bulgeFraction, 1);
    // From outside at half of 1512 x 945 none is a tenth of a pixel; beside the Sun those near the eye are drawn, a small part of all light.
    const pix = 2 / 1298; expect(choosePn(g, [0, 0, 8], 1024, pix).singles).toHaveLength(0);
    const c = choosePn(g, [1.7346, 0, .0044], 1024, pix); expect(c.singles.length).toBeGreaterThan(100);
    const own = [...c.singles].reduce((s, i, k) => s + c.shown[k]! * at(i, 5), 0) / Array.from({ length: p.count }, (_, i) => at(i, 5)).reduce((s, x) => s + x, 0);
    expect(own).toBeLessThan(.08);
    // What they show is taken off the old stars' share: all light is there once, within a hundredth of the nebulae's own.
    for (const [eye, size] of [[[1.7346, 0, .0044], 1298], [[1.7346, 0, .0044], 5192], [[.05, 0, .01], 1298], [[0, 0, 8], 1298]] as [[number, number, number], number][]) {
      const chosen = choosePn(g, eye, 1024, 2 / size), left = pnLeft(g, chosen), { rows } = pnPrims(g, chosen, 0);
      for (let a = 0; a < 4; a++) {
        const smooth = sums[a]! + sums[4 + a]! + sums[8 + a]!; let alone = 0; for (let k = 0; k < chosen.singles.length; k++) alone += rows[4 * VT_PN_ROWS * k + a]!;
        expect(Math.abs((smooth * left[a]! + alone) / smooth - 1)).toBeLessThan(.0101);
      }
    }
    // The one beside the eye is drawn by itself, and whole.
    const here = choosePn(g, [at(7, 0) + 1e-5, at(7, 1), at(7, 2)], 1024, pix), k = [...here.singles].indexOf(7); expect(k).toBeGreaterThanOrEqual(0); expect(here.shown[k]).toBe(1);
  });
  it('lets a nebula come in without a jump as the eye nears it', () => {
    const o = [at(7, 0), at(7, 1), at(7, 2)] as const, share = (far: number) => { const c = choosePn(g, [o[0] + far, o[1], o[2]], g.count, 2 / 1298), k = [...c.singles].indexOf(7); return k < 0 ? 0 : c.shown[k]!; };
    const edge = 2 * at(7, 3) / g.pc / (.1 * 2 / 1298); let was = 0;
    for (let x = 1.05; x > .3; x *= .99) { const s = share(edge * x); expect(s - was).toBeGreaterThanOrEqual(0); expect(s - was).toBeLessThan(.05); was = s; }
    expect(was).toBe(1);
  });

  it('reaches every node that a pixel-wide point can touch', () => {
    const tree = new VtTree(), id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    tree.addSystem({ rotation: id, scale: 1, translation: [0, 0, 0], aabbLo: [-1, -1, -1], aabbHi: [1, 1, 1], rootLevel: 0, maxLevel: 4, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
    const root = tree.box(tree.roots[0]!.first), x = root.lo[0] + root.edge * (1 - 1e-4);
    const prims = pnPrims({ count: 1, data: Float32Array.of(x, root.lo[1] + 0.5 * root.edge, root.lo[2] + 0.5 * root.edge, 0.5, 1, 1, 1, 1), ids: Uint32Array.of(1), bulge: new Uint8Array(1), pc: 1e4, unit: [1, 1, 1] },
      { singles: Uint32Array.of(0), shown: Float32Array.of(1) }, 0).prims;
    attachPrims(tree, 0, prims);
    const [nx] = tree.roots[0]!.dims, has = (n: number) => tree.word(n, VtNodeWord.prims) >>> 20;
    expect(has(tree.roots[0]!.first)).toBe(1);
    if (nx! > 1) expect(has(tree.roots[0]!.first + 1)).toBe(1);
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
  it('are found in the cell of the sky grid a ray to them falls in, and fade out before they are smaller than a pixel', () => {
    const id = some[0]!, { list, share } = globules(drawNebula(id)), eye = [0.4, -3, 1.2] as [number, number, number], rows = globuleRows(id, eye, 1e-4)!;
    const ax = [...rows.slice(0, 3)], bx = [...rows.slice(4, 7)], half = rows[7]!, list0 = 8 + 1600, at0 = list0 + 6144;
    expect(rows[3]!).toBeCloseTo(share, 6);
    list.forEach((g, k) => {
      const to = g.at.map((x, i) => x - eye[i]!), l = Math.hypot(...to), w = to.map(x => x / l), d = g.at.reduce((s, x, i) => s + x * w[i]!, 0), n = g.at.map((x, i) => x - w[i]! * d);
      const c = [ax, bx].map(v => Math.floor((n.reduce((s, x, i) => s + x * v[i]!, 0) / half * 0.5 + 0.5) * 40)), v = rows[8 + c[0]! + 40 * c[1]!]!, from = Math.floor(v / 16), many = v % 16;
      if (many < 15) expect([...rows.slice(list0 + from, list0 + from + many)]).toContain(k);
      expect(rows[at0 + 12 * k + 3]).toBeCloseTo(g.size, 6);
    });
    expect(globuleRows(id, eye, 0.05)).toBeNull();
  });
});

it('adds up a whole elliptical without running past single precision', () => {
  // 45,000 nebulae: more than 3.4e38 erg/s together.
  const g = pnGalaxy(generateProceduralSplats(findScenario('elliptical')!.params).structureCtx)!, sums = Float32Array.from(pnSmooth(g));
  let all = 0; for (let i = 0; i < g.count; i++) all += g.data[i * PN_FLOATS + 5]!;
  expect((sums[1]! + sums[5]! + sums[9]!) * g.unit[1] / all).toBeCloseTo(1, 4);
});

it('shows the nebulae of an elliptical, also with its young regions switched off, and none with their own switch off', () => {
  const p = findScenario('elliptical')!.params, count = (more: object) => pnGalaxy(generateProceduralSplats({ ...p, ...more }).structureCtx)?.count ?? 0;
  expect(count({})).toBeGreaterThan(1000);
  expect(count({ enableHiiNebulae: false })).toBeGreaterThan(1000);
  expect(count({ smallNebulae: false })).toBe(0);
});

it('keeps the whole of every light in the coarse copy of a map', () => {
  for (const [n, m] of [[96, 40], [160, 60]] as const) {
    const t = pnTexels(5, n, m), C = PN_COARSE, vol = sliceVolumes(C.m), sum = [0, 0, 0];
    for (let k = 0; k < C.m; k++) for (let j = 0; j < C.n; j++) for (let i = 0; i < C.n; i++) for (let c = 0; c < 3; c++)
      sum[c]! += PN_UNIT * f16BitsToF32(t.coarse[4 * ((k * (C.n + 2) + j + 1) * (C.n + 2) + i + 1) + c]!) * texelShare(i, j, C.n) * vol[k]!;
    for (const x of sum) expect(x).toBeCloseTo(1, 1.7);
  }
});

it('keeps the map of a nebula until its finer one has come', async () => {
  // The device and the worker as far as the maps use them.
  const writes = new Map<number, number[]>(), jobs: { job: number; id: number; n: number; m: number }[] = [];
  vi.stubGlobal('GPUTextureUsage', {}); vi.stubGlobal('Worker', class { onmessage: ((e: unknown) => void) | null = null; constructor() { worker = this; } postMessage(j: (typeof jobs)[number]) { jobs.push(j); } });
  let worker!: { onmessage: ((e: unknown) => void) | null };
  const device = { createTexture: () => ({}), queue: { writeTexture() {}, writeBuffer: (_b: unknown, at: number, d: Float32Array) => writes.set(at / 16, [...d.slice(0, 4)]) } } as unknown as GPUDevice;
  const data = new Float32Array(PN_FLOATS); data.set([0, 0, 0, 0.3, 1, 1, 1, 1]);
  const pn = new VtPn(device, { texture: {}, room() {} } as unknown as VtTiles), g: PnGalaxy = { count: 1, data, ids: Uint32Array.of(3), bulge: new Uint8Array(1), pc: 1000, unit: [1, 1, 1] };
  pn.setScene([g], 100);
  const see = (px: number) => { const eye: [number, number, number] = [0, 0, 0.3 / 1000 / (0.002 * px)]; pn.choose(null!, [eye], 0.002); pn.maps(null!, [eye], 0.002); };
  const send = () => { const j = jobs.pop()!; worker.onmessage!({ data: { ...j, rOutPc: 0.5, rmsPc: 0.2, texels: new Uint16Array(0), coarse: new Uint16Array(0) } }); };
  const map = () => writes.get(101)?.[2] ?? 0;
  see(2.5); expect(jobs.map(j => j.n)).toEqual([96]); send(); expect(map()).toBe(96);
  see(70); expect(jobs.map(j => j.n)).toEqual([160]); expect(map()).toBe(96);
  send(); expect(map()).toBe(160);
  see(75); expect(map()).toBe(160); see(100); expect(map()).toBe(160);
  see(1); expect(map()).toBe(0);
  vi.unstubAllGlobals();
});
