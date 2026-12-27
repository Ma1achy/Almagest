import { beforeAll, describe, expect, it, vi } from 'vitest';
import { findScenario } from '../../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../../src/makers/galaxy/procedural';
import { planetaryNebulae, PN_FLOATS, type PnPopulation } from '../../../src/makers/galaxy/physics/planetary/population';
import { drawNebula, globules } from '../../../src/makers/galaxy/physics/planetary/shape';
import { globuleRows, pnPrims, pnSlots, pnSmooth, PN_ATLAS, VtPn } from '../../../src/kinds/nebula/pn-gpu';
import { choosePn, pnGalaxy, pnLeft } from '../../../src/engine/volume/pn-galaxy';
import type { PnGalaxy } from '../../../src/engine/volume/pn-galaxy';
import { VT_PN_ROWS, VtNodeWord } from '../../../src/engine/volume/layout';
import { attachPrims } from '../../../src/engine/volume/prims';
import type { VtTiles } from '../../../src/engine/volume/tiles';
import { VtTree } from '../../../src/engine/volume/tree';
import type { GalaxyStructureContext } from '../../../src/makers/galaxy/subsystems/galaxy-field';

describe('one nebula', () => {
  it('fits every map into its atlas', () => {
    const slots = pnSlots();
    slots.forEach((a, i) => {
      expect(a.x + a.n + 2).toBeLessThanOrEqual(PN_ATLAS[0]); expect(a.y + a.n + 2).toBeLessThanOrEqual(PN_ATLAS[1]); expect(a.m).toBeLessThanOrEqual(PN_ATLAS[2]);
      for (const b of slots.slice(0, i)) expect(a.x >= b.x + b.n + 2 || b.x >= a.x + a.n + 2 || a.y >= b.y + b.n + 2 || b.y >= a.y + a.n + 2).toBe(true);
    });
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

  it('gives all its light to the old stars, and draws alone what can be seen as a thing of its own', () => {
    const sums = pnSmooth(g), per = [1, 1, 1, 1e-6];
    for (let a = 0; a < 4; a++) { let all = 0; for (let i = 0; i < p.count; i++) all += at(i, 4 + a) * per[a]!; expect((sums[a]! + sums[4 + a]! + sums[8 + a]!) / all).toBeCloseTo(1, 9); }
    const pix = 2 / 1298; expect(choosePn(g, [0, 0, 8], 1024, pix).singles).toHaveLength(0);
    const c = choosePn(g, [1.7346, 0, .0044], 1024, pix); expect(c.singles.length).toBeGreaterThan(100);
    const own = [...c.singles].reduce((s, i, k) => s + c.shown[k]! * at(i, 5), 0) / Array.from({ length: p.count }, (_, i) => at(i, 5)).reduce((s, x) => s + x, 0);
    expect(own).toBeLessThan(.08);
    for (const [eye, size] of [[[1.7346, 0, .0044], 1298], [[1.7346, 0, .0044], 5192], [[.05, 0, .01], 1298], [[0, 0, 8], 1298]] as [[number, number, number], number][]) {
      const chosen = choosePn(g, eye, 1024, 2 / size), left = pnLeft(g, chosen), { rows } = pnPrims(g, chosen, 0);
      for (let a = 0; a < 4; a++) {
        const smooth = sums[a]! + sums[4 + a]! + sums[8 + a]!; let alone = 0; for (let k = 0; k < chosen.singles.length; k++) alone += rows[4 * VT_PN_ROWS * k + a]!;
        expect(Math.abs((smooth * left[a]! + alone) / smooth - 1)).toBeLessThan(.0101);
      }
    }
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

it('keeps the map of a nebula until its finer one has come', async () => {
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
