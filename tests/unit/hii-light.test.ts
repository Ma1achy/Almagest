import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import front from '../../src/kinds/nebula/shaders/hii-front.wgsl?raw';
import marchOnly from '../../src/kinds/nebula/shaders/hii-march.wgsl?raw';
import { findScenario, withGenerator } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { leakedPhotons, meanFront, RIM_MEAN, shareFronts, type HiiCluster } from '../../src/makers/galaxy/scene/hii-clusters';
import { hiiScene } from '../../src/kinds/nebula/hii-gpu';
import { regionScore, rowShares, type RegionLight } from '../../src/engine/volume/hii-light';
import { nebularGroupLight } from '../../src/makers/galaxy/spectra';
import { defaultSessionState } from '../../src/session/renderer-session';
import { HiiRows, VT_HII_ROWS } from '../../src/engine/volume/layout';
import type { GalaxyStructureContext } from '../../src/makers/galaxy/subsystems/galaxy-field';
import { regionSums } from '../../src/engine/volume/prims';
import type { VtPrimSource } from '../../src/engine/volume/prim-source';
import { vtVoxel } from '../../src/universe/lattice';

const march = front + marchOnly;
const fn = (name: string) => { const i = march.indexOf(`fn ${name}(`); return march.slice(i, march.indexOf('\n}', i) + 2); };

it('averages a region\'s light along a ray exactly: cells add up to the whole, and to nothing past its reach', () => {
  // Cells of a ray passing at b, then the whole ray at once.
  const cells = 12, reach = 300, near = 40, b = [5, 60, 280];
  const code = `@group(0) @binding(0) var<storage, read_write> out: array<f32>;
${fn('hii_taper')}\n${fn('hii_chord')}
@compute @workgroup_size(1) fn main() {
${b.map((x, k) => Array.from({ length: cells + 1 }, (_, i) => {
    const [s0, s1] = i < cells ? [-400 + 800 * i / cells, -400 + 800 * (i + 1) / cells] : [-1000, 1000];
    return `out[${k * (cells + 1) + i}] = hii_chord(${s0.toFixed(4)}, ${s1.toFixed(4)}, ${(x * x).toFixed(1)}, ${(reach ** 2).toFixed(1)}, ${(reach ** 2).toFixed(1)}) - hii_chord(${s0.toFixed(4)}, ${s1.toFixed(4)}, ${(x * x).toFixed(1)}, ${(near ** 2).toFixed(1)}, ${(reach ** 2).toFixed(1)});`;
  }).join('\n')).join('\n')}
}`;
  const out = new Float32Array(b.length * (cells + 1));
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [out] });
  b.forEach((x, k) => {
    const row = Array.from(out.subarray(k * (cells + 1), (k + 1) * (cells + 1))), all = row.pop()!;
    let sum = 0;
    for (let s = -400; s < 400; s += .1) { const r2 = x * x + (s + .05) ** 2; if (r2 > near ** 2 && r2 < reach ** 2) sum += (1 - r2 / reach ** 2) ** 2 / r2 * .1; }
    expect(row.reduce((a, v) => a + v, 0)).toBeCloseTo(all, 5);
    expect(Math.abs(all / sum - 1)).toBeLessThan(.02);
    expect(row[0]).toBe(0);
  });
});

it('keeps the diffuse layer\'s total: what halos take, the wide layer gives', () => {
  const ctx = generateProceduralSplats({ ...findScenario('milky_way')!.params }).structureCtx!;
  const scene = hiiScene([{ ctx, kept: 1 }], 0), leaked = scene.regions.reduce((a, r) => a + leakedPhotons(r.c), 0);
  // One region in an even layer: its halo integrates to its share.
  let halos = 0;
  scene.regions.forEach(r => {
    const o = 4 * VT_HII_ROWS * r.row, R = scene.rows[o + HiiRows.float('place', 'reach')]!, light = scene.rows[o + HiiRows.float('own', 'halo')]!, lit = .925 * 1.3 * Math.min(2.6 * r.radius, 1.2 * r.rMax);
    let all = 0, kept = 0;
    for (let k = 0; k < 2000; k++) { const d = (k + .5) / 2000 * R, w = light * (1 - (d / R) ** 2) ** 2, x = w / (d * d + lit * lit / 4 + 1); all += w; kept += x / (1 + x / 20) * d * d; }
    halos += leakedPhotons(r.c) * (1 - Math.exp(-R / 1000)) * kept / all;
  });
  expect(halos / leaked).toBeCloseTo(scene.light[0]!.near, 2);
  expect(scene.light[0]!.near).toBeLessThan(.5);
});

