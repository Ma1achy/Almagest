import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import varyWgsl from '../../src/flora/vary.wgsl?raw';
import { FARTHEST, density, leanIn, numberIn, numberOf, packed, topless, vary, yields, type Lean } from '../../src/flora/vary';
import { SPECIES } from '../../src/flora/old/species';
import { POOL, pooled, pooledForms, type Stem } from '../../src/flora/sites/wood';
import { formOf } from '../../src/kinds/tree/form';
import { library } from '../../src/kinds/far-wood/index';
import { tree, treeAt, treeOf } from '../../src/kinds/tree/index';
import { formsOf } from '../../src/kinds/tree/sown';

const u = (i: number, k: number) => (i * [0.618034, 0.754878, 0.569840, 0.8191725][k]! + 0.1 * k) % 1, F = { R: 5, H: 18 };
const points = Array.from({ length: 160 }, (_, i) => { const r = F.R * u(i, 0), a = 6.283 * u(i, 1); return [r * Math.cos(a), r * Math.sin(a), F.H * u(i, 2)] as const; });
const stem = (id: number, age = 0.8, crowd = 0.2): Stem => ({ x: 0, y: 0, z: 0, S: SPECIES.birch!, age, crowd, side: [0, 0, 0], lean: 0, T: 10, wet: 0.5, yaw: 0.3, id, bush: false } as unknown as Stem);