const made = new Map<number, { ctx: GalaxyStructureContext; kept: number }>(), galaxy = (seed: number) => { const g = made.get(seed) ?? make(seed); made.set(seed, g); return g; };
const make = (seed: number) => ({ ctx: generateProceduralSplats({ ...findScenario('milky_way')!.params, seed }).structureCtx!, kept: 1 });
let two: ReturnType<typeof hiiScene> | undefined;
const pair = () => two ??= hiiScene([galaxy(101), galaxy(202)], 0);
it('gives a galaxy the same light with or without others beside it: those without rows of their own stay as light', () => {
  const a = galaxy(101), b = galaxy(202), both = pair(), rows = [hiiScene([a], 0), hiiScene([b], 0)];
  const light = (list: VtPrimSource[]) => [0, 1, 2, 3, 4].map(k => list.reduce((t, p) => t + p.sum!.light[k]!, 0));
  rows.forEach((one, s) => {
    expect(both.prims[s]!.length).toBe([a, b][s]!.ctx.hii!.clusters.length);
    light(both.prims[s]!).forEach((x, k) => expect(x / light(one.prims[0]!)[k]!).toBeCloseTo(1, 9));
    expect(both.regions.filter(r => r.system === s).every(r => one.regions.some(o => o.c.id === r.c.id && o.radius === r.radius))).toBe(true);
  });
});

it('gives rows to the regions that show most from the eye, none missing near it, and lets them come and go as their summed light', () => {
  // More regions than seats: the measured generator has them.
  const { regions } = hiiScene([101, 202].map(seed => ({ ctx: generateProceduralSplats({ ...withGenerator(findScenario('milky_way')!.params, 'measured'), seed }).structureCtx!, kept: 1 })), 0), most = 1000;
  const from = (eye: [number, number, number]) => rowShares(Float64Array.from(regions, r => regionScore(r, r.system ? [30, 0, 0] : eye)), most);
  // Beside the faintest region of the first galaxy it is drawn whole, though by its light it would be the last.
  const faint = regions.filter(r => r.system === 0).reduce((a, r) => r.c.q < a.c.q ? r : a), i = regions.indexOf(faint), c = faint.c.centre;
  expect(from([c[0], c[1], c[2] + 60 / faint.pc])[i]).toBe(1);
  expect(from([0, 0, 8])[i]).toBe(0);
  // On a way through the disc: never more than there are seats, and a step of 1 % of the way there changes no share by much.
  let was: Float32Array | null = null;
  for (let k = 0; k <= 400; k++) {
    const share = from([c[0], c[1], c[2] + 3 * .985 ** k]);
    expect(share.reduce((n, x) => n + +(x > 0), 0)).toBeLessThanOrEqual(most);
    if (was) expect(share.reduce((m, x, j) => Math.max(m, Math.abs(x - was![j]!)), 0)).toBeLessThan(0.12);
    was = share;
  }
  // All of them when there is room.
  expect(rowShares(new Float64Array(5), most)).toEqual(new Float32Array(5).fill(1));
});

const evenCuts = (generator: 'accepted' | 'measured') => () => {
  const all = (generator === 'accepted' ? pair() : hiiScene([101, 202].map(seed => ({ ctx: generateProceduralSplats({ ...withGenerator(findScenario('milky_way')!.params, 'measured'), seed }).structureCtx!, kept: 1 })), 0)).prims.map(p => p.map(q => q.sum!)), one = all[0]!;
  const total = (list: RegionLight[]) => [0, 1, 2, 3, 4].map(k => list.reduce((t, r) => t + r.light[k]!, 0));
  // What a node of this level holds: hydrogen light, its other groups over it, stars; squared widths; place.
  const held = (list: RegionLight[], level: number, leaf = false) => { const { sums, kept } = regionSums(list, level, leaf);
    return [...sums.map(p => ({ at: p.centre, light: [p.rows![0]![0]! * p.params![3]!, p.params![3]!, p.rows![0]![2]! * p.params![3]!, p.rows![1]![0]! * p.params![3]!, p.rows![1]![1]!], s2: p.params![0]! })),
      ...[...kept].map(r => ({ at: r.at, light: r.light as number[], s2: 0.2 * r.radius ** 2 }))]; };
  for (const list of [one, ...all]) {
    const want = total(list), levels = [0, 2, 4, 6, 8];
    const counts = levels.map(level => { const h = held(list, level); [0, 1, 2, 3, 4].forEach(k => expect(h.reduce((t, x) => t + x.light[k]!, 0) / want[k]!).toBeCloseTo(1, 9)); return h.length; });
    held(list, 3, true).forEach(x => expect(x.s2).toBeGreaterThan(0));
    // Coarser nodes hold fewer. The accepted look has a fifth of the regions over the same disc, so fewer of them share a node: 242 nodes
    // for its 313, against some 700 allowed for the measured 1500.
    expect(counts[0]!).toBeLessThan((generator === 'accepted' ? 0.8 : 0.5) * list.length); counts.slice(1).forEach((n, i) => expect(n).toBeGreaterThanOrEqual(counts[i]!));
  }
  // Face on, at the footprint where the read level changes, both levels as pixels of that size show them.
  for (const level of [1, 3, 5]) {
    const fp = vtVoxel(level) / 2, N = 160, image = (l: number) => {
      const out = new Float64Array(N * N);
      for (const x of held(one, l)) { const s2 = x.s2 + 0.25 * fp * fp, R = Math.ceil(5 * Math.sqrt(s2) / fp), cx = (x.at[0]! - one[0]!.at[0]) / fp + N / 2, cy = (x.at[1]! - one[0]!.at[1]) / fp + N / 2;
        for (let j = Math.max(0, Math.floor(cy) - R); j < Math.min(N, cy + R); j++) for (let i = Math.max(0, Math.floor(cx) - R); i < Math.min(N, cx + R); i++) out[i + N * j]! += x.light[1]! / s2 * Math.exp(-0.5 * ((i + .5 - cx) ** 2 + (j + .5 - cy) ** 2) * fp * fp / s2); }
      return out;
    }, a = image(level), b = image(level + 1), sum = a.reduce((t, x) => t + x, 0), top = a.reduce((t, x) => Math.max(t, x), 0);
    const off = a.reduce((t, x, i) => t + Math.abs(x - b[i]!), 0) / sum, most = a.reduce((t, x, i) => Math.max(t, Math.abs(x - b[i]!)), 0) / top;
    expect(b.reduce((t, x) => t + x, 0) / sum).toBeCloseTo(1, 2);
    expect(off).toBeLessThan(0.05); expect(most).toBeLessThan(0.05);
  }
};
it('sums regions into the nodes of the octree with the same light at every cut, and no step from one level to the next', evenCuts('measured'));
it('sums regions into the nodes of the octree with the same light at every cut, and no step from one level to the next (accepted look)', evenCuts('accepted'));