describe('the number of a tree', () => {
  it('moves every point alike in the shader and here', () => {
    const asks = points.map((p, i) => ({ p, what: i % 9 ? packed(numberOf(i * 7919), [0.08 * (u(i, 3) - 0.5), 0.06 * (u(i, 0) - 0.5)]) : 0 })), ps = new Float32Array(4 * asks.length), ws = new Uint32Array(asks.length), got = new Float32Array(4 * asks.length); asks.forEach(({ p, what }, i) => { ps.set(p, 4 * i); ws[i] = what; });
    new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read> ps: array<vec4f>;\n@group(0) @binding(1) var<storage, read> ws: array<u32>;\n@group(0) @binding(2) var<storage, read_write> got: array<vec4f>;\n${varyWgsl}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let q = vary_place(ps[id.x].xyz, ws[id.x], ${F.R.toFixed(1)}, ${F.H.toFixed(1)}); got[id.x] = vec4f(q.xyz, vary_density(ws[id.x])); }`))
      .dispatchWorkgroups('main', [asks.length, 1, 1], { 0: { 0: ps, 1: ws, 2: got } });
    asks.forEach(({ p, what }, i) => { const q = vary(p, numberIn(what), F, leanIn(what)); for (let c = 0; c < 3; c++) expect(Math.abs(got[4 * i + c]! - q[c]!), `${i} ${c}`).toBeLessThan(2e-3); expect(got[4 * i + 3]!).toBeCloseTo(density(numberIn(what)), 5); });
  });
  it('0 leaves the form as it grew, and no other lifts a tree off its foot, thins its stem or throws a bough out of bounds', () => {
    for (const p of points) expect(vary(p, 0, F)).toEqual([...p]);
    for (let i = 1; i < 400; i++) { const n = numberOf(i), lean: Lean = [0.09 * Math.cos(i), 0.09 * Math.sin(i)]; expect(vary([0, 0, 0], n, F, lean).every(x => Math.abs(x) < 1e-9)).toBe(true); const a = vary([0.1, 0, 2], n, F), b = vary([-0.1, 0, 2], n, F); expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(0.2, 2); for (const p of points) expect(Math.hypot(...vary(p, n, F, lean))).toBeLessThan(FARTHEST * Math.max(1, Math.hypot(...p)) + 1e-9); }
  });
  it('breaks the top of one tree in some three hundred', () => { let n = 0; for (let i = 0; i < 60000; i++) if (topless(numberOf(i * 31 + 5))) n++; expect(60000 / n).toBeGreaterThan(200); expect(60000 / n).toBeLessThan(450); });
  it('spires hardly lean', () => { expect(yields(SPECIES.spruce!)).toBeLessThan(0.2 * yields(SPECIES.oak!)); });
});
describe('the pool', () => {
  it('near and far have the same shapes, in the same order, and none of the living lost its top', () => {
    for (const bush of [false, true]) { const all = pooledForms(SPECIES.birch!, bush), far = formsOf({ species: 'birch', style: bush ? 'low' : 'pool', g: 10 }); expect(far.map(f => f.as)).toEqual(all.map(a => a.as)); expect(far.map(f => f.stand)).toEqual(all.map(a => a.stand)); expect(all.length).toBeLessThan(256); expect(all.length).toBe(bush ? POOL : 56); }
    const seen = new Set<number>(); for (let i = 0; i < 4000; i++) { const p = pooled(stem(i * 2654435761 >>> 0, 0.05 + 1.1 * u(i, 0), u(i, 1))); seen.add(p.far); expect(p.E).toBe(pooled(stem(i * 2654435761 >>> 0, 0.05 + 1.1 * u(i, 0), u(i, 1))).E); expect(pooledForms(SPECIES.birch!, false)[p.far]!.as).toEqual(p.E); } expect(seen.size).toBeGreaterThan(48);
    for (let v = 0; v < POOL; v++) { const { K } = formOf({ species: 'spruce', g: 10, ...(({ as, stand }) => ({ as, stand }))(pooledForms(SPECIES.spruce!, false)[2 * 2 * POOL + v]!) }); expect(Math.max(...K.P.filter((_, i) => K.r[i]! > 0).map(p => p[2]))).toBeGreaterThan(0.97 * K.H); }
    const { as, stand } = pooledForms(SPECIES.spruce!, false)[52]!, { K } = formOf({ species: 'spruce', g: 10, as, stand }); expect(Math.max(...K.P.filter((_, i) => K.r[i]! > 0).map(p => p[2]))).toBeLessThan(0.8 * K.H);
  }, 120000);
  it('the far wood bends a shape by the same radius and height as the near tree', () => {
    const forms = formsOf({ species: 'elder', style: 'low', g: 10 }), words = library({ species: 'elder', style: 'low', g: 10 }).words, f = new Float32Array(words.buffer); forms.forEach((k, i) => { const t = treeAt(0, { frame: 'x', offset: [0, 0, 0] } as never, k, 1, 0.5).data, o = words[2]! + 8 * i; expect(f[o + 1]).toBeCloseTo(t.crown[2], 4); expect(f[o + 2]).toBeCloseTo(t.crown[0], 4); });
  }, 120000);
  it('a bunch of leaves stays inside the ball that its run says, and a tree without a number keeps its runs', () => {
    const { E, variant } = pooled(stem(4242)), key = { species: 'birch', stand: variant, g: 10, as: E }, what = packed(numberOf(4242), [0.03, -0.02]), t = treeAt(0, { frame: 'x', offset: [0, 0, 0] } as never, key, 1, 0.5, 0, 1, what), plain = treeAt(0, { frame: 'x', offset: [0, 0, 0] } as never, key, 1, 0.5), form = formOf(key), runs = tree.groupsOf!(t)!;
    expect(tree.groupsOf!(plain)).toBe(plain.groups); expect(plain.data).not.toHaveProperty('vary'); expect(runs.length).toBe(t.groups!.length); expect(tree.groupsOf!(t)).toBe(runs);
    form.bunches.forEach((_, i) => { const r = runs[i + 1]!; form.puts.slice(64 * i, 64 * i + 64).forEach(p => { if (!p) return; const q = vary(p.at, numberIn(what), { R: t.data.crown[0], H: t.data.crown[2] }, leanIn(what)); expect(Math.hypot(q[0] - r.at[0], q[1] - r.at[1], q[2] - r.at[2])).toBeLessThan(r.reachM); expect(Math.hypot(...q)).toBeLessThan(t.data.reachM); }); });
  }, 60000);
  it('a stem of a place that somebody drew has no number', () => { expect(treeOf(0, { frame: 'x', offset: [0, 0, 0] } as never, stem(77)).data).not.toHaveProperty('vary'); });
});