it('gives a region the same lines summed from afar as marched from near, so it keeps its colour as it comes closer', () => {
  const scene = pair(), all = scene.regions.filter(r => r.row >= 0).sort((a, b) => a.radius - b.radius), S = 24,
    // Compact, middle and giant, by the radius of the front.
    regions = [.02, .05, .5, .55, .97, .999].map(q => all[Math.floor(q * all.length)]!), Z = [[-1.7321, 1 / 6], [0, 2 / 3], [1.7321, 1 / 6]] as const;
  // The march's own function, over the shares s of the photons left through even gas with the dust field's clumps.
  const code = `@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(1) var<storage, read> vt_tables: array<vec4f>;
${HiiRows.wgsl()}
const HII_RIM_MEAN: f32 = ${RIM_MEAN};
${fn('hii_layers')}
@compute @workgroup_size(1) fn main() { for (var i = 0u; i < ${regions.length}u; i++) { for (var k = 0u; k < ${S}u; k++) { let s = (f32(k) + 0.5) / ${S}.0;
${Z.map(([z], j) => `out[(i * ${S}u + k) * 3u + ${j}u] = hii_layers(i * ${VT_HII_ROWS}u, s, pow(1.0 - s, 0.3333333), ${Math.exp(0.9 * z).toFixed(5)});`).join('\n')} } } }`;
  expect(regions[5]!.radius / regions[0]!.radius).toBeGreaterThan(5);
  // Nothing else weighs the lines in the march.
  expect(march).toMatch(/let L = hii_layers\(row, s, rs \/ R, hii_x\);\s*let c = hii_lines\(row, L\);/);
  const out = new Float32Array(regions.length * S * 12), rows = new Float32Array(regions.length * VT_HII_ROWS * 4);
  regions.forEach((r, i) => rows.set(scene.rows.subarray(4 * VT_HII_ROWS * r.row, 4 * VT_HII_ROWS * (r.row + 1)), 4 * VT_HII_ROWS * i));
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [out, rows] });
  // Band light of the groups: what the eye's long cone, with the look's hydrogen, sees of each.
  const g = nebularGroupLight(defaultSessionState(640, 480, 'milky_way').obs), red = (l: number[]) => g[0]! * l[0]! + g[4]! * l[1]! + g[8]! * l[2]! + g[3]! * l[3]!;
  const sums = new Map(scene.prims.flat().filter(p => p.sum).map(p => [p.sum!.at, p.sum!.light]));
  regions.forEach((r, i) => {
    const at = 4 * VT_HII_ROWS * i, own = [rows[at + HiiRows.float('lines', 'high')]!, 1, rows[at + HiiRows.float('lines', 'low')]!, rows[at + HiiRows.float('rim', 'sulphur')]!], near = [0, 0, 0, 0];
    for (let k = 0; k < S; k++) Z.forEach(([, w], j) => { for (let c = 0; c < 4; c++) near[c]! += w / S * own[c]! * out[4 * (3 * (i * S + k) + j) + c]!; });
    const light = sums.get(r.c.centre)!, far = light.slice(0, 4).map(x => x / light[1]!);
    for (const c of [0, 2]) expect(near[c]! / far[c]!, `region ${r.c.id}, group ${c}`).toBeCloseTo(1, 1);
    expect(near[3]! / far[3]!, `region ${r.c.id}, [S II]`).toBeGreaterThan(.75); expect(near[3]! / far[3]!).toBeLessThan(1.25);
    expect(Math.abs(red(near) / red(far) - 1), `red of region ${r.c.id}`).toBeLessThan(.03);
  });
});

it('merges only clusters inside a brighter one\'s front, whatever the order of the list', () => {
  const make = () => Array.from({ length: 60 }, (_, i) => ({ key: i, others: [], q: i < 30 ? 5e49 : 1e49 * (1 + i % 7), massMsun: 1000, ageMyr: 1 + i % 3, id: `${i}`,
    centre: [0, 1, 2].map(a => 120 * ((Math.sin(12.9898 * (3 * i + a)) * 43758.5453) % 1)) }) as unknown as HiiCluster);
  const shape = (list: HiiCluster[]) => shareFronts(list, 1).map(r => [r.key, ...r.others.map(o => o.key)].join());
  const one = shape(make());
  expect(shape(make().reverse())).toEqual(one);
  expect(shape(make().sort((a, b) => Math.sin(a.key * 7.3) - Math.sin(b.key * 7.3)))).toEqual(one);
  const regions = shareFronts(make(), 1);
  expect(regions.length).toBeLessThan(60);
  expect(regions.reduce((a, r) => a + r.q, 0)).toBeCloseTo(make().reduce((a, c) => a + c.q, 0), -45);
  for (const r of regions) for (const o of r.others) expect(Math.hypot(...o.centre.map((x, a) => x - r.centre[a]!))).toBeLessThan(1.05 * meanFront(r));
});
